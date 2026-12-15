const $ = selector => document.querySelector(selector);
const modal = $("dialog");
const form = $("form");
const submit = $("form button");
const colors = [0,1,2,3,4,5,4,0,1,2,3,2,1,4,5];
let clock = null, lastGrid, gifts = [], selected, sending = false;
let loading = false, revision = 0, enabled = false;
let opening = false, resultsReady = false;

function canReserve() {
  return !opening && !!clock?.enabled && performance.now()-clock.received < clock.remaining;
}

function available(number) {
  return canReserve() && gifts.some(g => g.number === number && !g.reserved);
}

function updateForm() {
  const valid = available(selected);
  submit.disabled = sending || !valid;
  submit.textContent = sending ? "Confirmando…" : "Confirmar reserva";
  $("#user").disabled = $("#code").disabled = sending || !valid;
  $(".close").disabled = sending;
  if (!sending && !valid && modal.open && !form.hidden) {
    $("#code").value = "";
    $("#error").textContent = !clock ? "No se puede verificar la disponibilidad." :
      canReserve() ? "Este regalo ya no está disponible." : "Las reservas están cerradas.";
  }
}

function selectGift(number) {
  if (sending) return;
  if (clock?.upcomingStart) {
    const options = {timeZone:"America/La_Paz"};
    const start = new Date(clock.upcomingStart);
    const date = start.toLocaleDateString("es-BO", {...options,day:"numeric",month:"long"});
    const time = start.toLocaleTimeString("es-BO", {...options,hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
    form.hidden = true;
    $("#ok").hidden = false;
    $("#art").replaceChildren(gift(number));
    $("#dialogTitle").textContent = "🎁 ¡Todavía no puedes reservar tu regalo!";
    $("#message").textContent = `Las reservas estarán disponibles desde el ${date} a las ${time}, hora de Bolivia.\n\n¡Vuelve pronto para elegir tu regalo!`;
    modal.dataset.upcoming = "true";
    modal.showModal();
    $("#ok").focus();
    return;
  }
  if (!available(number)) return;
  selected = number;
  form.reset();
  form.hidden = false;
  $("#ok").hidden = true;
  $("#art").replaceChildren(gift(number));
  $("#dialogTitle").textContent = "Reserva el regalo "+number;
  $("#message").textContent = $("#error").textContent = "";
  updateForm();
  modal.showModal();
  $("#user").focus();
}

$(".close").onclick = $("#ok").onclick = () => modal.close();
modal.oncancel = e => { if (sending) e.preventDefault(); };
modal.onclose = () => { delete modal.dataset.upcoming; form.reset(); selected = null; };

form.onsubmit = async e => {
  e.preventDefault();
  if (sending || form.hidden || !modal.open || !available(selected)) return updateForm();
  const user = $("#user").value.trim().replace(/^@/,"");
  const number = selected;
  if (!user || !$("#code").value.trim()) {
    $("#error").textContent = "Introduce tu usuario y tu código de invitación.";
    return;
  }
  sending = true;
  $("#error").textContent = "";
  updateForm();
  try {
    const request = datos.reservar(number,user,$("#code").value.trim());
    $("#code").value = "";
    const result = await request.catch(() => ({error:"No se pudo confirmar la reserva. Comprueba el regalo antes de volver a intentarlo."}));
    await refresh(true);
    if (!result.confirmed) {
      $("#error").textContent = result.error;
      return;
    }
    form.hidden = true;
    $("#ok").hidden = false;
    $("#dialogTitle").textContent = "¡Reserva confirmada!";
    $("#message").textContent = "El regalo "+number+" quedó reservado para @"+result.owner+".";
    $("#ok").focus();
  } finally {
    sending = false;
    updateForm();
  }
};

function sprite(index) {
  const el = document.createElement("span");
  el.className = "pic";
  el.style.setProperty("--x", index%3*50+"%");
  el.style.setProperty("--y", Math.floor(index/3)*100+"%");
  return el;
}
function petImage(pet) {
  const img = new Image();
  img.src = pet.imagen;
  img.alt = "";
  img.className = "pet";
  return img;
}
function gift(number) {
  const wrap = document.createElement("span");
  wrap.className = "wrap";
  const label = document.createElement("strong");
  label.textContent = number;
  wrap.append(sprite(colors[(number-1)%colors.length]),label);
  return wrap;
}

function openGift(n) {
  const wrap = gift(n);
  wrap.classList.add("opening");
  const lid = wrap.firstChild.cloneNode();
  lid.classList.add("lid");
  lid.onanimationend = () => lid.remove();
  wrap.append(lid);
  return wrap;
}

function drawResults(rows) {
  const list = $("#lista");
  list.replaceChildren();
  for (const row of rows) {
    if (!row.name) continue;
    const item = document.createElement("div");
    const owner = document.createElement("strong");
    owner.textContent = "@"+row.owner;
    if (row.pet) item.append(petImage(row.pet));
    item.append(owner,row.name,document.createElement("br"),"Regalo "+row.number);
    list.append(item);
  }
  if (list.children.length) confetti(document.body);
  else list.textContent = "No hubo ganadores en esta edición.";
  $("#results").hidden = false;
  $("#ganadores").hidden = false;
}

function drawGifts(gifts, opened) {
  const signature = JSON.stringify([opened,enabled,clock?.upcomingStart,gifts]);
  if (lastGrid === signature) return;
  lastGrid = signature;
  const count = gifts.filter(g => g.reserved).length;
  const free = gifts.length - count;
  $(".counts").hidden = !gifts.length;
  $("#free").textContent = free+(opened ? " sin reserva" : free===1?" disponible":" disponibles");
  $("#taken").textContent = count+(count===1?" reservado":" reservados");
  const grid = $("#grid");
  grid.replaceChildren();
  for (const {number, reserved, owner, name, pet} of gifts) {
    const button = document.createElement("button");
    button.type = "button";
    button.disabled = !clock?.upcomingStart && (!enabled || reserved);
    button.onclick = () => selectGift(number);
    button.className = "box" + (reserved && !opened ? " reserved" : "");
    const status = reserved ? (owner ? "reservado por "+owner : "reservado") : "sin reserva";
    button.setAttribute("aria-label","Regalo "+number+", "+status);
    const user = document.createElement("span");
    user.className = "owner";
    if (reserved && !opened) {
      user.innerHTML = '<svg aria-hidden="true"><use href="#lock"/></svg>';
      user.append(owner ? "@"+owner : "Reservado");
      button.title = user.textContent;
    }
    if (opened) {
      button.classList.add("revealed");
      button.style.setProperty("--delay", ((number-1)*65)+"ms");
      const wrap = openGift(number);
      const outcome = document.createElement("span");
      outcome.className = "outcome";
      outcome.textContent = name || (reserved ? "¡Gracias por participar! ¡Feliz Navidad!" : "Sin participar");
      if (name) {
        button.classList.add("winner");
        if (pet) wrap.append(petImage(pet));
      }
      user.textContent = reserved ? "@"+owner : "";
      button.setAttribute("aria-label", "Regalo "+number+", "+user.textContent+" "+outcome.textContent);
      button.append(wrap,outcome,user);
    } else {
      button.append(gift(number),user);
    }
    grid.append(button);
  }
}

function tick() {
  if (enabled && !canReserve()) updateAvailability();
  const seconds = clock && Math.max(0,Math.ceil((clock.remaining-(performance.now()-clock.received))/1000));
  if (seconds === 0 && clock.canReveal && !opening && !sending) {
    opening = true;
    ++revision;
    if (modal.open) modal.close();
    updateAvailability();
    loadResults();
  }
  const values = [seconds/86400,seconds/3600%24,seconds/60%60,seconds%60];
  document.querySelectorAll("#clock b").forEach((b,i)=>{
    const value = clock ? String(Math.floor(values[i])).padStart(2,"0") : "--";
    if (b.textContent !== value) b.textContent = value;
  });
}

async function loadResults() {
  $("#caption").textContent = "Consultando resultados…";
  try {
    const rows = await datos.resultados(gifts);
    gifts = rows.map(row => ({...row, pet:row.name ? illustration(row.name,row.image) : null}));
  } catch {
    $("#caption").textContent = "Resultados no disponibles. Reintentando…";
    setTimeout(loadResults,5000);
    return;
  }
  resultsReady = true;
  display("¡Feliz Navidad!");
  drawResults(gifts);
}

function updateAvailability() {
  enabled = canReserve();
  if (modal.open && modal.dataset.upcoming && !clock?.upcomingStart) modal.close();
  $("#intro").textContent = resultsReady ? "¡Gracias por celebrar la Navidad con nosotros!" :
    enabled ? "Elige un regalo y participa por una mascota de Adopt Me!" :
    "Participa por una mascota de Adopt Me! · Reservas deshabilitadas";
  $("#heading").textContent = resultsReady ? "Regalos abiertos" : enabled ? "Elige tu regalo" : "Regalos del evento";
  drawGifts(gifts,resultsReady);
  if (modal.open && !form.hidden) updateForm();
}

function display(message) {
  if ($("#caption").textContent !== message) $("#caption").textContent = message;
  $("#caption").classList.toggle("christmas",resultsReady);
  $("#clock").hidden = resultsReady;
  updateAvailability();
  tick();
}

async function refresh(force = false) {
  if (opening || ((loading || sending) && !force)) return;
  // La lectura posterior al envío tiene prioridad sobre cualquier consulta anterior.
  const id = ++revision;
  loading = true;
  try {
    const result = await datos.consultar();
    if (id !== revision) return;
    gifts = result.gifts;
    clock = result.clock;
    display(!gifts.length ? "No hay regalos registrados" :
      clock ? "LOS REGALOS SE ABRIRÁN EN" : "Evento pendiente de configuración");
  } catch {
    if (id !== revision) return;
    gifts = [];
    clock = null;
    display("Error de conexión. Reintentando…");
  } finally {
    if (id === revision) loading = false;
  }
}

function init() {
  document.title = evento.nombre+" · Adopt Me!";
  const words = evento.nombre.trim().split(/\s+/);
  const accent = document.createElement("span");
  accent.textContent = words.pop();
  $("#title").append(words.length ? words.join(" ")+" " : "",accent);
  for (const animal of evento.mascotas) {
    const item = document.createElement("li");
    item.append(petImage(animal),animal.nombre+" ×"+animal.cantidad);
    $(animal.destacado ? "#grandes" : "#otros").append(item);
  }
  refresh();
  setInterval(refresh,5000);
  setInterval(tick,250);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refresh();
  });
}
init();
