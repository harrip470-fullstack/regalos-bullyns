const conexion = Object.freeze({
  url: "https://mokztmxazzxkbviixtul.supabase.co",
  apikey: "sb_publishable_Pf3qF4zJGPxZo1A231BNCw_UoWM2yKa"
});

const evento = {
  nombre: "Regalos para mis Bullyns",
  mascotas: [
    { nombre: "Suricata", cantidad: 1, imagen: "assets/premios/zuricata.png", destacado: true },
    { nombre: "Cerdito", cantidad: 1, imagen: "assets/premios/cerdito.png", destacado: true },
    { nombre: "Panda rojo", cantidad: 2, imagen: "assets/premios/panda-rojo.png" },
    { nombre: "Dragón antiguo", cantidad: 1, imagen: "assets/premios/dragon-antiguo.png" },
    { nombre: "Bobagheist", cantidad: 1, imagen: "assets/premios/bobagheist.png" },
    { nombre: "Shiba Inu", cantidad: 2, imagen: "assets/premios/shiba-inu.png" }
  ]
};

// Solo se usan archivos locales, incluso cuando la función proporciona una URL.
function illustration(name, image) {
  const normalize = s => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g,"");
  const aliases = {meerkat:"suricata", zuricata:"suricata", pig:"cerdito", cerdo:"cerdito",
    redpanda:"pandarojo", ancientdragon:"dragonantiguo"};
  const file = typeof image === "string" ? image.split(/[?#]/)[0].split("/").pop().replace(/\.[^.]+$/,"") : "";
  for (const key of [normalize(name),normalize(file)]) {
    const pet = evento.mascotas.find(p => normalize(p.nombre) === (aliases[key] || key));
    if (pet) return pet;
  }
  return null;
}
