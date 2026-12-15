const sky = document.querySelector("#sky");
for (let n=0;n<65;n++) {
  const flake = document.createElement("i");
  const size = 1+Math.random()*4;
  flake.style.cssText = `left:${Math.random()*100}%;width:${size}px;height:${size}px;opacity:${Math.random()*.7};animation-duration:${7+Math.random()*12}s;animation-delay:-${Math.random()*19}s`;
  sky.append(flake);
}
for (const [x,y] of [[4,8],[2,29],[6,38],[1,55],[7,63],[4,80],[99,14],[97,24],[98,34],[94,51],[96,69],[99,79]]) {
  const light = document.createElement("i");
  light.className = "light";
  light.style.cssText = `left:${x}%;top:${y}%;width:5px;height:5px;animation-delay:-${Math.random()*4}s`;
  sky.append(light);
}
function confetti(container) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (let n=0;n<70;n++) {
    const piece = document.createElement("i");
    piece.className = "confetti";
    const color = n%2 ? "#ffdc60" : `hsl(${Math.random()*360} 95% 70%)`;
    piece.style.cssText = `left:${Math.random()*98}%;background:${color};animation-delay:${(container===document.body ? .65 : 0)+Math.random()}s`;
    piece.onanimationend = () => piece.remove();
    container.append(piece);
  }
}

// Campanillas sintetizadas. El audio solo se crea al pulsar el control.
const music = document.querySelector("#music");
let audio, loop;
const melody = [64,64,64,0,64,64,64,0,64,67,60,62,64,0,0,0,65,65,65,65,65,64,64,64,64,62,62,64,62,0,67,0,
64,64,64,0,64,64,64,0,64,67,60,62,64,0,0,0,65,65,65,65,65,64,64,64,67,67,65,62,60,0,0,0];
function play() {
  const start = audio.currentTime;
  melody.forEach((note,i)=>{
    if (!note) return;
    const time = start+i*.34;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = 440*2**((note-69)/12);
    gain.gain.setValueAtTime(0,time);
    gain.gain.linearRampToValueAtTime(.065,time+.015);
    gain.gain.exponentialRampToValueAtTime(.0001,time+1.4);
    osc.connect(gain).connect(audio.destination);
    osc.start(time);
    osc.stop(time+1.5);
  });
}
music.onclick = () => {
  if (audio) {
    clearInterval(loop);
    audio.close();
    audio = null;
  } else {
    audio = new AudioContext();
    play();
    loop = setInterval(play,melody.length*340);
  }
  music.setAttribute("aria-pressed",String(!!audio));
};
