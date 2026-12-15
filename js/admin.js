(() => {
  "use strict";
  const $ = selector => document.querySelector(selector);
  const form = $("form");
  const submit = $("form button");
  const password = $("#password");
  const notice = $("#notice");
  const dashboard = $("#dashboard");
  const update = $("#update");
  const statuses = {draft:"Borrador", open:"Abierto", closed:"Cerrado", revealed:"Resultados publicados"};
  let session = null;
  let expiryTimer;
  let generation = 0;

  async function post(path, body, token) {
    const headers = {apikey: conexion.apikey, "Content-Type":"application/json"};
    if (token) headers.Authorization = "Bearer "+token;
    const response = await fetch(conexion.url + path, {
      method:"POST", headers, body:JSON.stringify(body),
      cache:"no-store", credentials:"omit", redirect:"error",
      signal:AbortSignal.timeout(12000)
    });
    if (!response.ok) throw new Error("Solicitud rechazada", {cause:response.status});
    return response.status === 204 ? null : response.json();
  }

  async function revoke(token) {
    try {
      await post("/auth/v1/logout?scope=local", {}, token);
      return true;
    } catch {
      return false;
    }
  }

  function reset(message) {
    generation++;
    clearTimeout(expiryTimer);
    session = null;
    if ($("#private").open) $("#private").close();
    clearCode();
    $("#invite").reset();
    busy(false);
    dashboard.hidden = $("#logout").hidden = $("#summary").hidden = true;
    for (const id of ["account","status","total","remaining","pending","available","reserved","prizes","feedback","inviteNotice","resultsNotice","guests","winners"]) {
      $("#"+id).textContent = "";
    }
    form.reset();
    submit.disabled = false;
    $("#login").hidden = false;
    notice.textContent = message;
  }

  function expire() {
    reset("La sesión venció. Vuelve a iniciar sesión.");
  }

  async function authorize(token) {
    const allowed = await post("/rest/v1/rpc/is_event_admin", {}, token);
    if (allowed !== true) throw new Error("Acceso denegado", {cause:"denied"});
  }

  function clearCode() {
    $("#generated").textContent = $("#recipient").textContent = $("#copyStatus").textContent = "";
    $("#copy").disabled = false;
  }

  $("#private").oncancel = clearCode;
  $("#dismiss").onclick = () => {
    clearCode();
    $("#private").close();
  };
  $("#copy").onclick = async () => {
    if (!session || !$("#private").open || !$("#generated").textContent) return;
    const current = session;
    $("#copy").disabled = true;
    try {
      await navigator.clipboard.writeText($("#generated").textContent);
      if (session === current && $("#private").open) $("#copyStatus").textContent = "Código copiado.";
    } catch {
      if (session === current && $("#private").open)
        $("#copyStatus").textContent = "Selecciona el código y cópialo manualmente.";
    } finally {
      $("#copy").disabled = false;
    }
  };

  function showCode(user, value) {
    clearCode();
    $("#generated").textContent = value;
    $("#recipient").textContent = "Para @"+user;
    $("#private").showModal();
  }

  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function action(text, callback) {
    const button = element("button", text);
    button.className = "secondary";
    button.onclick = callback;
    return button;
  }

  function winnerRow(guest) {
    const row = element("div","");
    row.className = "winnerRow";
    const pet = illustration(guest.pet_name);
    if (pet) {
      const image = new Image();
      image.src = pet.imagen;
      image.alt = "";
      row.append(image);
    }
    const details = element("div","");
    details.append(element("strong","@"+guest.roblox_username),guest.pet_name+" · Regalo "+guest.gift_number);
    if (!pet) details.append(element("small"," · Ilustración no identificada"));
    row.append(details);
    if (guest.delivered_at) {
      const delivered = element("span","Entregado · "+new Date(guest.delivered_at).toLocaleString("es-BO"));
      delivered.className = "done";
      row.append(delivered);
    } else {
      row.append(action("Marcar como entregado",()=>deliver(guest)));
    }
    return row;
  }

  function render(current, gifts, guests) {
    const status = gifts[0]?.event_status;
    const revealed = gifts.length > 0 && gifts.every(g => g.event_status === "revealed" &&
      Date.parse(g.server_now) >= Date.parse(g.reveal_at));
    current.revealed = revealed;
    current.guests = guests.map(g => ({
      roblox_username:g.roblox_username, used:g.used, gift_number:g.gift_number,
      pet_name:revealed ? g.pet_name : null, delivered_at:revealed ? g.delivered_at : null
    }));
    const reserved = gifts.filter(g => g.reserved).length;
    $("#status").textContent = statuses[status] || "Sin configurar";
    $("#total").textContent = guests.length+"/"+gifts.length;
    $("#remaining").textContent = Math.max(0,gifts.length-guests.length);
    $("#pending").textContent = guests.filter(g => !g.used).length;
    $("#available").textContent = gifts.length - reserved;
    $("#reserved").textContent = reserved;
    $("#prizes").textContent = evento.mascotas.reduce((sum,pet) => sum+pet.cantidad,0);
    const labels = [...document.querySelectorAll("th")].map(th => th.textContent);
    $("#guests").replaceChildren();
    $("#winners").replaceChildren();
    $("#empty").hidden = guests.length !== 0;
    for (const guest of current.guests) {
      const row = document.createElement("tr");
      const won = guest.used && Number.isSafeInteger(guest.gift_number) && guest.pet_name;
      const cells = ["@"+guest.roblox_username,guest.used ? "Utilizada" : "Pendiente",
        guest.gift_number ?? "—",revealed ? guest.pet_name || "—" : "Sin revelar",
        won ? (guest.delivered_at ? "Entregado" : "Pendiente") : "—","—"];
      cells.forEach((text,i)=>{
        const cell = element("td",text);
        cell.dataset.label = labels[i];
        if (i===1) cell.className = guest.used ? "done" : "waiting";
        if (i===4 && won) cell.className = guest.delivered_at ? "done" : "waiting";
        if (i===5 && !guest.used) cell.replaceChildren(action("Regenerar",()=>invite(guest.roblox_username,true)));
        row.append(cell);
      });
      $("#guests").append(row);
      if (won) $("#winners").append(winnerRow(guest));
    }
    $("#resultsNotice").textContent = !revealed ? "Los premios se mostrarán cuando se publiquen los resultados." :
      $("#winners").childElementCount ? "" : "No hay ganadores registrados.";
    $("#summary").hidden = false;
  }

  function busy(value) {
    update.disabled = value;
    $("#summary").inert = value;
    $("#dashboard").setAttribute("aria-busy",String(value));
  }

  async function refresh(current) {
    const [gifts, guests] = await Promise.all([
      post("/rest/v1/rpc/get_gifts",{},current.token),
      post("/rest/v1/rpc/admin_list_invitations",{},current.token)
    ]);
    if (current !== session) return;
    if (!Array.isArray(gifts) || !Array.isArray(guests) ||
        gifts.some(g => typeof g.reserved !== "boolean") ||
        guests.some(g => typeof g.used !== "boolean" || typeof g.roblox_username !== "string")) throw new Error();
    render(current,gifts,guests);
  }

  // Serializa las operaciones. Nunca se reintenta una escritura automáticamente.
  async function run(change, initial=false) {
    const current = session;
    if (!current || current.busy) return;
    if (performance.now() >= current.deadline) return expire();
    current.busy = true;
    busy(true);
    $("#feedback").textContent = change ? "Procesando…" : "Actualizando panel…";
    $("#inviteNotice").textContent = "";
    let stage = "auth";
    try {
      if (!initial) await authorize(current.token);
      if (current !== session) return;
      stage = "write";
      const message = change ? await change(current) : "";
      if (current !== session) return;
      stage = "read";
      await refresh(current);
      if (current === session) $("#feedback").textContent = message;
    } catch (error) {
      if (current !== session) return;
      if (stage === "auth" || [401,403].includes(error.cause)) {
        reset("No se pudieron validar los permisos. Vuelve a iniciar sesión.");
        await revoke(current.token);
        return;
      }
      $("#summary").hidden = true;
      $("#feedback").textContent = stage === "write" ?
        "No se pudo confirmar la operación. Actualiza el panel antes de volver a intentarlo." :
        "No se pudo actualizar el panel. Vuelve a consultar los datos.";
      $("#feedback").scrollIntoView({block:"nearest"});
    } finally {
      if (current === session) {
        current.busy = false;
        busy(false);
      }
    }
  }

  function invite(user, replace) {
    if (!session || session.busy) return;
    const existing = session.guests.find(g => g.roblox_username.toLowerCase() === user.toLowerCase());
    if (replace) {
      if (!existing || existing.used || !confirm("¿Regenerar el código de @"+user+"? El código anterior dejará de funcionar.")) return;
    } else if (!user || existing) {
      $("#inviteNotice").textContent = existing ? "Este usuario ya está invitado." : "Escribe un usuario de Roblox.";
      return;
    }
    run(async current => {
      const code = await post("/rest/v1/rpc/admin_invitation_code",
        {p_roblox_username:user,p_replace:replace},current.token);
      if (typeof code !== "string" || !code.trim()) throw new Error();
      if (current === session) {
        if (!replace) $("#invite").reset();
        showCode(user,code);
      }
      return replace ? "Código regenerado para @"+user+"." : "Invitación creada para @"+user+".";
    });
  }

  $("#invite").onsubmit = e => {
    e.preventDefault();
    invite($("#username").value.trim().replace(/^@/,"").trim(),false);
  };

  function deliver(guest) {
    if (!session?.revealed || session.busy || !session.guests.includes(guest) ||
        !guest.used || !guest.pet_name || guest.delivered_at) return;
    if (!confirm("¿Confirmas que entregaste "+guest.pet_name+" a @"+guest.roblox_username+"?")) return;
    run(async current => {
      const date = await post("/rest/v1/rpc/admin_mark_delivered",
        {p_gift_number:guest.gift_number},current.token);
      if (typeof date !== "string" || !Number.isFinite(Date.parse(date))) throw new Error();
      return "Entrega registrada para @"+guest.roblox_username+".";
    });
  }


  form.onsubmit = async e => {
    e.preventDefault();
    if (submit.disabled || session) return;
    const id = ++generation;
    submit.disabled = true;
    notice.textContent = "Iniciando sesión…";
    let token, accepted = false;
    try {
      const login = post("/auth/v1/token?grant_type=password", {
        email:$("#email").value.trim(), password:password.value
      });
      password.value = "";
      const auth = await login;
      token = auth?.access_token;
      if (typeof token !== "string" || !token || !Number.isFinite(auth.expires_in) || auth.expires_in <= 0)
        throw new Error();
      if (id !== generation) return;
      const deadline = performance.now() + auth.expires_in*1000;
      notice.textContent = "Verificando permisos…";
      await authorize(token);
      if (id !== generation) return;
      if (deadline <= performance.now()) return expire();
      accepted = true;
      session = {token, deadline};
      expiryTimer = setTimeout(expire, deadline-performance.now());
      form.reset();
      notice.textContent = "";
      $("#login").hidden = true;
      dashboard.hidden = $("#logout").hidden = false;
      $("#account").textContent = auth.user?.email || "";
      $("#dashboard h2").focus();
      await run(null,true);
    } catch (error) {
      if (id !== generation) return;
      if (error.cause === "denied") notice.textContent = "Esta cuenta no tiene permisos de administración.";
      else if (error.cause === 429) notice.textContent = "Demasiados intentos. Espera unos minutos.";
      else if (token) notice.textContent = "No se pudieron verificar tus permisos. Inténtalo de nuevo.";
      else if ([400,401,422].includes(error.cause)) notice.textContent = "Revisa tu correo y contraseña.";
      else notice.textContent = "No se pudo iniciar sesión. Comprueba la conexión.";
    } finally {
      if (token && !accepted) await revoke(token);
      if (id === generation) submit.disabled = false;
    }
  };

  update.onclick = () => run();

  $("#logout").onclick = async () => {
    if (!session) return;
    const token = session.token;
    reset("Cerrando sesión…");
    const id = generation;
    submit.disabled = true;
    const closed = await revoke(token);
    if (id !== generation) return;
    notice.textContent = closed ? "Sesión cerrada." :
      "Sesión cerrada en esta página. No se pudo confirmar el cierre en Supabase.";
    submit.disabled = false;
  };

  window.addEventListener("pagehide", () => reset(""));
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && session && performance.now() >= session.deadline) expire();
  });
  submit.disabled = false;
})();
