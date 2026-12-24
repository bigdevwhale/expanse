'use strict';
/* The place around the board: painting, lamps, weather, sound. Lamp and window coordinates are % of the painting. */
const PLACES = {
  garden: { name: 'Зимний сад', ui: '#26382f', accent: '#d9a441', paper: ['#f4f5ef', '#17211d'], need: 0, sound: 'garden', fx: 'snow',
    lamps: [[14.8, 23, 17], [47.2, 10, 15], [23.4, 31, 11], [68.7, 21, 12], [82, 30, 14], [17.4, 78, 14], [93.8, 83, 15]], win: [[22, 14, 32, 68], [34, 6, 61, 68], [64, 20, 76, 60]] },
  cafe: { name: 'Кафе под дождём', ui: '#3a2621', accent: '#dba052', paper: ['#f6f2ea', '#1d1715'], need: 0, sound: 'rain', fx: 'rain',
    lamps: [[10.2, 25, 16], [22.9, 32, 13], [49.2, 17.5, 16], [76.8, 31, 13], [84.1, 25, 13], [93.1, 18, 14], [8.3, 49, 15]], win: [[29, 13, 73, 65], [75, 13, 86, 56]] },
  attic: { name: 'Мансарда', ui: '#2b323b', accent: '#dd9d55', paper: ['#f3f2ed', '#181c21'], need: 1, sound: 'attic', fx: 'rain',
    lamps: [[19.1, 15.5, 14], [72.7, 18, 14], [94, 33, 20], [12.8, 33, 12], [28.5, 43, 13], [81.9, 57, 14], [68, 54, 11]], win: [[21.5, 17, 30, 50], [32, 17, 60, 51], [62, 17, 70, 38]] },
  terrace: { name: 'Чайный дом в горах', ui: '#2c2a2b', accent: '#cf8a4e', paper: ['#f3f3f0', '#17191c'], need: 2, sound: 'wind', fx: 'leaves',
    lamps: [[8.7, 11, 14], [22.5, 14, 14], [51.3, 13, 15], [79.4, 14, 14], [94.7, 10, 14], [23.1, 57, 11], [89.2, 57, 11]], win: [] },
};
function sceneArt(id,variant) {
  const path = `art/${id}_${variant}.webp`;
  return window.prostorAssets?.[path] || path;
}
const Place = {
  id: null, dark: false, lit: 0, sound: false,
  isDark(mode) { if (mode === 'day') return false; if (mode === 'dusk') return true; const h = new Date().getHours(); return h < 7 || h >= 17; },
  set(id, dark, lit) {
    const P = PLACES[id], $ = s => document.getElementById(s), key = id + dark;
    if (this.key !== key) {
      this.key = key; const src = sceneArt(id,dark?'dusk':'day'), b = $('base');
      b.classList.add('swap'); const i = new Image(); i.onload = i.onerror = () => { if (this.key === key) { b.src = src; b.classList.remove('swap'); } }; i.src = src;
      $('lamps').innerHTML = dark ? P.lamps.map(([x, y, r]) => `<div style="background-image:url(${sceneArt(id,'lit')});--m:radial-gradient(ellipse ${r}% ${r * 1.5}% at ${x}% ${y}%,#000 25%,#000a 55%,#0000 100%)"></div>`).join('') + `<div style="background-image:url(${sceneArt(id,'lit')})"></div>` : P.lamps.map(([x, y, r]) => `<div class="glow" style="background-image:radial-gradient(ellipse ${r * .3}% ${r * .45}% at ${x}% ${y}%,#ffd98af0,#f3a93c99 45%,#e0902800 100%),radial-gradient(ellipse ${r}% ${r * 1.5}% at ${x}% ${y}%,#f2b04a70,#f2b04a00 100%)"></div>`).join('');
      const s = document.documentElement.style; s.setProperty('--ui', P.ui); s.setProperty('--accent', P.accent);
      if (this.id !== id) { this.id = id; if (this.sound) this.play(true); }
      this.dark = dark; this.seed();
    }
    this.light(lit);
  },
  light(n) { this.lit = n; [...document.getElementById('lamps').children].forEach((d, i) => { d.style.transitionDelay = Math.max(0, i) * .12 + 's'; d.classList.toggle('on', i < 7 ? i < n : n >= 7); }); },
  parallax(cam) { const k = 1 / (1 + Math.abs(cam.x) / 6000), l = 1 / (1 + Math.abs(cam.y) / 6000); document.getElementById('world').style.transform = `translate(-50%,-50%) translate(${(-cam.x * k / 260).toFixed(1)}px,${(-cam.y * l / 260).toFixed(1)}px)`; },

  /* weather lives only behind the glass */
  seed() { this.weather = prefs.season==='auto'?['snow','snow','rain','rain','clear','clear','clear','clear','leaves','leaves','rain','snow'][new Date().getMonth()]:prefs.season||PLACES[this.id].fx;
    const n = { snow: 110, rain: 130, leaves: 9,clear:0 }[this.weather]; this.bits = Array.from({ length: n }, () => ({ x: Math.random(), y: Math.random(), z: .4 + Math.random() * .6, p: Math.random() * 7 })); },
  frame(t, c, W, H) {
    const P = PLACES[this.id]; if (!P) return; c.clearRect(0, 0, W, H);
    const w = Math.max(W, H * 1.5) * 1.05, h = w / 1.5, ox = (W - w) / 2, oy = (H - h) / 2, X = p => ox + p * w / 100, Y = p => oy + p * h / 100;
    c.save();
    if (P.win.length) { c.beginPath(); for (const [a, b, d, e] of P.win) c.rect(X(a), Y(b), X(d) - X(a), Y(e) - Y(b)); c.clip(); }
    const u = h / 900, fade = this.dark ? .55 : 1;
    for (const b of this.bits) {
      if (this.weather === 'snow') { const y = (b.y + t * .035 * b.z) % 1, x = b.x + Math.sin(t * .4 + b.p) * .012; c.globalAlpha = .8 * b.z * fade; c.fillStyle = '#fff'; c.beginPath(); c.arc(ox + x * w, oy + y * h, 2.6 * b.z * u, 0, 7); c.fill(); }
      else if (this.weather === 'rain') { const y = (b.y + t * .9 * b.z) % 1, x = b.x - y * .03; c.globalAlpha = .3 * b.z * fade; c.strokeStyle = '#eef4f8'; c.lineWidth = 1.1 * u; c.beginPath(); c.moveTo(ox + x * w, oy + y * h); c.lineTo(ox + (x - .0014) * w, oy + y * h + 26 * b.z * u); c.stroke(); }
      else { const k = (b.y + t * .022 * b.z) % 1, x = 1.02 - k * .8 * b.z - b.x * .25 + Math.sin(t * .7 + b.p) * .02, y = .15 + k * .8, s = 7 * b.z * u; c.globalAlpha = .85 * fade * Math.min(1, (1 - k) * 5, k * 8); c.fillStyle = '#a4502f'; c.save(); c.translate(ox + x * w, oy + y * h); c.rotate(t * .8 * b.z + b.p); c.scale(1, .45 + .4 * Math.sin(t * 1.3 + b.p)); c.beginPath(); c.moveTo(-s, 0); c.quadraticCurveTo(0, -s, s, 0); c.quadraticCurveTo(0, s, -s, 0); c.fill(); c.restore(); }
    }
    c.restore();
  },

  /* sound is made of filtered noise, no files */
  play(on) {
    this.sound = on; if (this.out) { const o = this.out; o.gain.linearRampToValueAtTime(0, this.ac.currentTime + 1); clearInterval(this.timer); setTimeout(() => o.disconnect(), 1300); this.out = null; }
    if (!on) return;
    const ac = this.ac ||= new AudioContext(); ac.resume();
    const out = this.out = ac.createGain(); out.gain.value = 0; out.connect(ac.destination); out.gain.linearRampToValueAtTime(.5, ac.currentTime + 2);
    if (!this.noise) { const b = this.noise = ac.createBuffer(1, ac.sampleRate * 6, ac.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l = .97 * l + .03 * (Math.random() * 2 - 1); d[i] = l * 5; } }
    const hiss = (type, f, q, g, wob) => { const s = ac.createBufferSource(); s.buffer = this.noise; s.loop = true; const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const v = ac.createGain(); v.gain.value = g; s.connect(fl).connect(v).connect(out); s.start(0, Math.random() * 5); if (wob) { const o = ac.createOscillator(), og = ac.createGain(); o.frequency.value = wob; og.gain.value = g * .5; o.connect(og).connect(v.gain); o.start(); } };
    const drop = (f, g, len) => { const o = ac.createOscillator(), v = ac.createGain(), t = ac.currentTime; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * .6, t + len); v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(v).connect(out); o.start(); o.stop(t + len); };
    const kind = PLACES[this.id].sound;
    if (kind === 'rain') { hiss('highpass', 900, .3, .5); hiss('lowpass', 500, .3, .25, .07); this.timer = setInterval(() => Math.random() < .5 && drop(700 + Math.random() * 900, .02, .08), 260); }
    if (kind === 'attic') { hiss('bandpass', 1400, .5, .45); hiss('lowpass', 260, .5, .4, .05); this.timer = setInterval(() => Math.random() < .55 && drop(1800 + Math.random() * 1600, .035, .02), 170); }
    if (kind === 'garden') { hiss('lowpass', 320, .4, .3, .06); this.timer = setInterval(() => Math.random() < .3 && drop(1000 + Math.random() * 500, .03, .16), 900); }
    if (kind === 'wind') { hiss('bandpass', 420, .8, .45, .08); hiss('highpass', 1500, .3, .12); this.timer = setInterval(() => {}, 1e6); }
  },
};
