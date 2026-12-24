'use strict';
/* Model, geometry and drawing. Nothing here touches the interface. */
const INK = {
  light: { ink: '#22302c', red: '#b5483a', ochre: '#b98324', green: '#4c7a56', blue: '#3c6a8c', plum: '#7d5273', grey: '#8a928c' },
  dark: { ink: '#ebe6d8', red: '#e08873', ochre: '#e0b560', green: '#93c09a', blue: '#8db8d6', plum: '#c79abb', grey: '#98a09a' },
};
const FILL = { ink: '#fffdf6', red: '#f0cdc0', ochre: '#f3deae', green: '#cfe0c8', blue: '#c9dce6', plum: '#e2d0dd', grey: '#dcded8' };
const COLORS = Object.keys(FILL);
const FONT = 'Onest, sans-serif';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const clone = o => JSON.parse(JSON.stringify(o));
const isBox = it => it.t === 'card' || it.t === 'shape' || it.t === 'image' || it.t === 'text';

class Doc {
  constructor(board) {
    this.board = board; this.items = board.items; this.map = new Map(this.items.map(i => [i.id, i]));
    this.undoStack = []; this.redoStack = []; this.tx = null; this.onchange = () => {};
  }
  get(id) { return this.map.get(id); }
  begin() { if (!this.tx) this.tx = new Map(); }
  touch(it) { if (!this.tx.has(it.id)) this.tx.set(it.id, { before: clone(it), idx: this.items.indexOf(it) }); }
  add(it, idx) {
    if (!this.tx.has(it.id)) this.tx.set(it.id, { before: null, idx: this.items.length });
    if (idx === undefined) this.items.push(it); else this.items.splice(idx, 0, it);
    this.map.set(it.id, it); return it;
  }
  remove(it) {
    this.touch(it); this.items.splice(this.items.indexOf(it), 1); this.map.delete(it.id);
    for (const a of this.items.filter(a => a.t === 'arrow' && (a.a.id === it.id || a.b.id === it.id))) this.remove(a);
  }
  commit() {
    if (!this.tx) return;
    const ops = [];
    for (const [id, o] of this.tx) {
      const now = this.map.get(id), after = now ? clone(now) : null;
      if (!o.before && !after) continue;
      if (JSON.stringify(o.before) === JSON.stringify(after)) continue;
      ops.push({ id, before: o.before, after, idx: o.idx });
    }
    this.tx = null;
    if (ops.length) { this.undoStack.push(ops); if (this.undoStack.length > 200) this.undoStack.shift(); this.redoStack = []; this.onchange(); }
  }
  cancel() { if (!this.tx) return; const ops = [...this.tx].map(([id, o]) => ({ id, before: o.before, idx: o.idx })); this.tx = null; this.apply(ops, 'before'); }
  apply(ops, side) {
    for (const o of [...ops].sort((a, b) => a.idx - b.idx)) {
      const cur = this.map.get(o.id), want = o[side];
      const was = o[side === 'before' ? 'after' : 'before'];
      if (was && want) { // only the fields this step changed, and only if nobody has changed them since
        if (!cur) continue;
        const n = clone(cur), eqv = (a, b) => JSON.stringify(a) === JSON.stringify(b);
        for (const k of new Set([...Object.keys(was), ...Object.keys(want)])) if (!eqv(was[k], want[k]) && eqv(cur[k], was[k])) { if (want[k] === undefined) delete n[k]; else n[k] = clone(want[k]); }
        this.items[this.items.indexOf(cur)] = n; this.map.set(o.id, n);
      } else if (cur && want) { const n = clone(want); this.items[this.items.indexOf(cur)] = n; this.map.set(o.id, n); }
      else if (cur) { this.items.splice(this.items.indexOf(cur), 1); this.map.delete(o.id); }
      else if (want) { const n = clone(want); this.items.splice(Math.min(o.idx, this.items.length), 0, n); this.map.set(o.id, n); }
    }
    for (const a of this.items.filter(a => a.t === 'arrow' && [a.a, a.b].some(p => p.id && !this.map.has(p.id)))) { this.items.splice(this.items.indexOf(a), 1); this.map.delete(a.id); }
  }
  undo() { const o = this.undoStack.pop(); if (!o) return false; this.apply(o, 'before'); this.redoStack.push(o); this.onchange(); return true; }
  redo() { const o = this.redoStack.pop(); if (!o) return false; this.apply(o, 'after'); this.undoStack.push(o); this.onchange(); return true; }
}

/* ---- geometry ---- */
function arrowEnds(doc, it) {
  const A = it.a.id && doc.get(it.a.id), B = it.b.id && doc.get(it.b.id);
  const mid = o => ({ x: o.x + o.w / 2, y: o.y + o.h / 2 });
  let p = A ? mid(A) : it.a, q = B ? mid(B) : it.b;
  const p0 = p, q0 = q;
  if (A) p = edge(A, q0); if (B) q = edge(B, p0);
  return [p, q];
}
function edge(o, to) {
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2, dx = to.x - cx, dy = to.y - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const hw = o.w / 2 + 6, hh = o.h / 2 + 6;
  let k;
  if (o.kind === 'ellipse') k = 1 / Math.hypot(dx / hw, dy / hh);
  else if (o.kind === 'diamond') k = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
  else k = Math.min(dx ? hw / Math.abs(dx) : 1e9, dy ? hh / Math.abs(dy) : 1e9);
  k = Math.min(k, 1);
  return { x: cx + dx * k, y: cy + dy * k };
}
function bounds(doc, it) {
  if (it.t === 'arrow') { const [p, q] = arrowEnds(doc, it); return { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(p.x - q.x), h: Math.abs(p.y - q.y) }; }
  return { x: it.x, y: it.y, w: it.w, h: it.h };
}
function union(doc, list) {
  if (!list.length) return null;
  let a = 1e12, b = 1e12, c = -1e12, d = -1e12;
  for (const it of list) { const r = bounds(doc, it); a = Math.min(a, r.x); b = Math.min(b, r.y); c = Math.max(c, r.x + r.w); d = Math.max(d, r.y + r.h); }
  return { x: a, y: b, w: c - a, h: d - b };
}
const meets = (r, s) => r.x <= s.x + s.w && r.x + r.w >= s.x && r.y <= s.y + s.h && r.y + r.h >= s.y;
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
function hits(doc, it, x, y, tol) {
  if (it.t === 'stroke') {
    if (x < it.x - tol || y < it.y - tol || x > it.x + it.w + tol || y > it.y + it.h + tol) return false;
    const p = it.pts, r = tol + it.size / 2; x -= it.x; y -= it.y;
    if (p.length === 3) return Math.hypot(p[0] - x, p[1] - y) < r;
    for (let i = 3; i < p.length; i += 3) if (segDist(x, y, p[i - 3], p[i - 2], p[i], p[i + 1]) < r) return true;
    return false;
  }
  if (it.t === 'arrow') { const [p, q] = arrowEnds(doc, it); return segDist(x, y, p.x, p.y, q.x, q.y) < tol + 3; }
  if (it.t === 'frame') { // a frame is taken by its title or its edge, so what is inside stays easy to grab
    const inX = x > it.x - tol && x < it.x + it.w + tol, inY = y > it.y - tol && y < it.y + it.h + tol;
    if (inX && y > it.y - 30 && y < it.y) return true;
    return inX && inY && (Math.min(Math.abs(x - it.x), Math.abs(x - it.x - it.w)) < tol || Math.min(Math.abs(y - it.y), Math.abs(y - it.y - it.h)) < tol);
  }
  return x >= it.x && y >= it.y && x <= it.x + it.w && y <= it.y + it.h;
}

/* ---- strokes ---- */
const f1 = n => Math.round(n * 10) / 10;
const pathCache = new WeakMap();
function strokeD(it) { // one outline out of discs and tapering quads, all wound the same way
  const p = it.pts, n = p.length / 3, r = i => Math.max(.4, it.size * (.35 + .65 * p[i * 3 + 2]) / 2);
  let d = '';
  for (let i = 0; i < n; i++) {
    const x = p[i * 3], y = p[i * 3 + 1], a = r(i);
    d += `M${f1(x - a)} ${f1(y)}a${f1(a)} ${f1(a)} 0 1 1 ${f1(2 * a)} 0a${f1(a)} ${f1(a)} 0 1 1 ${f1(-2 * a)} 0z`;
    if (i) {
      const u = p[i * 3 - 3], v = p[i * 3 - 2], b = r(i - 1), l = Math.hypot(x - u, y - v);
      if (l > .01) { const nx = (y - v) / l, ny = (u - x) / l; d += `M${f1(u + nx * b)} ${f1(v + ny * b)}L${f1(x + nx * a)} ${f1(y + ny * a)}L${f1(x - nx * a)} ${f1(y - ny * a)}L${f1(u - nx * b)} ${f1(v - ny * b)}z`; }
    }
  }
  return d;
}
function lineD(it, upto = 1) {
  const p = it.pts, n = Math.max(1, Math.ceil(p.length / 3 * upto));
  let d = `M${f1(p[0])} ${f1(p[1])}`;
  if (n === 1) return d + 'l.1 0';
  for (let i = 1; i < n - 1; i++) { const a = i * 3; d += `Q${f1(p[a])} ${f1(p[a + 1])} ${f1((p[a] + p[a + 3]) / 2)} ${f1((p[a + 1] + p[a + 4]) / 2)}`; }
  return d + `L${f1(p[n * 3 - 3])} ${f1(p[n * 3 - 2])}`;
}
function paths(it) {
  let c = pathCache.get(it);
  if (!c || c.n !== it.pts.length || c.w !== it.w || c.h !== it.h) { c = { n: it.pts.length, w: it.w, h: it.h, line: new Path2D(lineD(it)), full: null }; pathCache.set(it, c); }
  return c;
}

/* ---- text ---- */
const mctx = document.createElement('canvas').getContext('2d');
const wrapCache = new Map();
function wrap(text, size, width, weight = 400) {
  const key = size + '|' + Math.round(width) + '|' + weight + '|' + text;
  let r = wrapCache.get(key); if (r) return r;
  mctx.font = `${weight} ${size}px ${FONT}`; r = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (let word of para.split(' ')) {
      const t = line ? line + ' ' + word : word;
      if (mctx.measureText(t).width <= width) { line = t; continue; }
      if (line) r.push(line);
      while (word.length > 1 && mctx.measureText(word).width > width) { let k = word.length; while (k > 1 && mctx.measureText(word.slice(0, k)).width > width) k--; r.push(word.slice(0, k)); word = word.slice(k); }
      line = word;
    }
    r.push(line);
  }
  if (wrapCache.size > 4000) wrapCache.clear();
  wrapCache.set(key, r); return r;
}
const LH = 1.35, PAD = 16, CARD_FS = 17;
function displayed(it) {
  const t=it.t==='card'?cardBody(it):it.text;
  return it.bullet?t.split('\n').map(l=>'• '+l).join('\n'):t;
}
function drawLines(c,it,lines,x,y,size){
  const first=y+size*LH/2;
  lines.forEach((s,n)=>{
    const top=first+n*size*LH;
    c.fillText(s,x,top);
    if(it.strike)c.fillRect(x,top,c.measureText(s).width,Math.max(1,size/16));
  });
}
function fitItem(it) { // text never runs out of its box
  if (it.t === 'card') it.h = Math.max(it.h, wrap(displayed(it), textSize(it), it.w - PAD * 2, it.bold?700:500).length * textSize(it) * LH + PAD * 2 + 22);
  if (it.t === 'shape' && it.text) it.h = Math.max(it.h, wrap(it.text, CARD_FS, it.w * (it.kind === 'rect' ? 1 : .68) - 24, 500).length * CARD_FS * LH / (it.kind === 'rect' ? 1 : .68) + 24);
  if (it.t === 'text') { mctx.font = `${it.bold?700:500} ${it.size}px ${FONT}`; const l = displayed(it).split('\n'); it.w = Math.max(10, ...l.map(s => mctx.measureText(s).width)) + 4; it.h = l.length * it.size * LH; }
}

/* ---- drawing ---- */
const imgs = new Map();
let onImage = () => {};
function picture(it) {
  let i = imgs.get(it.src);
  if (!i) { i = new Image(); i.onload = () => onImage(); i.src = it.src; imgs.set(it.src, i); }
  return i;
}
function shapePath(c, it) {
  c.beginPath();
  if (it.kind === 'ellipse') c.ellipse(it.x + it.w / 2, it.y + it.h / 2, it.w / 2, it.h / 2, 0, 0, 7);
  else if (it.kind === 'diamond') { c.moveTo(it.x + it.w / 2, it.y); c.lineTo(it.x + it.w, it.y + it.h / 2); c.lineTo(it.x + it.w / 2, it.y + it.h); c.lineTo(it.x, it.y + it.h / 2); c.closePath(); }
  else c.roundRect(it.x, it.y, it.w, it.h, 6);
}
function statusSpot(it) { return { x: it.x + it.w - 20, y: it.y + it.h - 20, r: 9 }; }
function drawItem(c, doc, it, env) { // env: {dark, z, many, part}
  const ink = INK[env.dark ? 'dark' : 'light'], part = env.part ?? 1;
  if (it.t === 'stroke') {
    c.save(); c.translate(it.x, it.y);
    const p = paths(it), col = ink[it.color] || ink.ink;
    if (it.marker) { c.globalAlpha *= .32; c.strokeStyle = col; c.lineWidth = it.size; c.lineCap = c.lineJoin = 'round'; c.stroke(part < 1 ? new Path2D(lineD(it, part)) : p.line); }
    else if (part < 1 || env.many || it.size * env.z < 1.6) { c.strokeStyle = col; c.lineWidth = Math.max(it.size * .75, .7 / env.z); c.lineCap = c.lineJoin = 'round'; c.stroke(part < 1 ? new Path2D(lineD(it, part)) : p.line); }
    else { if (!p.full) p.full = new Path2D(strokeD(it)); c.fillStyle = col; c.fill(p.full); }
    c.restore(); return;
  }
  if (part < 1) c.globalAlpha = part;
  if (it.t === 'card') {
    const done = it.status === 2;
    c.fillStyle = env.dark ? 'rgba(0,0,0,.35)' : 'rgba(40,50,44,.13)'; c.beginPath(); c.roundRect(it.x + 1, it.y + 4, it.w, it.h, 5); c.fill();
    c.fillStyle = FILL[it.color] || FILL.ink; c.beginPath(); c.roundRect(it.x, it.y, it.w, it.h, 5); c.fill();
    if (it.w * env.z > 46) {
      c.fillStyle = done ? '#22302c99' : '#22302c'; c.font = `${it.bold?700:500} ${textSize(it)}px ${FONT}`; c.textBaseline = 'middle'; c.textAlign = 'left';
      drawLines(c,it,wrap(displayed(it),textSize(it),it.w-PAD*2,it.bold?700:500),it.x+PAD,it.y+PAD,textSize(it));
      c.font='600 13px '+FONT;c.fillText(itemLabel(it),it.x+PAD,it.y+it.h-19,it.w-56);
      const s = statusSpot(it);
      if (done) { const g = c.createRadialGradient(s.x, s.y, 0, s.x, s.y, 30); g.addColorStop(0, 'rgba(240,164,52,.6)'); g.addColorStop(1, 'rgba(240,164,52,0)'); c.save(); c.beginPath(); c.roundRect(it.x, it.y, it.w, it.h, 5); c.clip(); c.fillStyle = g; c.fillRect(s.x - 30, s.y - 30, 60, 60); c.restore(); }
      c.beginPath(); c.arc(s.x, s.y, s.r, 0, 7); c.fillStyle = done ? '#d98a1f' : 'rgba(255,255,255,.45)'; c.fill(); c.lineWidth = 1.6; c.strokeStyle = done ? '#b86f12' : '#22302c70'; c.stroke();
      if (it.status === 1) { c.beginPath(); c.arc(s.x, s.y, s.r - 3, Math.PI / 2, Math.PI * 1.5); c.fillStyle = '#22302ca0'; c.fill(); }
      if (done) { c.beginPath(); c.moveTo(s.x - 4, s.y); c.lineTo(s.x - 1, s.y + 3.4); c.lineTo(s.x + 4.4, s.y - 3.4); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke(); }
    }
  } else if (it.t === 'text') {
    c.fillStyle = ink[it.color] || ink.ink; c.font = `${it.bold?700:500} ${it.size}px ${FONT}`; c.textBaseline = 'middle'; c.textAlign = 'left';
    drawLines(c,it,displayed(it).split('\n'),it.x,it.y,it.size);
  } else if (it.t === 'shape') {
    shapePath(c, it); c.fillStyle = (ink[it.color] || ink.ink) + (env.dark ? '2b' : '1c'); c.fill(); c.strokeStyle = ink[it.color] || ink.ink; c.lineWidth = 2.2; c.lineJoin = 'round'; c.stroke();
    if (it.text) {
      const l = wrap(it.text, CARD_FS, it.w * (it.kind === 'rect' ? 1 : .68) - 24, 500); c.fillStyle = ink.ink; c.font = `500 ${CARD_FS}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      l.forEach((s, i) => c.fillText(s, it.x + it.w / 2, it.y + it.h / 2 + (i - (l.length - 1) / 2) * CARD_FS * LH)); c.textAlign = 'left';
    }
  } else if (it.t === 'arrow') {
    const [p, q] = arrowEnds(doc, it), a = Math.atan2(q.y - p.y, q.x - p.x), k = 13;
    c.strokeStyle = ink[it.color] || ink.ink; c.lineWidth = 2.4; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y);
    c.moveTo(q.x - k * Math.cos(a - .45), q.y - k * Math.sin(a - .45)); c.lineTo(q.x, q.y); c.lineTo(q.x - k * Math.cos(a + .45), q.y - k * Math.sin(a + .45)); c.stroke();
  } else if (it.t === 'image') {
    const i = picture(it); if (i.complete && i.naturalWidth) c.drawImage(i, it.x, it.y, it.w, it.h); else { c.fillStyle = '#8886'; c.fillRect(it.x, it.y, it.w, it.h); }
  } else if (it.t === 'frame' && !env.noFrames) {
    c.fillStyle = env.dark ? 'rgba(255,255,255,.035)' : 'rgba(255,255,255,.5)'; c.fillRect(it.x, it.y, it.w, it.h);
    c.strokeStyle = ink.grey; c.lineWidth = 1.4 / Math.min(1, env.z); c.strokeRect(it.x, it.y, it.w, it.h);
    const fs = Math.min(40, 15 / Math.min(1, env.z)); c.fillStyle = ink.grey; c.font = `600 ${fs}px ${FONT}`; c.textBaseline = 'alphabetic'; c.textAlign = 'left'; c.fillText(it.title, it.x, it.y - fs * .55);
  }
  c.globalAlpha = 1;
}
function drawAll(c, doc, items, view, env) {
  const seen = items.filter(it => { const b = bounds(doc, it); return meets({ x: b.x - 30, y: b.y - 40, w: b.w + 60, h: b.h + 70 }, view); });
  env.many = seen.length > 900;
  for (const it of seen) if (it.t === 'frame') drawItem(c, doc, it, env);
  for (const it of seen) if (it.t !== 'frame') drawItem(c, doc, it, env);
  return seen.length;
}

/* ---- export ---- */
async function picturesReady(items) {
  await Promise.all(items.filter(i => i.t === 'image').map(i => picture(i).decode().catch(() => {})));
}
async function toCanvas(doc, rect, scale, items = doc.items) {
  await picturesReady(items); await document.fonts.ready;
  const k = Math.min(scale, 12000 / Math.max(rect.w, rect.h), Math.sqrt(6e7 / (rect.w * rect.h)));
  const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(rect.w * k)); cv.height = Math.max(1, Math.round(rect.h * k));
  const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.scale(k, k); c.translate(-rect.x, -rect.y);
  drawAll(c, doc, items, rect, { dark: false, z: Math.max(k, 1), noFrames: true }); return cv;
}
async function toPDF(doc, rects, items = doc.items) { // one page per rect, pictures as JPEG, no library
  const enc = new TextEncoder(), out = [], off = []; let len = 0;
  const put = d => { const b = typeof d === 'string' ? enc.encode(d) : d; out.push(b); len += b.length; };
  const obj = (n, s) => { off[n] = len; put(`${n} 0 obj\n${s}\nendobj\n`); };
  put('%PDF-1.4\n');
  obj(1, '<</Type/Catalog/Pages 2 0 R>>');
  obj(2, `<</Type/Pages/Count ${rects.length}/Kids[${rects.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`);
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i], cv = await toCanvas(doc, r, 2.5, items), n = 3 + i * 3, long = 842, k = long / Math.max(r.w, r.h), W = (r.w * k).toFixed(2), H = (r.h * k).toFixed(2);
    const jpg = new Uint8Array(await (await new Promise(ok => cv.toBlob(ok, 'image/jpeg', .92))).arrayBuffer()), cmd = `q ${W} 0 0 ${H} 0 0 cm /I Do Q`;
    obj(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Contents ${n + 1} 0 R/Resources<</XObject<</I ${n + 2} 0 R>>>>>>`);
    obj(n + 1, `<</Length ${cmd.length}>>stream\n${cmd}\nendstream`);
    off[n + 2] = len; put(`${n + 2} 0 obj\n<</Type/XObject/Subtype/Image/Width ${cv.width}/Height ${cv.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>stream\n`); put(jpg); put('\nendstream\nendobj\n');
  }
  const start = len, N = 3 + rects.length * 3;
  put(`xref\n0 ${N}\n0000000000 65535 f \n`); for (let i = 1; i < N; i++) put(String(off[i]).padStart(10, '0') + ' 00000 n \n');
  put(`trailer<</Size ${N}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`);
  return new Blob(out, { type: 'application/pdf' });
}
function toSVG(doc, rect, items = doc.items) {
  const I = INK.light, esc = s => String(s).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[m]), o = [];
  const lines = (l, x, y, fs, col, anchor = 'start') => l.map((s, i) => `<text x="${f1(x)}" y="${f1(y + (i + .5) * fs * LH + fs * .35)}" font-size="${fs}" fill="${col}" text-anchor="${anchor}">${esc(s)}</text>`).join('');
  for (const it of items) {
    const col = I[it.color] || I.ink;
    o.push(`<g font-weight="${it.bold?700:500}" text-decoration="${it.strike?'line-through':'none'}">`);
    if (it.t === 'stroke') o.push(it.marker ? `<path transform="translate(${f1(it.x)} ${f1(it.y)})" d="${lineD(it)}" fill="none" stroke="${col}" stroke-opacity=".32" stroke-width="${it.size}" stroke-linecap="round" stroke-linejoin="round"/>` : `<path transform="translate(${f1(it.x)} ${f1(it.y)})" d="${strokeD(it)}" fill="${col}"/>`);
    if (it.t === 'card') { o.push(`<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" rx="5" fill="${FILL[it.color] || FILL.ink}" stroke="#22302c22"/>` + lines(wrap(displayed(it),textSize(it),it.w-PAD*2,it.bold?700:500), it.x + PAD, it.y + PAD, textSize(it), '#22302c')); const s = statusSpot(it); o.push(`<circle cx="${s.x}" cy="${s.y}" r="${s.r}" fill="${it.status === 2 ? '#d98a1f' : it.status === 1 ? '#22302c70' : '#fff'}" stroke="#22302c70"/>`); }
    if (it.t === 'text') o.push(lines(displayed(it).split('\n'), it.x, it.y, it.size, col));
    if (it.t === 'shape') {
      const a = `fill="${col}" fill-opacity=".11" stroke="${col}" stroke-width="2.2"`, cx = it.x + it.w / 2, cy = it.y + it.h / 2;
      o.push(it.kind === 'ellipse' ? `<ellipse cx="${cx}" cy="${cy}" rx="${it.w / 2}" ry="${it.h / 2}" ${a}/>` : it.kind === 'diamond' ? `<path d="M${cx} ${it.y}L${it.x + it.w} ${cy}L${cx} ${it.y + it.h}L${it.x} ${cy}z" ${a}/>` : `<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" rx="6" ${a}/>`);
      if (it.text) { const l = wrap(it.text, CARD_FS, it.w * (it.kind === 'rect' ? 1 : .68) - 24, 500); o.push(lines(l, cx, cy - l.length * CARD_FS * LH / 2, CARD_FS, I.ink, 'middle')); }
    }
    if (it.t === 'arrow') { const [p, q] = arrowEnds(doc, it), a = Math.atan2(q.y - p.y, q.x - p.x), h = s => `${f1(q.x - 13 * Math.cos(a + s))} ${f1(q.y - 13 * Math.sin(a + s))}`; o.push(`<path d="M${f1(p.x)} ${f1(p.y)}L${f1(q.x)} ${f1(q.y)}M${h(-.45)}L${f1(q.x)} ${f1(q.y)}L${h(.45)}" fill="none" stroke="${col}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`); }
    if (it.t === 'image') o.push(`<image x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" preserveAspectRatio="none" href="${esc(it.src)}"/>`);
    o.push("</g>");
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${rect.x} ${rect.y} ${rect.w} ${rect.h}" width="${rect.w}" height="${rect.h}" font-family="Onest, Arial, sans-serif" font-weight="500"><rect x="${rect.x}" y="${rect.y}" width="${rect.w}" height="${rect.h}" fill="#fff"/>${o.join('\n')}</svg>`;
}
