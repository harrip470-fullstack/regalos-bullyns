// Acceso exclusivo mediante las funciones públicas del evento.
const datos = (() => {
  const endpoint = conexion.url + "/rest/v1/rpc/";
  const { apikey } = conexion;

  async function rpc(name, params, timeout) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(endpoint + name, {
        method: "POST",
        headers: { apikey, "Content-Type": "application/json" },
        body: JSON.stringify(params),
        signal: controller.signal,
        credentials: "omit",
        redirect: "error"
      });
      const text = await response.text();
      return { ok: response.ok, body: text ? JSON.parse(text) : null };
    } finally {
      clearTimeout(timer);
    }
  }

  async function consultar() {
    const {ok, body: rows} = await rpc("get_gifts", {}, 4900);
    if (!ok) throw Error("Consulta fallida");
    if (!Array.isArray(rows)) throw Error("Respuesta inválida");
    if (!rows.length) return { gifts: [], clock: null };

    const { starts_at, reveal_at, server_now, event_status } = rows[0];
    const numbers = new Set();
    const gifts = rows.map(row => {
      const {gift_number: number, reserved, roblox_username: user} = row;
      if (!Number.isSafeInteger(number) || number < 1 || numbers.has(number) ||
          typeof reserved !== "boolean" || (user !== null && typeof user !== "string") ||
          row.starts_at !== starts_at || row.reveal_at !== reveal_at || row.event_status !== event_status) {
        throw Error("Datos de regalos inválidos");
      }
      numbers.add(number);
      return { number, reserved, owner: reserved ? user : null };
    }).sort((a,b) => a.number-b.number);

    if (starts_at === null || reveal_at === null) return { gifts, clock: null };
    const start = Date.parse(starts_at);
    const reveal = Date.parse(reveal_at);
    const server = Date.parse(server_now);
    if (!(start < reveal) || !Number.isFinite(server)) throw Error("Fechas inválidas");
    // Avanza con tiempo monotónico entre consultas, sin depender del reloj local.
    return { gifts, clock: {
      remaining: reveal - server, received: performance.now(),
      upcomingStart: server < start ? start : null,
      enabled: event_status === "open" && server >= start && server < reveal,
      canReveal: ["open","closed","revealed"].includes(event_status)
    } };
  }

  // Traduce categorías conocidas sin mostrar mensajes crudos que puedan incluir el código.
  function errorReserva(result) {
    const message = [result?.code, result?.error_code, result?.error, result?.message,
      typeof result === "string" ? result : ""].join(" ").toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[_-]/g," ");
    if (/utilizad|\busad|already used|redeemed|consumid|code used|invitation used/.test(message))
      return "Esta invitación ya se utilizó.";
    if (/ocupad|reservad|taken|reserved|gift unavailable|regalo no disponible|ya fue elegid|ya fue tomad/.test(message))
      return "Este regalo ya está reservado. Elige otro.";
    if (/fecha|plazo|iniciad|comenzad|cerrad|finalizad|fuera de|no esta activ|no esta abierto|no estan abiertas|closed|not open|not started|inactive|not active|ended|too early|too late/.test(message))
      return "Las reservas están fuera de plazo o el evento está cerrado.";
    if (/codigo|invitacion|invalid code|wrong code|invalid invitation|invalid invite|code invalid/.test(message))
      return "El código de invitación es incorrecto. Revísalo e inténtalo de nuevo.";
    return null;
  }

  async function reservar(number, user, code) {
    const {ok, body} = await rpc("reserve_gift", {
      p_gift_number: number, p_roblox_username: user, p_code: code
    }, 12000);
    if (!ok || body?.success === false) {
      return {error: errorReserva(body) || "No se pudo reservar el regalo. Revisa los datos e inténtalo de nuevo."};
    }
    if (body?.success !== true || body.gift_number !== number ||
        typeof body.roblox_username !== "string" || body.roblox_username.toLowerCase() !== user.toLowerCase()) {
      return {error:"No se pudo verificar la reserva. Revisa la disponibilidad."};
    }
    return {confirmed:true, owner:body.roblox_username};
  }
  async function resultados(gifts) {
    const {ok, body} = await rpc("get_results", {}, 15000);
    if (!ok || !Array.isArray(body) || !body.length || body.length !== gifts.length)
      throw Error("Resultados pendientes");

    // Una fila ausente o incompleta nunca significa que el regalo esté vacío.
    const byNumber = new Map(body.map(row => [row.gift_number, row]));
    return gifts.map(({number}) => {
      const row = byNumber.get(number);
      if (!row || typeof row.reserved !== "boolean") throw Error("Resultado incompleto");
      const {reserved, roblox_username:owner, pet_name:name, image_url:image} = row;
      if ((reserved && (typeof owner !== "string" || !owner.trim())) ||
          (name !== null && (!reserved || typeof name !== "string" || !name.trim())) ||
          (name === null && image)) throw Error("Resultado inconsistente");
      return {number, reserved, owner:reserved ? owner : null, name, image};
    });
  }
  return { consultar, reservar, resultados };
})();
