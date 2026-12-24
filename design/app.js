'use strict';
const $ = id => document.getElementById(id), cv = $('board'), ctx = cv.getContext('2d'), wx = $('weather').getContext('2d');
let W = 0, H = 0, D = 1, doc = null, cam = { x: 0, y: 0, z: 1 }, dirty = true, tool = 'select', sel = new Set(), view = 'board';
let act = null, editing = null, away = false, showing = null, replay = null, fly = null, penSeen = false, lastMove = Date.now(), space = false, drawn = 0;
let prefs = { mode: 'auto', sheet: 'auto', grid: 'dots', veil: 88, pen: { color: 'ink', size: 4 }, marker: { color: 'ochre', size: 22 }, card: 'ink', shape: 'rect', line: 'ink', finished: 0, idle: '0' };
const narrow = () => innerWidth <= 760, low = () => !narrow() && innerHeight <= 520; // low: a phone on its side
const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? b : c;

/* ---- storage ---- */
// Open the existing schema as-is. Requiring a version upgrade would block
// the entire app while an older tab holds its database connection.
let storage, temporary = false;
function connectStorage() {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('expanse');
    const timer=setTimeout(()=>reject(Error('Библиотека не ответила вовремя')),5000);
    req.onupgradeneeded=()=>{
      const db=req.result;
      db.createObjectStore('boards',{keyPath:'id'});
      db.createObjectStore('kv');
      db.createObjectStore('versions',{keyPath:'key'}).createIndex('board','board');
    };
    req.onblocked=()=>{ $('hello').textContent='Библиотека занята другой вкладкой Простора…'; };
    req.onerror=()=>{clearTimeout(timer);reject(req.error);};
    req.onsuccess=()=>{
      clearTimeout(timer);
      const db=req.result;
      if(temporary){db.close();return;}
      db.onversionchange=()=>{
        db.close();
        $('storageNote').textContent='Библиотека обновляется. Скачайте копию открытой доски и обновите страницу.';
        $('storageNote').hidden=false;
      };
      resolve(db);
    };
  });
}
const sessionData={boards:new Map(),kv:new Map()};
function sessionStore(items){
  return {
    get:key=>({result:items.has(key)?clone(items.get(key)):undefined}),
    getAll:()=>({result:clone([...items.values()])}),
    put(value,key=value.id){items.set(key,clone(value));return {result:key};}
  };
}
async function db(store, mode, fn) {
  if(temporary)return fn(sessionStore(sessionData[store]))?.result;
  const t=storage.transaction(store,mode), q=fn(t.objectStore(store));
  return new Promise((ok,no)=>{
    t.oncomplete=()=>ok(q?.result);
    t.onerror=t.onabort=()=>no(t.error);
  });
}
let saveT = 0, unsaved = false;
function save() { if(viewOnly())return; unsaved = true; clearTimeout(saveT); saveT = setTimeout(flush, 500); }
let saving = Promise.resolve();
function flush() { return saving = saving.then(writeBoard, writeBoard); }
async function writeBoard() {
  clearTimeout(saveT); if (!unsaved || !doc) return; unsaved = false; const b = doc.board; b.items = doc.items; b.cam = cam; b.w = W; b.updated = Date.now();
  const was = b.rev || 0;
  try {
    b.rev = was + 1; let clash = false;
    if (temporary) await putBoard(b);
    else await db('boards', 'readwrite', s => { const q = s.get(b.id); q.onsuccess = () => { const o = q.result; if (o && (o.rev || 0) !== was) { clash = true; b.id = uid(); b.title = (b.title || 'Без названия') + ' (вторая вкладка)'; b.rev = 1; } s.put(b); }; });
    if (!temporary) clearDraft(b);
    if (b._checkpoint) { delete b._checkpoint; archive(b).catch(() => toast('Недостаточно места для версии')); }
    if (clash && doc && doc.board === b) { $('title').value = b.title; toast('Эту доску изменили в другой вкладке. Ваши правки сохранены отдельной доской', null, null, 9000); }
  } catch (e) { b.rev=was; unsaved = true; toast('Не получилось сохранить: на устройстве мало места. Скачайте копию доски.', 'Скачать', saveCopy, 12000); }
}
const savePrefs = () => db('kv', 'readwrite', s => s.put(prefs, 'prefs')).catch(() => {});
addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => document.hidden && flush());

/* ---- looks ---- */
const isDark = () => prefs.sheet === 'auto' ? Place.isDark(prefs.mode) : prefs.sheet === 'dark';
function lampsLit() { if (!doc) return 0; if (doc.board.done) return 7; const c = doc.items.filter(i => i.t === 'card'), n = c.filter(i => i.status === 2).length; return n ? Math.max(1, Math.min(7, Math.floor(n / Math.max(c.length, 7) * 7))) : 0; }
function dress(force) {
  const p = doc ? doc.board.place : prefs.last || 'garden', scene = force || Place.isDark(prefs.mode); Place.set(p, scene, doc ? lampsLit() : 7);
  const paper = PLACES[p].paper[isDark() ? 1 : 0]; $('veil').style.background = paper; $('veil').style.opacity = prefs.veil / 100;
  document.documentElement.style.setProperty('--sheetink', isDark() ? '#ebe6d8' : '#22302c');
  drawRoom(); $('lampCount').textContent = lampsLit() || ''; dirty = true;
}
function resize() { W = innerWidth; H = innerHeight; D = Math.min(2, devicePixelRatio || 1); cv.width = W * D; cv.height = H * D; $('weather').width = W; $('weather').height = H; dirty = true; revealEdit(); placeEdit(); }
addEventListener('resize', resize);
const S = (x, y) => ({ x: (x - cam.x) * cam.z, y: (y - cam.y) * cam.z }), Wd = (x, y) => ({ x: x / cam.z + cam.x, y: y / cam.z + cam.y });
onImage = () => { ver++; dirty = true; };

function grid() {
  if (prefs.grid === 'none') return;
  let step = 32; while (step * cam.z < 18) step *= 4; const s = step * cam.z, ox = -((cam.x * cam.z) % s), oy = -((cam.y * cam.z) % s);
  ctx.fillStyle = ctx.strokeStyle = isDark() ? 'rgba(235,230,216,.17)' : 'rgba(34,48,44,.17)'; ctx.lineWidth = 1; ctx.beginPath();
  if (prefs.grid === 'dots') { for (let x = ox; x < W + s; x += s) for (let y = oy; y < H + s; y += s) ctx.rect(x - 1, y - 1, 2, 2); ctx.fill(); return; }
  ctx.globalAlpha = .7; if (prefs.grid === 'cells') for (let x = ox; x < W + s; x += s) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = oy; y < H + s; y += s) { ctx.moveTo(0, y); ctx.lineTo(W, y); } ctx.stroke(); ctx.globalAlpha = 1;
}
/* A big board is painted once into a layer larger than the screen; moving around and drawing only copy it. */
const layer = document.createElement('canvas'), lctx = layer.getContext('2d'); let L = null, ver = 0, camAt = 0, camWas = '', stale = false;
function blit(list, env) {
  if (doc.items.length < 300 || (act && ['move', 'size', 'end', 'erase'].includes(act.kind)) || editing) return false;
  const key = ver + '|' + env.dark + '|' + D + '|' + W + '|' + H, moving = performance.now() - camAt < 150 || !!fly || !!pinch, k = L ? cam.z / L.z : 0;
  const vw = W / cam.z, vh = H / cam.z, holds = L && L.key === key && (moving ? k > .45 && k < 2.2 : k === 1), covers = holds && cam.x >= L.x - 1e-6 && cam.y >= L.y - 1e-6 && cam.x + vw <= L.x + L.w && cam.y + vh <= L.y + L.h;
  if (!covers) {
    const m = .3, cw = Math.round(W * (1 + 2 * m) * D), ch = Math.round(H * (1 + 2 * m) * D); if (layer.width !== cw || layer.height !== ch) { layer.width = cw; layer.height = ch; }
    L = { key, z: cam.z, x: cam.x - vw * m, y: cam.y - vh * m, w: vw * (1 + 2 * m), h: vh * (1 + 2 * m) }; const q = D * cam.z;
    lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.clearRect(0, 0, cw, ch); lctx.setTransform(q, 0, 0, q, -L.x * q, -L.y * q); drawn = drawAll(lctx, doc, list, { x: L.x, y: L.y, w: L.w, h: L.h }, env);
  }
  const r = cam.z / L.z, q = D * cam.z; let x = (L.x - cam.x) * q, y = (L.y - cam.y) * q; if (r === 1) { x = Math.round(x); y = Math.round(y); }
  stale = r !== 1; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(layer, x, y, layer.width * r, layer.height * r); ctx.restore(); return true;
}
function render() {
  const cw = cam.x + '|' + cam.y + '|' + cam.z; if (cw !== camWas) { camWas = cw; camAt = performance.now(); }
  dirty = false; ctx.setTransform(D, 0, 0, D, 0, 0); ctx.clearRect(0, 0, W, H); if (!doc || view !== 'board') return;
  if (!showing) grid();
  ctx.setTransform(D * cam.z, 0, 0, D * cam.z, -cam.x * cam.z * D, -cam.y * cam.z * D);
  const env = { dark: isDark(), z: cam.z }, vis = { x: cam.x, y: cam.y, w: W / cam.z, h: H / cam.z };
  if (replay) {
    for (const s of replay.steps) { if (s.at > replay.t) continue; const k = Math.min(1, (replay.t - s.at) / s.len); drawItem(ctx, doc, s.it, { ...env, part: k < 1 ? k : undefined }); }
  } else {
    const list = editing && !editing.isNew ? doc.items.filter(i => i.id !== editing.it.id || i.t !== 'text') : doc.items;
    const visible = focusItems(list); if (visible !== list || !blit(list, env)) drawn = drawAll(ctx, doc, visible, vis, env);
  }
  if (act && act.ghost) drawItem(ctx, doc, act.ghost, env);
  const px = 1 / cam.z, acc = PLACES[doc.board.place].accent;
  if (!showing && !replay) {
    ctx.strokeStyle = acc; ctx.lineWidth = 2 * px;
    for (const id of sel) { const it = doc.get(id); if (!it) { sel.delete(id); continue; } if (it.t === 'arrow') { const [p, q] = arrowEnds(doc, it); ctx.fillStyle = acc; for (const e of [p, q]) { ctx.beginPath(); ctx.arc(e.x, e.y, 6 * px, 0, 7); ctx.fill(); } } else { const b = bounds(doc, it); ctx.strokeRect(b.x - 4 * px, b.y - 4 * px, b.w + 8 * px, b.h + 8 * px); } }
    const b = box(); if (b && !editing && !chosen().some(i=>i.locked)) {
      for (const h of handles(b)) { ctx.fillStyle = '#fffdf6'; ctx.beginPath(); ctx.arc(h.x, h.y, 6 * px, 0, 7); ctx.fill(); ctx.stroke(); }
      const o = single(); if (o && (o.t === 'card' || o.t === 'shape')) for (const g of grow(o)) { ctx.globalAlpha = .9; ctx.fillStyle = acc; ctx.beginPath(); ctx.arc(g.x, g.y, 9 * px, 0, 7); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.moveTo(g.x - 4 * px, g.y); ctx.lineTo(g.x + 4 * px, g.y); ctx.moveTo(g.x, g.y - 4 * px); ctx.lineTo(g.x, g.y + 4 * px); ctx.stroke(); ctx.globalAlpha = 1; ctx.strokeStyle = acc; }
    }
    if (act && act.kind === 'marquee') { const r = act.r; ctx.fillStyle = acc + '26'; ctx.fillRect(r.x, r.y, r.w, r.h); ctx.lineWidth = px; ctx.strokeRect(r.x, r.y, r.w, r.h); }
  }
  drawExtras(vis); $('bFit').textContent = Math.round(cam.z * 100) + '%'; placeSel(); placeEdit(); Place.parallax(cam);
}
let wt = 0;
function tick(t) {
  if (fly) { const k = Math.min(1, (t - fly.t0) / fly.ms), e = k < .5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2, a = fly.a, b = fly.b; const z = Math.exp(Math.log(a.z) + (Math.log(b.z) - Math.log(a.z)) * e); const u = Math.abs(a.z - b.z) < 1e-6 ? e : (1 / a.z - 1 / z) / (1 / a.z - 1 / b.z); cam = { z, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u }; if (k === 1) { cam = { ...b }; const f = fly.end; fly = null; if (f) f(); } dirty = true; }
  if (replay && !replay.paused) { replay.t += Math.min(50, t - (replay.last || t)); replay.last = t; dirty = true; if (replay.t > replay.total + 500) { const f = replay.end; replay = null; document.body.classList.remove('showing'); if (f) f(); } }
  if (stale && !fly && !pinch && performance.now() - camAt > 160) { stale = false; dirty = true; }
  if (dirty) render();
  const clear = away || !doc || prefs.veil < 97; if (clear && !document.hidden && t - wt > (away || !doc ? 22 : 45)) { wt = t; Place.frame(t / 1000, wx, W, H); }
  if (!$('studio').open && prefs.idle === '1' && doc && !away && !act && !editing && !showing && !replay && view === 'board' && $('panel').hidden && doc.items.length && Date.now() - lastMove > 180000) lookUp();
  requestAnimationFrame(tick);
}

/* ---- camera ---- */
function goTo(r, ms = 600, pad = 70, end) { const z = Math.max(.03, Math.min(showing ? 8 : 1.6, (W - pad * 2) / Math.max(r.w, 1), (H - pad * 2) / Math.max(r.h, 1))); fly = { a: { ...cam }, b: { z, x: r.x + r.w / 2 - W / 2 / z, y: r.y + r.h / 2 - H / 2 / z }, t0: performance.now(), ms, end }; }
// Free part of the screen, measured from the bars themselves: a status bar or a phone on its side moves them.
function room() {
  const bar = $('views').getBoundingClientRect(), t = $('tools').getBoundingClientRect(), z = $('zoom').getBoundingClientRect();
  if (narrow()) return { l: 24, r: 24, t: bar.bottom + 30, b: H - t.top + 20 };
  if (low()) return { l: t.right + 20, r: 24, t: bar.bottom + 16, b: H - z.top + 10 };
  return { l: 96, r: 40, t: bar.bottom + 26, b: H - z.top + 16 };
}
function fit(ms) {
  const u = union(doc, doc.items); if (!u) return goTo({ x: -400, y: -300, w: 800, h: 600 }, ms);
  const { l, r, t, b } = room(), z = Math.max(.03, Math.min(1.4, (W - l - r) / Math.max(u.w, 1), (H - t - b) / Math.max(u.h, 1)));
  fly = { a: { ...cam }, b: { z, x: u.x + u.w / 2 - (l + W - r) / 2 / z, y: u.y + u.h / 2 - (t + H - b) / 2 / z }, t0: performance.now(), ms: ms || 600 };
}
function zoomAt(k, x, y) { fly = null; const z = Math.max(.03, Math.min(8, cam.z * k)), p = Wd(x, y); cam = { z, x: p.x - x / z, y: p.y - y / z }; dirty = true; }
cv.addEventListener('wheel', e => {
  if (!doc) return;
  e.preventDefault(); lastMove = Date.now(); const m = e.deltaMode ? 18 : 1, dx = e.deltaX * m, dy = e.deltaY * m, wheel = !dx && Math.abs(dy) >= 90 && Number.isInteger(e.deltaY);
  if (e.shiftKey && wheel) { fly = null; cam.x += dy / cam.z; dirty = true; } else if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-dy * (wheel ? .0022 : .011)), e.clientX, e.clientY); else if (wheel) zoomAt(Math.exp(-dy * .0018), e.clientX, e.clientY); else { fly = null; cam.x += dx / cam.z; cam.y += dy / cam.z; dirty = true; }
}, { passive: false });

/* ---- selection ---- */
const chosen = () => [...sel].map(i => doc.get(i)).filter(Boolean), single = () => sel.size === 1 ? doc.get([...sel][0]) : null;
const box = () => { const l = chosen().filter(i => i.t !== 'arrow'); return l.length ? union(doc, l) : null; };
const handles = b => [{ x: b.x, y: b.y, n: 0 }, { x: b.x + b.w, y: b.y, n: 1 }, { x: b.x + b.w, y: b.y + b.h, n: 2 }, { x: b.x, y: b.y + b.h, n: 3 }];
const grow = o => { const g = 24 / cam.z; return [{ x: o.x + o.w + g, y: o.y + o.h / 2, d: [1, 0] }, { x: o.x + o.w / 2, y: o.y + o.h + g, d: [0, 1] }, { x: o.x - g, y: o.y + o.h / 2, d: [-1, 0] }, { x: o.x + o.w / 2, y: o.y - g, d: [0, -1] }]; };
function pick(ids) { sel = expandSelection(ids); selBar(); dirty = true; }
function topAt(x, y, tol = 7 / cam.z, f = () => true) { for (let i = doc.items.length - 1; i >= 0; i--) { const it = doc.items[i]; if (inFocus(it) && it.t !== 'frame' && f(it) && hits(doc, it, x, y, tol)) return it; } for (let i = doc.items.length - 1; i >= 0; i--) { const it = doc.items[i]; if (inFocus(it) && it.t === 'frame' && f(it) && hits(doc, it, x, y, tol)) return it; } return null; }
const inside = fr => doc.items.filter(i => i !== fr && i.t !== 'arrow' && i.t !== 'frame' && i.x >= fr.x && i.y >= fr.y && i.x + i.w <= fr.x + fr.w && i.y + i.h <= fr.y + fr.h);
function bin(ids) { doc.begin(); for (const i of ids) { const it = doc.get(i); if (it && !it.locked) doc.remove(it); } doc.commit(); pick([]); }
function copyItems(list, dx, dy) { const groups=new Map(list.filter(i=>i.group).map(i=>[i.group,uid()])); const m = new Map(list.map(i => [i.id, uid()])); return list.filter(i => i.t !== 'arrow' || ((!i.a.id || m.has(i.a.id)) && (!i.b.id || m.has(i.b.id)))).map(i => { const n = clone(i); n.id = m.get(i.id);if(i.group)n.group=groups.get(i.group); n.at = Date.now(); if (n.t === 'arrow') for (const e of [n.a, n.b]) e.id ? e.id = m.get(e.id) : (e.x += dx, e.y += dy); else { n.x += dx; n.y += dy; } return n; }); }
function duplicate() { const l = copyItems(chosen(), 28, 28); doc.begin(); l.forEach(i => doc.add(i)); doc.commit(); pick(l.map(i => i.id)); }
function change(fn, list = chosen()) { doc.begin(); for (const i of list) { if(i.locked) continue; doc.touch(i); fn(i); if (isBox(i)) fitItem(i); } doc.commit(); selBar(); dirty = true; }

function selBar() {
  const l = chosen(), el = $('sel'); if (!l.length || showing || view !== 'board') { el.hidden = true; return; } el.hidden = false;
  const cards = l.filter(i => i.t === 'card'), o = single();
  const colors = (l.some(i => i.t !== 'image' && i.t !== 'frame') ? COLORS.map(c => `<button class="dot${l.every(i => i.color === c) ? ' on' : ''}" data-c="${c}" style="--d:${cards.length === l.length ? FILL[c] : INK[isDark() ? 'dark' : 'light'][c]}" aria-label="Цвет"></button>`).join('') : ''), sep = colors && '<hr>';
  el.innerHTML = (narrow() ? '' : colors + sep) + (cards.length ? `<button data-a="done">${cards.every(c => c.status === 2) ? 'Вернуть' : 'Готово'}</button>` : '') + (o && (isBox(o) && o.t !== 'image' || o.t === 'frame') ? '<button data-a="edit" title="Изменить текст (Enter)">Текст</button>' : '')
    + '<button data-a="dup" title="Копия (Ctrl+D)"><svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg></button><button data-a="png" title="Скачать выделенное"><svg viewBox="0 0 24 24"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg></button><button data-a="del" title="Удалить (Delete)"><svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg></button>' + (narrow() ? sep + colors : '');
  el.insertAdjacentHTML('afterbegin','<button data-action="details" title="Свойства и действия" aria-label="Свойства и действия">•••</button>');
  if (o?.link || o?.url) el.insertAdjacentHTML('afterbegin','<button data-action="follow">Открыть ↗</button>');
  placeSel();
}
function placeSel() { const el = $('sel'); if (el.hidden) return; const hide = act || editing || fly; el.style.visibility = hide ? 'hidden' : ''; const u = union(doc, chosen()); if (!u) return; const p = S(u.x + u.w / 2, u.y), q = S(0, u.y + u.h), hw = el.offsetWidth / 2 + 8, side = narrow() ? 0 : 66; let y = p.y - 42; if (y < 118) y = Math.min(H - (narrow() ? 74 : 16), q.y + 42 + el.offsetHeight); el.style.left = Math.max(hw + side, Math.min(W - hw, p.x)) + 'px'; if (narrow()) { const t = $('tools').getBoundingClientRect(); y = t.top - 8; }
  el.style.maxWidth = '';
  if (low()) { const a = $('tools').getBoundingClientRect().right + 8, z = $('zoom').getBoundingClientRect(); el.style.maxWidth = z.left - a - 8 + 'px'; el.style.left = (a + z.left - 8) / 2 + 'px'; y = z.bottom; }
  el.style.top = y + 'px'; }
$('sel').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; if (b.dataset.c) return change(i => { if (i.t !== 'image' && i.t !== 'frame') i.color = b.dataset.c; });
  const a = b.dataset.a; if (a === 'dup') duplicate(); if (a === 'del') bin(sel); if (a === 'edit') edit(single()); if (a === 'png') exportPanel('sel');
  if (a === 'done') { const c = chosen().filter(i => i.t === 'card'), all = c.every(i => i.status === 2); setStatus(c, all ? 0 : 2); }
});
function setStatus(list, s) { const n = lampsLit(); change(i => { i.status = s; }, list); const m = lampsLit(); if (m > n) toast(`Зажглась лампа, ${m} из 7`, 'Посмотреть', lookUp, 4000); }

/* ---- text ---- */
function edit(it, isNew) {
  if (!it || it.locked) return; if (editing) endEdit(); editing = { it, isNew }; const e = $('edit'); e.hidden = false; e.value = it.t === 'frame' ? it.title : it.text || ''; styleEdit(); placeEdit(); e.focus({ preventScroll: true }); if (isNew || it.t === 'frame') e.select(); else e.setSelectionRange(e.value.length, e.value.length); dirty = true; $('sel').style.visibility = 'hidden';
}
function styleEdit() {
  const e = $('edit'), it = editing.it, I = INK[isDark() ? 'dark' : 'light'], s = e.style; s.textAlign = it.t === 'shape' ? 'center' : 'left'; s.fontSize = (it.t === 'text' ? it.size : textSize(it)) + 'px'; s.fontWeight=it.bold?'700':'500';
  s.background = it.t === 'card' ? FILL[it.color] : it.t === 'text' ? 'transparent' : isDark() ? '#26302c' : '#fff'; s.color = it.t === 'card' ? '#22302c' : it.t === 'text' ? I[it.color] : I.ink; s.padding = it.t === 'card' ? PAD + 'px' : it.t === 'shape' ? '12px' : it.t === 'frame' ? '3px 8px' : '0'; s.whiteSpace = it.t === 'text' || it.t === 'frame' ? 'pre' : 'pre-wrap';
}
// The second tap of a double tap would otherwise reach the text field that has just opened and select a word in it.
cv.addEventListener('touchend', e => { if (editing && e.cancelable) e.preventDefault(); }, { passive: false });
// The keyboard has taken a part of the screen: keep what is being typed above it.
function revealEdit() {
  if (!editing || !matchMedia('(pointer:coarse)').matches) return;
  const it = editing.it, tight = H <= 300, top = tight ? 8 : $('views').getBoundingClientRect().bottom + 8, end = tight || low() ? H - 8 : $('tools').getBoundingClientRect().top - 8;
  const a = S(it.x, it.y).y, b = a + it.h * cam.z; if (a >= top && b <= end) return;
  fly = null; cam.y += (b - a > end - top || a < top ? a - top : b - end) / cam.z; dirty = true;
}
function placeEdit() {
  if (!editing) return; const e = $('edit'), it = editing.it; let x = it.x, y = it.y, w = it.w, h = it.h;
  if (it.t === 'text') { const t = { ...it, text: e.value }; fitItem(t); w = Math.max(60, t.w + it.size); h = t.h + 4; } if (it.t === 'frame') { y -= 36 / cam.z; w = 300; h = 32; } if (it.t === 'card') { const t = { ...it, text: e.value }; fitItem(t); h = t.h; }
  const p = S(x, y); e.style.width = w + 'px'; e.style.height = h + 'px'; e.style.transform = `translate(${p.x}px,${p.y}px) scale(${it.t === 'frame' ? 1 : cam.z})`; e.style.left = e.style.top = 0;
}
function endEdit(drop) {
  if (!editing) return; const { it, isNew } = editing, v = $('edit').value.replace(/\s+$/, ''); editing = null; $('edit').hidden = true; cv.focus({ preventScroll: true });
  const cur = doc.get(it.id); if (!cur) return; doc.begin();
  if (!drop) { doc.touch(cur); if (cur.t === 'frame') cur.title = v || cur.title; else { cur.text = v; fitItem(cur); } }
  if (cur.t === 'text' && !cur.text) doc.remove(cur);
  doc.commit(); dirty = true; selBar();
}
$('edit').addEventListener('input', () => { draft(editing.it,$('edit').value); placeEdit(); }); $('edit').addEventListener('blur', () => endEdit());
$('edit').addEventListener('keydown', e => {
  e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey || editing.it.t === 'frame'))) { e.preventDefault(); endEdit(); }
  if (e.key === 'Tab' && editing.it.t === 'card') { e.preventDefault(); const it = editing.it; endEdit(); sprout(doc.get(it.id), e.shiftKey ? [0, 1] : [1, 0]); }
});
const newCard = (x, y, o = {}) => ({ id: uid(), t: 'card', x, y, w: 210, h: 124, text: '', color: prefs.card, status: 0, at: Date.now(), ...o });
function sprout(from, [dx, dy], at) { // a neighbour already tied to this card
  const gap = 90, w = 210, h = 124; let x = at ? at.x - w / 2 : from.x + (dx > 0 ? from.w + gap : dx < 0 ? -w - gap : (from.w - w) / 2), y = at ? at.y - h / 2 : from.y + (dy > 0 ? from.h + gap : dy < 0 ? -h - gap : (from.h - h) / 2);
  if (!at) for (let n = 0; n < 40 && doc.items.some(i => isBox(i) && meets(i, { x: x - 10, y: y - 10, w: w + 20, h: h + 20 })); n++) dx ? y += h + 24 : x += w + 24;
  doc.begin(); const c = doc.add(newCard(x, y, { color: from.t === 'card' ? from.color : 'ink' })); doc.add({ id: uid(), t: 'arrow', a: { id: from.id }, b: { id: c.id }, color: 'grey', at: Date.now() }); doc.commit(); pick([c.id]);
  const p = S(c.x + c.w, c.y + c.h), q = S(c.x, c.y); if (p.x > W - 20 || p.y > H - 70 || q.x < 80 || q.y < 60) goTo({ x: c.x + c.w / 2 - W / 2 / cam.z + 70, y: c.y + c.h / 2 - H / 2 / cam.z + 70, w: W / cam.z - 140, h: H / cam.z - 140 }, 300, 70 * cam.z); edit(c, true);
}

/* ---- pointers ---- */
const ptr = new Map(); let pinch = null, taps = { t: 0, x: 0, y: 0 };
function resetPointers() {
  drop();
  for (const id of ptr.keys()) if (cv.hasPointerCapture(id)) cv.releasePointerCapture(id);
  ptr.clear();
  pinch = null;
  taps.t = 0;
  space = false;
}
cv.addEventListener('pointerdown', e => {
  if (!doc) return;
  lastMove = Date.now(); if (showing) return step(1); if (replay) { replay.t = 1e9; return; }
  if (editing) { endEdit(); } closePanel(); cv.focus({ preventScroll: true }); cv.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType }); fly = null;
  if (e.pointerType === 'pen') penSeen = true;
  if (ptr.size === 2) { drop(); const [a, b] = [...ptr.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; return; } if (ptr.size > 2) return;
  const p = Wd(e.clientX, e.clientY), touch = e.pointerType === 'touch', pan = viewOnly() || tool === 'hand' || space || e.button === 1 || (touch && penSeen && ['pen', 'marker', 'eraser'].includes(tool));
  if(tool==='lasso' && !pan){ act={kind:'lasso',points:[p]};return; } if (pan) { act = { kind: 'pan' }; cv.style.cursor = 'grabbing'; return; } if (e.button === 2) return;
  if (tool === 'pen' || tool === 'marker') { const s = prefs[tool]; act = { kind: 'draw', sim: e.pointerType !== 'pen', v: .5, ghost: { id: uid(), t: 'stroke', x: 0, y: 0, w: 0, h: 0, pts: [p.x, p.y, e.pointerType === 'pen' ? e.pressure : .5], size: s.size / Math.min(1.6, Math.max(.4, cam.z)), color: s.color, marker: tool === 'marker' || undefined, at: Date.now() } }; dirty = true; return; }
  if (tool === 'eraser') { act = { kind: 'erase', last: p }; doc.begin(); erase(p); return; }
  if (tool === 'card') { doc.begin(); const c = doc.add(newCard(p.x - 105, p.y - 62)); doc.commit(); setTool('select'); pick([c.id]); e.preventDefault(); setTimeout(() => { if (doc?.get(c.id) === c) edit(c, true); }); return; }
  if (tool === 'text') { doc.begin(); const c = doc.add({ id: uid(), t: 'text', x: p.x, y: p.y - 18, w: 10, h: 34, text: '', size: Math.round(26 / Math.min(1.4, Math.max(.3, cam.z))), color: prefs.line, at: Date.now() }); doc.tx = null; doc.begin(); setTool('select'); setTimeout(() => { if (doc?.get(c.id) === c) newText(c); }); return; }
  if (tool === 'shape' || tool === 'frame') { act = { kind: 'make', p, ghost: tool === 'shape' ? { id: uid(), t: 'shape', kind: prefs.shape, x: p.x, y: p.y, w: 1, h: 1, text: '', color: prefs.line, at: Date.now() } : { id: uid(), t: 'frame', x: p.x, y: p.y, w: 1, h: 1, title: 'Кадр ' + (doc.items.filter(i => i.t === 'frame').length + 1), at: Date.now() } }; return; }
  if (tool === 'arrow') { const o = topAt(p.x, p.y, undefined, isBox); act = { kind: 'tie', p, from: o, ghost: { id: uid(), t: 'arrow', a: o ? { id: o.id } : { ...p }, b: { ...p }, color: prefs.line, at: Date.now() } }; return; }
  /* select */
  const tol = (touch ? 16 : 10) / cam.z, b = box(), o1 = single();
  if (o1 && (o1.t === 'card' || o1.t === 'shape')) { const g = grow(o1).find(g => Math.hypot(g.x - p.x, g.y - p.y) < tol * 1.3); if (g) { act = { kind: 'tie', p, from: o1, sprout: g.d, ghost: { id: uid(), t: 'arrow', a: { id: o1.id }, b: { ...p }, color: 'grey', at: Date.now() } }; return; } }
  if (o1 && !o1.locked && o1.t === 'arrow') { const en = arrowEnds(doc, o1), k = en.findIndex(q => Math.hypot(q.x - p.x, q.y - p.y) < tol); if (k >= 0) { doc.begin(); doc.touch(o1); act = { kind: 'end', it: o1, side: k ? 'b' : 'a' }; return; } }
  if (b && !chosen().some(i=>i.locked)) { const near = Math.min(tol, Math.max(6 / cam.z, Math.min(b.w, b.h) / 4)), h = handles(b).find(h => Math.hypot(h.x - p.x, h.y - p.y) < near); if (h) { doc.begin(); const l = chosen().filter(i => i.t !== 'arrow'); l.forEach(i => doc.touch(i)); act = { kind: 'size', h, b, l: l.map(i => ({ it: i, o: clone(i) })) }; return; } }
  const it = topAt(p.x, p.y, touch ? 12 / cam.z : undefined);
  if (it && it.t === 'card') { const s = statusSpot(it); if (Math.hypot(s.x - p.x, s.y - p.y) < s.r + 6 / Math.min(1, cam.z)) { act = { kind: 'none' }; setStatus([it], it.status === 2 ? 0 : 2); return; } }
  if (!it) { if (touch) { act = { kind: 'pan', tap: true }; } else act = { kind: 'marquee', p, r: { ...p, w: 0, h: 0 }, keep: e.shiftKey ? [...sel] : [] }; if (!e.shiftKey) pick([]); return; }
  if (e.shiftKey) { const n = new Set(sel); n.has(it.id) ? n.delete(it.id) : n.add(it.id); pick(n); act = { kind: 'none' }; return; }
  if (!sel.has(it.id)) pick([it.id]); if(it.t==='card')teachOnce('card','Потяните за плюс у карточки, чтобы продолжить цепочку'); if(chosen().some(i=>i.locked)) return;
  const move = new Set(chosen()); for (const f of [...move]) if (f.t === 'frame') inside(f).forEach(i => {if(!i.locked) move.add(i);}); doc.begin(); move.forEach(i => doc.touch(i)); act = { kind: 'move', p, sx: e.clientX, sy: e.clientY, alt: e.altKey, l: [...move].map(i => ({ it: i, o: clone(i) })), moved: false };
});
function newText(c) { doc.tx = new Map([[c.id, { before: null, idx: doc.items.length - 1 }]]); editing = null; pick([c.id]); const tx = doc.tx; edit(c, true); doc.tx = tx; }
function erase(p) { const a = act.last, n = Math.ceil(Math.hypot(p.x - a.x, p.y - a.y) * cam.z / 6) + 1; for (let i = 1; i <= n; i++) { const x = a.x + (p.x - a.x) * i / n, y = a.y + (p.y - a.y) * i / n; for (const it of doc.items.filter(s => !s.locked && inFocus(s) && s.t === 'stroke' && hits(doc, s, x, y, 9 / cam.z))) doc.remove(it); } act.last = p; dirty = true; }
cv.addEventListener('pointermove', e => {
  if (!doc) return;
  lastMove = Date.now(); const o = ptr.get(e.pointerId); if (!o) { hover(e); return; } const px = o.x, py = o.y; o.x = e.clientX; o.y = e.clientY;
  if (pinch && ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2; cam.x -= (x - pinch.x) / cam.z; cam.y -= (y - pinch.y) / cam.z; zoomAt(d / pinch.d, x, y); pinch = { d, x, y }; return; }
  if (!act) return; const p = Wd(e.clientX, e.clientY); dirty = true;
  if(act.kind==='lasso') act.points.push(p);
  if (act.kind === 'pan') { act.moved=true; cam.x -= (e.clientX - px) / cam.z; cam.y -= (e.clientY - py) / cam.z; }
  if (act.kind === 'draw' && e.shiftKey) { const t = act.ghost.pts; act.ghost.pts = [t[0], t[1], .5, p.x, p.y, .5]; pathCache.delete(act.ghost); }
  else if (act.kind === 'draw') for (const c of (e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e])) { const q = Wd(c.clientX, c.clientY), t = act.ghost.pts, n = t.length, d = Math.hypot(q.x - t[n - 3], q.y - t[n - 2]) * cam.z; if (d < 1.6) continue; if (act.sim) act.v += (Math.max(.18, .72 - d / 60) - act.v) * .25; else act.v += (c.pressure - act.v) * .5; t.push(q.x, q.y, act.v); }
  if (act.kind === 'erase') erase(p);
  if (act.kind === 'marquee') { const a = act.p; act.r = { x: Math.min(a.x, p.x), y: Math.min(a.y, p.y), w: Math.abs(a.x - p.x), h: Math.abs(a.y - p.y) }; sel = new Set([...act.keep, ...doc.items.filter(i => { const b = bounds(doc, i); if (!inFocus(i)) return false; return i.t === 'frame' ? b.x >= act.r.x && b.y >= act.r.y && b.x + b.w <= act.r.x + act.r.w && b.y + b.h <= act.r.y + act.r.h : meets(b, act.r); }).map(i => i.id)]); }
  if (act.kind === 'make') { const g = act.ghost, a = act.p; let w = p.x - a.x, h = p.y - a.y; if (e.shiftKey) { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; } g.x = Math.min(a.x, a.x + w); g.y = Math.min(a.y, a.y + h); g.w = Math.abs(w); g.h = Math.abs(h); }
  if (act.kind === 'tie' || act.kind === 'end') { const t = act.kind === 'tie' ? act.ghost : act.it, side = act.side || 'b', other = t[side === 'a' ? 'b' : 'a'], q = topAt(p.x, p.y, undefined, i => isBox(i) && i.id !== other.id); t[side] = q ? { id: q.id } : { ...p }; }
  if (act.kind === 'move') {
    if (!act.moved && Math.hypot(e.clientX - act.sx, e.clientY - act.sy) < 4) return;
    if (!act.moved && act.alt) { const c = copyItems(act.l.map(l => l.o), 0, 0); doc.cancel(); doc.begin(); c.forEach(i => doc.add(i)); act.l = c.map(i => ({ it: i, o: clone(i) })); pick(c.map(i => i.id)); }
    act.guideX=act.guideY=null; act.moved = true; let dx = p.x - act.p.x, dy = p.y - act.p.y; const m = act.l.filter(l => l.o.t !== 'arrow');
    if (m.length && !e.ctrlKey && m.length < 40) { const b = union(doc, m.map(l => l.o)), ids = new Set(m.map(l => l.o.id)), t = 6 / cam.z; let bx = t, by = t, ax = 0, ay = 0; for (const i of doc.items) { if (ids.has(i.id) || !(isBox(i) || i.t === 'frame')) continue; if (Math.abs(i.x - b.x - dx) > 1200 || Math.abs(i.y - b.y - dy) > 900) continue; for (const [u, v] of [[i.x, b.x], [i.x + i.w, b.x + b.w], [i.x + i.w / 2, b.x + b.w / 2]]) { const k = u - v - dx; if (Math.abs(k) < Math.abs(bx)) { bx = k; ax = k; act.guideX=u; } } for (const [u, v] of [[i.y, b.y], [i.y + i.h, b.y + b.h], [i.y + i.h / 2, b.y + b.h / 2]]) { const k = u - v - dy; if (Math.abs(k) < Math.abs(by)) { by = k; ay = k; act.guideY=u; } } } dx += ax; dy += ay; }
    for (const { it, o } of act.l) if (it.t === 'arrow') { for (const s of ['a', 'b']) if (!o[s].id) it[s] = { x: o[s].x + dx, y: o[s].y + dy }; } else { it.x = o.x + dx; it.y = o.y + dy; }
  }
  if (act.kind === 'size') {
    const { b, h } = act, fx = h.n === 0 || h.n === 3 ? b.x + b.w : b.x, fy = h.n < 2 ? b.y + b.h : b.y; let kx = Math.max(.05, (h.x > fx ? p.x - fx : fx - p.x) / Math.max(b.w, 1)), ky = Math.max(.05, (h.y > fy ? p.y - fy : fy - p.y) / Math.max(b.h, 1));
    const lone = act.l.length === 1 && ['card', 'shape', 'frame'].includes(act.l[0].it.t) && !e.shiftKey; if (!lone) kx = ky = Math.max(kx, ky);
    for (const { it, o } of act.l) { it.w = o.w * kx; it.h = o.h * ky; if (it.t === 'card') { it.w = Math.max(120, it.w); it.h = Math.max(70, it.h); } if (it.t === 'text') { it.size = Math.max(8, o.size * kx); fitItem(it); } if (it.t === 'stroke') { it.pts = o.pts.map((v, i) => i % 3 === 0 ? v * kx : i % 3 === 1 ? v * ky : v); it.size = o.size * kx; pathCache.delete(it); } if (it.t === 'card' || it.t === 'shape') fitItem(it); it.x = h.x > fx ? fx + (o.x - fx) * kx : fx - (fx - o.x - o.w) * kx - it.w; it.y = h.y > fy ? fy + (o.y - fy) * ky : fy - (fy - o.y - o.h) * ky - it.h; }
  }
});
function hover(e) { if (tool !== 'select' || space) return; const p = Wd(e.clientX, e.clientY), b = box(), o = single(); let c = 'default'; if (b && !chosen().some(i=>i.locked)) { const h = handles(b).find(h => Math.hypot(h.x - p.x, h.y - p.y) < 10 / cam.z); if (h) c = h.n % 2 ? 'nesw-resize' : 'nwse-resize'; } if (c === 'default' && o && (o.t === 'card' || o.t === 'shape') && grow(o).some(g => Math.hypot(g.x - p.x, g.y - p.y) < 13 / cam.z)) c = 'crosshair'; if (c === 'default') { const it = topAt(p.x, p.y); if (it) { const s = it.t === 'card' && statusSpot(it); c = s && Math.hypot(s.x - p.x, s.y - p.y) < 14 ? 'pointer' : 'move'; } } cv.style.cursor = c; }
function drop() { if (!act) return; const k = act.kind; ver++; act = null; if (['erase', 'move', 'size', 'end'].includes(k)) doc.cancel(); dirty = true; }
function up(e) {
  if (!doc) return;
  const pt = ptr.get(e.pointerId); if (!pt) return; ptr.delete(e.pointerId); if (pinch) { if (ptr.size < 2) pinch = null; act = null; save(); return; } if (!act) return;
  if (e.type === 'pointercancel') { drop(); return; }
  const a = act, p = Wd(e.clientX, e.clientY); act = null; dirty = true; cursor();
  if (a.kind === 'draw') { const g = a.ghost, t = g.pts, r = g.size / 2; let x = 1e12, y = 1e12, X = -1e12, Y = -1e12; for (let i = 0; i < t.length; i += 3) { x = Math.min(x, t[i]); y = Math.min(y, t[i + 1]); X = Math.max(X, t[i]); Y = Math.max(Y, t[i + 1]); } x -= r; y -= r; g.x = f1(x); g.y = f1(y); g.w = f1(X - x + r); g.h = f1(Y - y + r); g.pts = t.map((v, i) => i % 3 === 0 ? Math.round((v - g.x) * 100) / 100 : i % 3 === 1 ? Math.round((v - g.y) * 100) / 100 : Math.round(v * 100) / 100); pathCache.delete(g); g.dur = Date.now() - g.at; if (!g.marker) delete g.marker; doc.begin(); doc.add(g); doc.commit(); }
  if (a.kind === 'erase' || a.kind === 'size') doc.commit();
  if(a.kind==='lasso') finishLasso(a.points); if (a.kind === 'marquee') pick([...sel]);
  if (a.kind === 'pan') save();
  if (a.kind === 'move') { doc.commit(); selBar(); }
  if (a.kind === 'end') { doc.commit(); selBar(); }
  if (a.kind === 'make') { const g = a.ghost, small = g.w * cam.z < 12 && g.h * cam.z < 12; if (small) { if (g.t === 'frame') { g.w = 960; g.h = 600; } else { g.w = 180; g.h = g.kind === 'rect' ? 110 : 150; } g.x = a.p.x - g.w / 2; g.y = a.p.y - g.h / 2; } doc.begin(); doc.add(g); doc.commit(); setTool('select'); pick([g.id]); }
  if (a.kind === 'tie') { const g = a.ghost, d = Math.hypot(p.x - a.p.x, p.y - a.p.y) * cam.z; if (d < 8) { if (a.sprout) sprout(a.from, a.sprout); } else if (!g.b.id && a.sprout) sprout(a.from, a.sprout, p); else { doc.begin(); doc.add(g); doc.commit(); setTool('select'); pick([g.id]); } }
  const now = Date.now(); if (!viewOnly() && ['move', 'marquee', 'pan', 'none'].includes(a.kind) && !a.moved && tool === 'select') { if (now - taps.t < 380 && Math.hypot(e.clientX - taps.x, e.clientY - taps.y) < 14) { taps.t = 0; dbl(p); } else taps = { t: now, x: e.clientX, y: e.clientY }; }
}
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('contextmenu', e => e.preventDefault());
function dbl(p) { const it = topAt(p.x, p.y); if (it) { if(it.link||it.url) return followLink(it); if(it.table || it.formula) return editMedia(it); if (it.t === 'stroke' || it.t === 'image' || it.t === 'arrow') return; pick([it.id]); edit(it); return; } doc.begin(); const c = doc.add(newCard(p.x - 105, p.y - 62)); doc.commit(); pick([c.id]); edit(c, true); }

/* ---- tools ---- */
const TOOLS = [['select', 0, 'Выбор', 'V'], ['hand', -1, 'Рука', 'H'], ['pen', 1, 'Перо', 'P'], ['card', 4, 'Карточка', 'C'], ['text', 5, 'Текст', 'T'], ['shape', 6, 'Фигура', 'S'], ['arrow', 7, 'Связь', 'A'], ['frame', 8, 'Кадр', 'F'], ['image', 9, 'Фото', 'I']];
$('tools').innerHTML = TOOLS.map(([t, i, n, k]) => `<button data-t="${t}" aria-label="${n}">${i < 0 ? '<svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18M12 3 9.5 5.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.500-2.500M3 12l2.500 2.500M21 12l-2.500-2.500M21 12l-2.500 2.500"/></svg>' : `<i class="t" data-i="${i}"></i>`}<span>${n}<kbd>${k}</kbd></span></button>`).join('');
document.querySelectorAll('.t').forEach(i => { i.style.setProperty('--c', i.dataset.i % 4); i.style.setProperty('--w', Math.floor(i.dataset.i / 4)); });
$('tools').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.t === 'image') return $('file').click(); setTool(b.dataset.t); });
function cursor() { cv.style.cursor = space || tool === 'hand' ? 'grab' : tool === 'select' ? 'default' : tool === 'text' ? 'text' : 'crosshair'; }
function setTool(t) {
  if (editing) endEdit(); if (view !== 'board') setView('board'); tool = t; if (t !== 'select') pick([]); const main = ['marker', 'eraser'].includes(t) ? 'pen' : t; document.querySelectorAll('#tools button').forEach(b => b.classList.toggle('on', b.dataset.t === main)); cursor(); options(); hint();
}
function options() {
  const o = $('opts'), I = INK[isDark() ? 'dark' : 'light']; const dots = (cur, f) => COLORS.map(c => `<button class="dot${cur === c ? ' on' : ''}" data-c="${c}" style="--d:${f[c]}" aria-label="Цвет"></button>`).join('');
  const drawing = ['pen', 'marker', 'eraser'].includes(tool); let h = '';
  if (drawing) { h = [['pen', 1, 'Перо'], ['marker', 2, 'Маркер (M)'], ['eraser', 3, 'Ластик (E)']].map(([t, i, n]) => `<button class="kind${tool === t ? ' on' : ''}" data-t="${t}" title="${n}"><i class="t" style="width:28px;height:28px;--c:${i % 4};--w:0"></i></button>`).join(''); if (tool !== 'eraser') h += (tool === 'pen' ? [2.5, 4, 8] : [14, 22, 36]).map((s, i) => `<button class="size${prefs[tool].size === s ? ' on' : ''}" data-s="${s}" style="--s:${[2, 5, 10][i]}px" aria-label="Толщина"></button>`).join('') + dots(prefs[tool].color, I); }
  if (tool === 'card') h = dots(prefs.card, FILL);
  if (tool === 'shape') h = [['rect', '<rect x="4" y="6" width="16" height="12" rx="2"/>'], ['ellipse', '<ellipse cx="12" cy="12" rx="9" ry="7"/>'], ['diamond', '<path d="m12 3 9 9-9 9-9-9z"/>']].map(([k, p]) => `<button class="kind${prefs.shape === k ? ' on' : ''}" data-k="${k}" aria-label="Форма"><svg viewBox="0 0 24 24">${p}</svg></button>`).join('') + dots(prefs.line, I);
  if (tool === 'text' || tool === 'arrow') h = dots(prefs.line, I);
  o.innerHTML = h; o.hidden = !h;
}
$('opts').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.t) return setTool(d.t); if (d.s) prefs[tool].size = +d.s; if (d.k) prefs.shape = d.k; if (d.c) { if (tool === 'card') prefs.card = d.c; else if (tool === 'pen' || tool === 'marker') prefs[tool].color = d.c; else prefs.line = d.c; } savePrefs(); options(); });
function hint() { $('startTip').textContent = matchMedia('(pointer:coarse)').matches ? 'Или просто рисуйте. Двумя пальцами доска двигается' : 'Или просто рисуйте. Колесо приближает доску, пробел с мышью её двигает'; $('start').hidden = !doc || doc.items.length > 0 || tool !== 'select' || view !== 'board'; }

/* ---- images, paste, drop ---- */
async function addImage(f, at) { const u = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); }), i = new Image(); i.src = u; try { await i.decode(); } catch { return toast('Этот файл не открылся как картинка'); } let src = u; const k = Math.min(1, 2200 / Math.max(i.naturalWidth, i.naturalHeight)); if (k < 1) { const c = document.createElement('canvas'); c.width = i.naturalWidth * k; c.height = i.naturalHeight * k; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); src = c.toDataURL('image/webp', .88); } const s = Math.min(1, 520 / Math.max(i.naturalWidth, i.naturalHeight)), w = i.naturalWidth * s, h = i.naturalHeight * s; doc.begin(); const it = doc.add({ id: uid(), t: 'image', src, x: at.x - w / 2, y: at.y - h / 2, w, h, at: Date.now() }); doc.commit(); setTool('select'); pick([it.id]); }
const mid = () => Wd(W / 2, H / 2);
$('file').onchange = async e => { let n = 0; for (const f of e.target.files) { const m = mid(); await addImage(f, { x: m.x + n * 40, y: m.y + n++ * 40 }); } e.target.value = ''; };
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', async e => { e.preventDefault(); if (viewOnly() || !doc || !e.dataTransfer.files.length) return; const p = Wd(e.clientX, e.clientY); for (const f of e.dataTransfer.files) if (f.type.startsWith('image/')) await addImage(f, p); });
let clip = null;
addEventListener('copy', e => { if (editing || !doc || !sel.size || document.activeElement.matches('input,textarea,[contenteditable]') || $('studio').open) return; e.preventDefault(); clip = clone(chosen()); e.clipboardData.setData('text/plain', clip.map(i => i.text || i.title || '').filter(Boolean).join('\n') || ' '); clip.tag = e.clipboardData.getData('text/plain'); });
addEventListener('cut', e => { if (editing || !doc || !sel.size || document.activeElement.matches('input,textarea,[contenteditable]') || $('studio').open) return; e.preventDefault(); clip = clone(chosen()); const t = clip.map(i => i.text || '').filter(Boolean).join('\n') || ' '; clip.tag = t; e.clipboardData.setData('text/plain', t); bin(sel); });
addEventListener('paste', async e => {
  if (editing || !doc || away || document.activeElement.matches('input,textarea,[contenteditable]') || $('studio').open) return; e.preventDefault(); const pic = [...e.clipboardData.files].find(f => f.type.startsWith('image/')); if (pic) return addImage(pic, mid());
  const t = e.clipboardData.getData('text/plain'); if (clip && t === clip.tag) { const u = union(new Doc({ items: clone([...clip]) }), clip.filter(i => i.t !== 'arrow' || !i.a.id && !i.b.id)) || { x: 0, y: 0, w: 0, h: 0 }, m = mid(), l = copyItems(clip, m.x - u.x - u.w / 2, m.y - u.y - u.h / 2); doc.begin(); l.forEach(i => doc.add(i)); doc.commit(); return pick(l.map(i => i.id)); }
  pasteText(t);
});
function pasteText(t) { // a list becomes cards: one line, one card
  const l = t.split('\n').map(s => s.trim()).filter(Boolean); if (!l.length) return; const m = mid(), n = Math.min(Math.ceil(Math.sqrt(l.length * 1.4)), 6);
  const mk = asOne => { doc.begin(); const out = asOne || l.length === 1 ? [newCard(m.x - 150, m.y - 62, { text: t.trim(), w: 300 })] : l.map((s, i) => newCard(m.x - n * 117 + (i % n) * 234, m.y - 70 + Math.floor(i / n) * 150, { text: s.replace(/^([-*•–]|\d+[.)])\s+/, '').replace(/^\[[ xх]?\]\s*/i, ''), status: /^([-*]\s*)?\[[xх]\]/i.test(s) ? 2 : 0 })); out.forEach(fitItem); const u = union(doc, out), near = { x: u.x - 20, y: u.y - 20, w: u.w + 40, h: u.h + 40 }; if (doc.items.some(i => i.t !== 'frame' && meets(bounds(doc, i), near))) { const all = union(doc, doc.items), dx = all.x - u.x, dy = all.y + all.h + 60 - u.y; out.forEach(c => { c.x += dx; c.y += dy; }); } out.forEach(c => doc.add(c)); setTimeout(() => goTo(union(doc, out), 500, narrow() ? 60 : 130)); doc.commit(); pick(out.map(c => c.id)); };
  mk(false); const pastedDoc=doc,pasteOp=doc.undoStack.at(-1); if (l.length > 1) toast(`Список разложен: ${l.length} ${plural(l.length, 'карточка', 'карточки', 'карточек')}`, 'Одной карточкой', () => { if(doc===pastedDoc && doc.undoStack.at(-1)===pasteOp){doc.undo();mk(true);}else toast('Список уже изменён. Отмените последние действия, чтобы вернуться к вставке'); }, 6000);
}

/* ---- keys: by place on the keyboard, so Russian layout works too ---- */
addEventListener('keydown', e => {
  lastMove = Date.now(); if ($('studio').open || e.target.isContentEditable) return; if (away) { lookDown(); return; } if (e.target.matches('input,textarea') || !doc) return; const c = e.code, m = e.ctrlKey || e.metaKey;
  if (showing) { if (c === 'Escape') endShow(); if (['ArrowRight', 'Space', 'PageDown', 'Enter'].includes(c)) step(1); if (['ArrowLeft', 'PageUp'].includes(c)) step(-1); e.preventDefault(); return; }
  if (replay) { replay.t = 1e9; return; }
  if (m && c === 'KeyZ') { e.preventDefault(); if (act) return; (e.shiftKey ? doc.redo() : doc.undo()); selBar(); return; } if (m && c === 'KeyY') { e.preventDefault(); doc.redo(); selBar(); return; }
  if (m && c === 'KeyF') { e.preventDefault(); return findOpen(); } if (m && c === 'KeyA') { e.preventDefault(); return pick(doc.items.map(i => i.id)); } if (m && c === 'KeyD') { e.preventDefault(); return sel.size && duplicate(); } if (m) return;
  if (c === 'Space' && !e.target.matches('button')) { e.preventDefault(); space = true; return cursor(); }
  if (c === 'Escape') { if (!$('panel').hidden) return closePanel(); drop(); pick([]); return setTool('select'); } if (view !== 'board') return;
  if (c === 'Delete' || c === 'Backspace') { e.preventDefault(); return bin(sel); } if (c === 'Enter' && single() && !e.target.matches('button')) { const o = single(); e.preventDefault(); if (o.t !== 'image' && o.t !== 'stroke' && o.t !== 'arrow') edit(o); return; }
  if (c === 'Tab' && single() && isBox(single()) && single().t !== 'image') { e.preventDefault(); return sprout(single(), e.shiftKey ? [0, 1] : [1, 0]); }
  if (c.startsWith('Arrow') && sel.size) { e.preventDefault(); const k = e.shiftKey ? 32 : 4, d = { ArrowLeft: [-k, 0], ArrowRight: [k, 0], ArrowUp: [0, -k], ArrowDown: [0, k] }[c]; return change(i => { if (i.t !== 'arrow') { i.x += d[0]; i.y += d[1]; } }); }
  if (c === 'Digit1' && e.shiftKey) return fit(); if (c === 'KeyM') return setTool('marker'); if (c === 'KeyE') return setTool('eraser'); if (c === 'KeyI') return $('file').click();
  const t = TOOLS.find(t => 'Key' + t[3] === c); if (t) setTool(t[0]);
});
addEventListener('keyup', e => { if (e.code === 'Space') { space = false; cursor(); } });

/* ---- looking up, showing, replaying ---- */
const LINES = ['Посмотрите вдаль. Доска подождёт', 'Спешить некуда, всё сохранено', 'Отдохните минуту и возвращайтесь', 'Здесь тихо. Можно просто посидеть'];
function lookUp(text) { if (editing) endEdit(); closePanel(); $('toast').hidden = true; away = true; document.body.classList.add('away'); $('look').hidden = false; $('lookText').textContent = typeof text === 'string' ? text : LINES[Math.floor(Math.random() * LINES.length)]; Place.parallax(cam); }
function lookDown() { away = false; lastMove = Date.now(); document.body.classList.remove('away'); $('look').hidden = true; dress(); if (doc) cv.focus({ preventScroll: true }); }
$('look').onclick = lookDown; $('bLook').onclick = lookUp;
const frames = () => doc.items.filter(i => i.t === 'frame').sort((a, b) => Math.abs(a.y - b.y) > Math.min(a.h, b.h) / 2 ? a.y - b.y : a.x - b.x);
function startShow() { const f = frames(); if (!f.length) { setTool('frame'); return toast('Обведите кадром то, что хотите показать. Кадры идут по порядку, слева направо'); } setView('board'); pick([]); setTool('select'); showing = { f, i: -1, cam: { ...cam } }; document.body.classList.add('showing'); $('show').hidden = false; step(1); }
function step(d) { const s = showing; if (s.i + d >= s.f.length) return endShow(); s.i = Math.max(0, s.i + d); goTo(s.f[s.i], 900, narrow() ? 10 : 46); $('sText').textContent = `${s.f[s.i].title}, ${s.i + 1} из ${s.f.length}`; }
function endShow() { const c = showing.cam; showing = null; $('show').hidden = true; document.body.classList.remove('showing'); fly = { a: { ...cam }, b: c, t0: performance.now(), ms: 600 }; }
$('bShow').onclick = startShow; $('sNext').onclick = () => step(1); $('sPrev').onclick = () => step(-1); $('sEnd').onclick = endShow;
function startReplay(end) {
  if (!doc.items.length) return toast('Пока нечего перематывать'); setView('board'); pick([]); setTool('select'); const l = [...doc.items].sort((a, b) => a.at - b.at); let t = 0; const steps = l.map(it => { const len = it.t === 'stroke' ? Math.max(90, Math.min(1400, (it.dur || 400) * .6)) : 320, s = { it, at: t, len }; t += len * (it.t === 'stroke' ? 1 : .6); return s; }), k = Math.min(1, 18000 / t); steps.forEach(s => { s.at *= k; s.len = Math.max(30, s.len * k); });
  document.body.classList.add('showing'); fit(500); fly.end = () => { replay = { steps, t: 0, total: t * k, end }; }; replay = { steps: [], t: -1e9, total: 0 };
}
$('bReplay').onclick = () => startReplay();

/* ---- columns and list: the same cards, another look ---- */
const ST = ['Идеи', 'В деле', 'Готово'];
function setView(v) { if (view === v) return; if (editing) endEdit(); view = v; pick([]); document.querySelectorAll('#views button').forEach(b => { b.classList.toggle('on', b.dataset.v === v); }); $('data').hidden = v === 'board'; $('opts').hidden = true; if (v !== 'board') dataView(); hint(); dirty = true; }
$('views').onclick = e => e.target.dataset.v && setView(e.target.dataset.v);
const esc = s => String(s).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[m]);
function dataView() {
  const cards = doc.items.filter(i => i.t === 'card'), mini = c => `<div class="mini s${Number(c.status)}" draggable="true" data-id="${c.id}" style="--f:${FILL[c.color]}"><span>${esc(c.text || 'Без текста')}${itemLabel(c)?'<small>'+esc(itemLabel(c))+'</small>':''}</span><button class="properties" title="Свойства карточки" aria-label="Свойства карточки">•••</button><button title="Дальше: ${ST[(c.status + 1) % 3]}" aria-label="Сменить состояние"></button></div>`;
  $('data').innerHTML = view === 'cols' ? `<div class="cols">${ST.map((n, s) => `<div class="col" data-s="${s}"><h3>${n}</h3>${cards.filter(c => c.status === s).map(mini).join('')}<button class="add" data-add="${s}">+ карточка</button></div>`).join('')}</div>` : `<div class="list">${cards.sort((a, b) => a.status - b.status || a.y - b.y).map(mini).join('')}<button class="add" data-add="0">+ карточка</button></div>`;
}
$('data').addEventListener('click', e => { const m = e.target.closest('.mini'), a = e.target.closest('.add'); if (a) { const u = union(doc, doc.items.filter(i => i.t === 'card')) || { x: 0, y: -150, w: 0, h: 0 }; const c = newCard(u.x, u.y + u.h + 26, { status: +a.dataset.add }); doc.begin(); doc.add(c); doc.commit(); inline(c.id, true); } else if(m && e.target.matches('.properties')){pick([m.dataset.id]);actions.details();} else if (m && e.target.matches('button')) { const c = doc.get(m.dataset.id); setStatus([c], (c.status + 1) % 3); } else if (m && !m.querySelector('[contenteditable]')) inline(m.dataset.id); });
function inline(id, isNew) { const el = document.querySelector(`.mini[data-id="${id}"]`); if (!el || doc.get(id)?.locked) return; const s = el.querySelector('span'), c = doc.get(id); el.draggable = false; s.textContent = c.text; s.contentEditable = 'plaintext-only'; s.style.userSelect = s.style.webkitUserSelect = 'text'; s.focus(); el.scrollIntoView({ block: 'nearest' }); const end = () => { s.onblur = null; const v = s.innerText.trim(), cur = doc.get(id); if (!cur) return; if (!v && isNew) { doc.begin(); doc.remove(cur); doc.commit(); } else if (v !== cur.text) change(i => i.text = v, [cur]); dataView(); }; s.oninput = () => draft(c,s.innerText); s.onblur = end; s.onkeydown = k => { k.stopPropagation(); if (k.key === 'Escape' || (k.key === 'Enter' && !k.shiftKey)) { k.preventDefault(); end(); } }; }
$('data').addEventListener('dragstart', e => { const m = e.target.closest('.mini'); if (m) e.dataTransfer.setData('text/x-card', m.dataset.id); });
$('data').addEventListener('dragover', e => { document.querySelectorAll('.col').forEach(c => c.classList.toggle('over', c === e.target.closest('.col'))); });
$('data').addEventListener('drop', e => { const c = e.target.closest('.col'), id = e.dataTransfer.getData('text/x-card'); if (c && doc.get(id)) setStatus([doc.get(id)], +c.dataset.s); document.querySelectorAll('.col.over').forEach(x => x.classList.remove('over')); });

/* ---- panels ---- */
let toastT = 0; function toast(t, btn, fn, ms = 4500) { const el = $('toast'); el.hidden = false; el.textContent = t; if (btn) { const b = document.createElement('button'); b.textContent = btn; b.onclick = () => { el.hidden = true; fn(); }; el.append(b); } clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, ms); }
function closePanel() {
  const p=$('panel');
  const restore=p.dataset.k==='more' && p.contains(document.activeElement);
  p.hidden=true;
  p.dataset.k='';
  $('bMore').setAttribute('aria-expanded','false');
  if(restore)$('bMore').focus({preventScroll:true});
}
const seg = (k, cur, o) => `<div class="pick" data-p="${k}">${o.map(([v, n]) => `<button data-v="${v}" class="${v === cur ? 'on' : ''}">${n}</button>`).join('')}</div>`;
function placePanel() {
  if ($('panel').dataset.k==='more') closePanel();
  $('toast').hidden = true; const p = $('panel'), n = lampsLit(), cards = doc.items.filter(i => i.t === 'card').length; p.hidden = false; p.dataset.k = 'place';
  p.innerHTML = `<h3>Место</h3><div class="places">${Object.entries(PLACES).map(([id, P]) => { const lock = P.need > prefs.finished; return `<button data-place="${id}" class="${doc.board.place === id ? 'on' : ''}${lock ? ' lock' : ''}" style="background-image:url(${sceneArt(id,Place.dark?'lit':'day')})"><span>${lock ? (P.need === 1 ? 'Откроется с первой законченной доской' : 'Откроется со второй законченной доской') : P.name}</span></button>`; }).join('')}</div>
  <h4>Лампы: ${n} из 7</h4><div class="row">${PLACES[doc.board.place].lamps.map((_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div><p style="margin-top:8px">${doc.board.done ? 'Доска закончена, горят все лампы.' : cards ? 'Отмечайте карточки готовыми, и в комнате станет светлее.' : 'Лампы зажигаются, когда вы отмечаете карточки готовыми.'}</p>
  <h4>Время</h4>${seg('mode', prefs.mode, [['auto', 'Как за окном'], ['day', 'День'], ['dusk', 'Вечер']])}<h4>Лист</h4>${seg('sheet', prefs.sheet, [['auto', 'По времени'], ['light', 'Светлый'], ['dark', 'Тёмный']])}<h4>Разметка</h4>${seg('grid', prefs.grid, [['dots', 'Точки'], ['cells', 'Клетка'], ['lines', 'Линейка'], ['none', 'Чистый']])}
  <h4>Насколько видно место</h4><input type="range" min="0" max="45" value="${100 - prefs.veil}" id="veilR" aria-label="Насколько видно место"><h4>Если отвлечься на три минуты</h4>${seg('idle', prefs.idle, [['0', 'Доска остаётся'], ['1', 'Показать место']])}<h4>Звук</h4>${seg('snd', Place.sound ? '1' : '0', [['0', 'Тишина'], ['1', 'Звуки места']])}
  <button class="go soft" data-action="decor">Обустроить место</button>${doc.board.done ? '<button class="go soft" data-go="reopen">Вернуть доску в работу</button>' : '<button class="go" data-go="finish">Доска закончена</button>'}`;
  $('veilR').oninput = e => { prefs.veil = 100 - e.target.value; $('veil').style.opacity = prefs.veil / 100; savePrefs(); };
}
let ex = { what: 'all', fmt: 'pdf' };
function exportPanel(what) {
  if ($('panel').dataset.k==='more') closePanel();
  const f = frames(); ex.what = what || (f.length ? 'frames' : 'all'); if (ex.what === 'frames' && !f.length) ex.what = 'all'; const p = $('panel'); p.hidden = false; p.dataset.k = 'export';
  p.innerHTML = `<h3>Скачать</h3>${seg('what', ex.what, [['all', 'Всю доску'], ...(sel.size ? [['sel', 'Выделенное']] : []), ...(f.length ? [['frames', `Кадры: ${f.length}`]] : [])])}<h4>Формат</h4>${seg('fmt', ex.fmt, [['pdf', 'PDF'], ['png', 'PNG'], ['svg', 'SVG']])}<p style="margin-top:9px" id="exNote"></p><button class="go" data-go="export">Скачать</button><h4>Копия доски</h4><p>Один файл, из которого доску можно открыть на другом устройстве.</p><button class="go soft" data-go="copy">Сохранить копию</button>`; exNote();
}
function exNote() { $('exNote').textContent = ex.fmt === 'svg' ? 'Вектор: можно увеличивать и править в редакторе.' : ex.fmt === 'png' ? 'Картинка в высоком качестве на белом фоне.' : ex.what === 'frames' ? 'Каждый кадр – отдельная страница.' : 'Одна страница по размеру содержимого.'; }
$('panel').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset, g = b.parentElement.dataset.p;
  if (d.place) { if (PLACES[d.place].need > prefs.finished) return toast('Это место откроется, когда вы закончите доску'); doc.board.place = prefs.last = d.place; savePrefs(); save(); dress(); return placePanel(); }
  if (g === 'snd') { Place.play(d.v === '1'); return placePanel(); } if (g === 'what' || g === 'fmt') { ex[g] = d.v; b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); return exNote(); } if (g) { prefs[g] = d.v; savePrefs(); dress(); selBar(); return placePanel(); }
  if (d.go === 'copy') saveCopy(); if (d.go === 'reopen') { doc.board.done = 0; save(); dress(); placePanel(); }
  if (d.go === 'finish') finish(); if (d.go === 'export') { b.textContent = 'Готовлю файл…'; b.disabled = true; try { await runExport(); } catch (err) { console.error(err); toast('Файл не получился. Попробуйте скачать доску по частям'); } b.textContent = 'Скачать'; b.disabled = false; }
});
$('bMore').onclick = () => {
  $('toast').hidden=true;
  const panel=$('panel');
  if (panel.dataset.k==='more') return closePanel();
  panel.dataset.k='more';
  panel.innerHTML=studioMenu();
  panel.hidden=false;
  panel.scrollTop=0;
  $('bMore').setAttribute('aria-expanded','true');
  panel.querySelector('[data-m="bFind"]').focus({preventScroll:true});
};
$('panel').addEventListener('click',e=>{
  if(e.target.closest('[data-dismiss]')){closePanel();return;}
  const b=e.target.closest('[data-m]');
  if(b){closePanel();$(b.dataset.m).click();}
});
/* ---- search ---- */
let found = [], fi = -1;
const findOpen = () => { closePanel(); setView('board'); setTool('select'); $('find').hidden = false; $('findQ').select(); $('findQ').focus(); findRun(0); };
const findClose = () => { $('find').hidden = true; cv.focus({ preventScroll: true }); };
function findRun(d) { const q = $('findQ').value.trim().toLowerCase(); if (!d) { found = q ? doc.items.filter(i => (i.text || i.title || '').toLowerCase().includes(q)).map(i => i.id) : []; fi = -1; d = 1; } found = found.filter(i => doc.get(i)); if (!found.length) { $('findN').textContent = q ? 'Нет' : ''; return; } fi = (fi + d + found.length) % found.length; $('findN').textContent = `${fi + 1} из ${found.length}`; const it = doc.get(found[fi]); pick([it.id]); const m = 260; goTo({ x: it.x - m, y: it.y - m, w: it.w + 2 * m, h: it.h + 2 * m }, 350, 20); }
$('findQ').oninput = () => findRun(0); $('findQ').onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') findClose(); if (e.key === 'Enter') { e.preventDefault(); findRun(e.shiftKey ? -1 : 1); } }; $('findNext').onclick = () => findRun(1); $('findX').onclick = findClose; $('bFind').onclick = findOpen;
$('bPlace').onclick = () => $('panel').dataset.k === 'place' ? closePanel() : placePanel(); $('bExport').onclick = () => $('panel').dataset.k === 'export' ? closePanel() : exportPanel();
function finish() { // the evening comes, lamps go on one by one
  if (!doc.items.length) return toast('Доска ещё пустая'); closePanel(); const first = !doc.board.counted, had = lampsLit(); if (first) { doc.board.counted = 1; prefs.finished++; savePrefs(); } doc.board.done = Date.now(); save();
  drawRoom(); startReplay(() => { const open = first && Object.values(PLACES).find(p => p.need === prefs.finished); lookUp(open ? `Доска закончена. Открылось новое место: ${open.name}` : 'Доска закончена. Горят все лампы'); Place.set(doc.board.place, true, had); [...$('lamps').children].forEach((x, i) => { x.classList.toggle('on', i < had); setTimeout(() => x.classList.add('on'), 700 + i * 520); }); });
}
const fname = () => (doc.board.title || 'Доска').replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Доска';
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }
async function runExport() {
  const picked = new Set(chosen()); for (const f of [...picked]) if (f.t === 'frame') inside(f).forEach(i => picked.add(i)); const items = ex.what === 'sel' ? doc.items.filter(i => picked.has(i)) : doc.items; if (!items.length) return toast('Доска пустая, скачивать пока нечего');
  const grown = r => ({ x: r.x - 40, y: r.y - 40, w: r.w + 80, h: r.h + 80 }), fr = frames(), rects = ex.what === 'frames' ? fr : [grown(union(doc, items))], name = i => fname() + (rects.length > 1 ? ` – ${fr[i].title}` : '');
  if (ex.fmt === 'pdf') download(await toPDF(doc, rects, items), fname() + '.pdf');
  else for (let i = 0; i < rects.length; i++) { if (ex.fmt === 'svg') download(new Blob([toSVG(doc, rects[i], items)], { type: 'image/svg+xml' }), name(i) + '.svg'); else { const c = await toCanvas(doc, rects[i], 3, items); download(await new Promise(ok => c.toBlob(ok, 'image/png')), name(i) + '.png'); } await new Promise(r => setTimeout(r, 250)); }
  if(!window.ProstorNative)toast('Готово, файл в загрузках');
}
function saveCopy() { download(new Blob([JSON.stringify({ app: 'prostor', v: 1, board: { ...doc.board, items: doc.items, cam } })], { type: 'application/json' }), fname() + '.prostor'); }
$('copyFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const o = JSON.parse(await f.text()), b = o.board, T = ['stroke', 'card', 'text', 'shape', 'arrow', 'image', 'frame']; if (o.app !== 'prostor' || !Array.isArray(b.items) || !b.items.every(i => T.includes(i.t) && typeof i.id === 'string' && (i.t !== 'image' || /^data:image\//.test(i.src)))) throw 0; validateBoard(b); const n = { id: uid(), title: String(b.title || 'Доска').slice(0, 80), place: PLACES[b.place] ? b.place : 'garden', items: b.items, cam: b.cam, created: Date.now(), updated: Date.now() }; await db('boards', 'readwrite', s => s.put(n)); open(n); } catch { toast('Это не похоже на копию доски'); } };

/* ---- templates ---- */
$('start').addEventListener('click', e => { const b = e.target.closest('button'), owner = doc; if (!owner || !b || $('start').classList.contains('go')) return; b.classList.add('me'); $('start').classList.add('go'); setTimeout(() => { $('start').classList.remove('go'); b.classList.remove('me'); if (doc === owner && !doc.items.length && !viewOnly()) template(b.dataset.s); }, 380); });
function template(k) {
  const l = [], C = (x, y, text, o) => { const c = newCard(x, y, { text, ...o }); l.push(c); return c; }, F = (x, y, w, h, title) => l.push({ id: uid(), t: 'frame', x, y, w, h, title, at: Date.now() }), T = (x, y, text, size = 34) => { const t = { id: uid(), t: 'text', x, y, text, size, color: 'ink', at: Date.now() }; fitItem(t); l.push(t); }, A = (a, b) => l.push({ id: uid(), t: 'arrow', a: { id: a.id }, b: { id: b.id }, color: 'grey', at: Date.now() });
  if (k === 'plan') { T(0, -90, 'Что должно получиться?'); const a = C(0, 0, 'Первый шаг', { color: 'ochre' }), b = C(300, 0, 'Что после него'), c = C(600, -80, 'Можно делать сразу', { color: 'green' }), d = C(600, 90, 'Ждёт кого-то ещё', { color: 'blue' }), z = C(900, 0, 'Готово, когда…', { color: 'red' }); A(a, b); A(b, c); A(b, d); A(c, z); A(d, z); }
  if (k === 'think') { const m = { id: uid(), t: 'shape', kind: 'ellipse', x: -140, y: -90, w: 280, h: 180, text: 'Главная идея', color: 'ochre', at: Date.now() }; l.push(m); ['Зачем это нужно', 'Для кого', 'А если наоборот?', 'Самое простое', 'Самое смелое', 'Что мешает'].forEach((s, i) => { const a = i / 6 * Math.PI * 2 - Math.PI / 2; A(m, C(Math.cos(a) * (narrow() ? 215 : 430) - 105, Math.sin(a) * (narrow() ? 390 : 290) - 62, s, { color: COLORS[i + 1] })); }); }
  if (k === 'explain') ['Тема', 'Пример', 'Попробуйте сами'].forEach((s, i) => { F(i * 1040, 0, 960, 600, s); T(i * 1040 + 40, 34, s, 40); });
  if (k === 'gather') ['Ссылки', 'Картинки', 'Мысли'].forEach((s, i) => { F(i * 560, 0, 520, 640, s); C(i * 560 + 26, 28, ['Вставьте ссылку', 'Перетащите сюда файл', 'Запишите, пока не забыли'][i], { color: ['blue', 'green', 'ochre'][i] }); });
  teachOnce('start',narrow()?'Дважды коснитесь текста, чтобы изменить его':'Дважды нажмите на текст, чтобы изменить его'); adaptTemplate(k,l); doc.begin(); l.forEach((i, n) => { i.at += n; doc.add(i); }); doc.commit(); initialView(l); replay = { steps: l.filter(i => i.t !== 'arrow').concat(l.filter(i => i.t === 'arrow')).map((it, n) => ({ it, at: n * 70, len: 260 })), t: 0, total: l.length * 70 - 240 };
}

/* ---- boards ---- */
$('title').oninput = () => { doc.board.title = $('title').value; save(); }; $('title').onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') e.target.blur(); };
function open(b) {
  enterBoard(b); doc = new Doc(b); ver++; doc.onchange = () => { ver++; delete doc.thumb; doc.board._checkpoint = true; save(); hint(); $('bUndo').disabled = !doc.undoStack.length; $('bRedo').disabled = !doc.redoStack.length; const n = lampsLit(); $('lampCount').textContent = n || ''; Place.light(n); if (view !== 'board' && !document.querySelector('#data [contenteditable]')) dataView(); dirty = true; };
  $('bUndo').disabled = $('bRedo').disabled = true; sel.clear(); view = 'cols'; setView('board'); $('home').hidden = true; document.body.classList.remove('home'); $('title').value = b.title; document.title = (b.title || 'Доска') + ' – Простор'; cam = b.cam || { x: -W / 2, y: -H / 2, z: 1 }; setTool('select'); dress(); lastMove = Date.now(); if (b.w !== W && b.items.length) initialView(b.items); cv.focus({ preventScroll: true });
}
async function home() {
  $('toast').hidden = true;
  if (editing) endEdit(); closePanel(); $('find').hidden = true; await settleShare(); await flush(); if(unsaved) return; leaveBoard(); doc = null; $('data').hidden = true; $('sel').hidden = true; document.body.classList.add('home'); $('home').hidden = false; document.title = 'Простор'; dress(); dirty = true;
  if(!temporary) await recoverDrafts();
  $('library').hidden=false;
  const l = (await boards()).filter(b => !b.trash && !b.template).sort((a, b) => Number(!!b.star)-Number(!!a.star)||b.updated-a.updated), h = new Date().getHours(); $('hello').textContent = (h < 5 ? 'Тихая ночь' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер') + '. ' + (l.length ? 'Продолжим или начнём новое?' : 'Места много, начните с чего угодно.');
  const el = $('sheets'); el.innerHTML = '<button class="paper" data-new><span class="new">Новая доска</span><b>&nbsp;</b><small data-file>Открыть копию из файла</small></button>';
  for (const b of l) { const d = document.createElement('div'); d.className = 'paper'; d.tabIndex = 0; d.setAttribute('role', 'button'); const n = b.items.filter(i => i.t === 'card' && i.status === 2).length, m = b.items.filter(i => i.t === 'card').length; d.innerHTML = `<canvas width="460" height="308"></canvas><b>${b.star?'★ ':''}${esc(b.title || 'Без названия')}</b><small>${b.done ? 'Закончена' : m ? `Готово ${n} из ${m}` : when(b.updated)}</small><button class="x" aria-label="Удалить доску"><svg viewBox="0 0 24 24" width="18"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg></button>`; d.onclick = () => open(b); d.onkeydown = e => e.key === 'Enter' && e.target === d && open(b); d.querySelector('.x').onclick = async e => { e.stopPropagation(); await trashBoard(b,true); home(); toast('Доска в корзине', 'Вернуть', async () => { await trashBoard(b,false); if (!doc) home(); }, 9000); }; el.append(d); thumb(d.querySelector('canvas'), b).catch(()=>{d.querySelector('small').textContent='Миниатюра недоступна';}); }
}
const when = t => { const d = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return d <= 0 ? 'Сегодня' : d === 1 ? 'Вчера' : new Date(t).toLocaleDateString('ru', { day: 'numeric', month: 'long' }); };
async function thumb(c, b) { const d = new Doc(b), u = union(d, d.items); if (!u) return; await picturesReady(b.items); const g = c.getContext('2d'), z = Math.min(420 / Math.max(u.w, 1), 268 / Math.max(u.h, 1), 1.2); g.translate(230, 154); g.scale(z, z); g.translate(-u.x - u.w / 2, -u.y - u.h / 2); drawAll(g, d, d.items, u, { dark: false, z }); }
$('sheets').addEventListener('click', e => { if (e.target.closest('[data-file]')) return $('copyFile').click(); if (e.target.closest('[data-new]')) open({ id: uid(), title: '', place: prefs.last || 'garden', items: [], created: Date.now(), updated: Date.now() }); });
$('bHome').onclick = home; $('bUndo').onclick = () => { doc.undo(); selBar(); }; $('bRedo').onclick = () => { doc.redo(); selBar(); }; $('bFit').onclick = () => fit();
setInterval(() => { if (prefs.mode === 'auto' && Place.isDark('auto') !== Place.dark && !away) dress(); }, 60000);

async function startApp(){
  resize();
  dress();
  requestAnimationFrame(tick);
  // Fonts can be unavailable on file:// or slow removable drives.
  document.fonts?.load('500 17px Onest','Жw').then(()=>{
    wrapCache.clear(); ver++; dirty=true;
  }).catch(()=>{});
  try {
    storage=await connectStorage();
    const saved=await db('kv','readonly',s=>s.get('prefs'));
    if(saved){
      Object.assign(prefs,saved);
      if(!Object.hasOwn(PLACES,prefs.last))delete prefs.last;
      if(!prefs.decor || typeof prefs.decor!=='object')delete prefs.decor;
      else for(const key of Object.keys(prefs.decor))if(!Array.isArray(prefs.decor[key]))delete prefs.decor[key];
    }
  } catch {
    temporary=true;
    $('storageNote').hidden=false;
  }
  await home();
  if(!temporary)navigator.storage?.persist?.().catch(()=>{});
  window.READY=true;
  initLaunch();
}
addEventListener('DOMContentLoaded',()=>startApp().catch(error=>{
  $('home').hidden=false;
  $('hello').textContent='Не удалось запустить Простор. '+error.message;
  $('retryStart').hidden=false;
}));
