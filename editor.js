import { computeBuckets, peakRange, stats, quietest, cutChannels, encodeWav, encodeMp3 } from './audio.js';
import { getRecording } from './db.js';
import { icon, iconLabel, hydrateIcons, segmented } from './ui.js';

hydrateIcons();

const $ = (id) => document.getElementById(id);
const ctx = new AudioContext();
const canvas = $('wave'), g = canvas.getContext('2d');
const mini = $('mini'), mg = mini.getContext('2d');
const RULER = 20, GRAB = 6;

// --- Settings remembered between sessions ---
for (const id of ['loop', 'speed', 'snap', 'volMode', 'vol', 'fadeIn', 'fadeOut', 'format', 'kbps', 'channels', 'rate']) {
  const el = $(id), prop = el.type === 'checkbox' ? 'checked' : 'value';
  try {
    const saved = localStorage['editor.' + id];
    if (saved != null) el[prop] = prop === 'checked' ? saved === 'true' : saved;
  } catch {}
  el.addEventListener('change', () => { try { localStorage['editor.' + id] = el[prop]; } catch {} });
}
// Hand focus back after picking an option, so keyboard shortcuts keep working.
for (const el of document.querySelectorAll('select, input[type=checkbox], input[type=range]')) el.addEventListener('change', () => el.blur());
for (const id of ['volMode', 'format', 'channels']) segmented($(id));

// --- State ---
let buf, dur, bk, version = 0;           // audio, its length, its peak buckets; version bumps on every edit
let a = 0, b = 0, pos = 0, regions = []; // selection, playhead, saved regions (seconds)
let v0 = 0, viewLen = Infinity;          // visible window
let miniCols = null, hoverX = null, drag = null;
let undoStack = [], redoStack = [];
const bucketCache = new WeakMap();

const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
const clamp = (t) => Math.max(0, Math.min(dur, t));
const W = () => canvas.clientWidth;
const X = (t) => ((t - v0) / viewLen) * W();
const T = (x) => clamp(v0 + (x / W()) * viewLen);

function setView(start, len) {
  viewLen = Math.min(dur, Math.max(0.005, len));
  v0 = Math.max(0, Math.min(dur - viewLen, start));
}

function setBuffer(next) {
  buf = next;
  dur = buf.duration;
  version++;
  if (!bucketCache.has(buf)) {
    bucketCache.set(buf, computeBuckets(Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c))));
  }
  bk = bucketCache.get(buf);
  miniCols = null;
  setView(v0, viewLen);
}

// --- Load ---
const rec = await getRecording(+new URLSearchParams(location.search).get('id'));
if (!rec) {
  $('title').textContent = 'Recording not found. It may have been deleted.';
  throw new Error('Recording not found');
}
const baseName = (rec.title || 'recording').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 100) || 'recording';
document.title = $('title').textContent = rec.title || 'Recording';
$('meta').textContent = new Date(rec.created).toLocaleString();
setBuffer(await ctx.decodeAudioData(await rec.blob.arrayBuffer()));
b = dur;

// --- Colors follow the light/dark theme ---
const C = {};
function readColors() {
  const s = getComputedStyle(document.documentElement);
  for (const k of ['wave-bg', 'wave', 'wave-dim', 'sel', 'edge', 'head', 'muted', 'region', 'region-edge']) C[k] = s.getPropertyValue('--' + k).trim();
}
readColors();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { readColors(); draw(); });

// --- Volume: auto (peak or loudness) × manual, with a limiter when that would clip ---
const output = ctx.createGain(), limiter = ctx.createDynamicsCompressor();
output.connect(limiter).connect(ctx.destination);

function setLimiter(node, on) {
  node.threshold.value = on ? -1 : 0;
  node.ratio.value = on ? 20 : 1;
  node.knee.value = 0;
  node.attack.value = 0.001;
  node.release.value = 0.1;
}

let gainKey, gainVal;
function gainFor(s, e) {
  const key = [version, s, e, $('volMode').value, $('vol').value].join();
  if (key !== gainKey) {
    const { peak, rms } = stats(bk, s * buf.sampleRate, e * buf.sampleRate);
    const mode = $('volMode').value;
    let k = 1;
    if (mode === 'peak' && peak) k = 0.99 / peak;
    if (mode === 'loud' && rms) k = Math.min(31.6, 0.158 / rms); // -16 dBFS RMS, at most +30 dB
    k *= 10 ** ($('vol').value / 20);
    gainKey = key;
    gainVal = { k, limit: peak * k > 1 };
  }
  return gainVal;
}

// Fade in/out between s and e, for a source that starts playing buffer position `from` at time t0.
function scheduleFades(param, t0, from, s, e, rate) {
  const len = e - s;
  const fi = Math.min(($('fadeIn').value || 0) / 1000, len / 2), fo = Math.min(($('fadeOut').value || 0) / 1000, len / 2);
  const at = (p) => t0 + (p - from) / rate;
  const level = (p) => Math.max(0, Math.min(1, fi ? (p - s) / fi : 1, fo ? (e - p) / fo : 1));
  param.setValueAtTime(level(from), t0);
  if (from < s + fi) param.linearRampToValueAtTime(1, at(s + fi));
  if (fo && from < e - fo) param.setValueAtTime(1, at(e - fo));
  if (fo) param.linearRampToValueAtTime(0, at(e));
}

// --- Playback: inside the selection plays to its end (or loops); outside plays to the end of the file ---
let source = null, startedAt = 0, startOffset = 0, playEnd = 0, rate = 1, raf = 0;
const currentPos = () => Math.min(playEnd, startOffset + (ctx.currentTime - startedAt) * rate);

function stopSource() { const s = source; source = null; s?.stop(); }

function play() {
  stopSource();
  ctx.resume();
  if (pos >= dur - 0.01 || Math.abs(pos - b) < 0.01) pos = a;
  const inSel = pos >= a && pos < b;
  playEnd = inSel ? b : dur;
  rate = +$('speed').value;

  const s = (source = ctx.createBufferSource());
  const fade = ctx.createGain();
  s.buffer = buf;
  s.playbackRate.value = rate;
  s.connect(fade).connect(output);
  startedAt = ctx.currentTime;
  startOffset = pos;
  if (inSel) scheduleFades(fade.gain, startedAt, pos, a, b, rate);
  s.start(startedAt, pos, playEnd - pos);
  s.onended = () => {
    if (source !== s) return;
    source = null;
    pos = inSel ? a : dur;
    if (inSel && $('loop').checked) return play();
    ui();
  };
  ui();
  cancelAnimationFrame(raf);
  tick();
}

function pause() { if (source) { pos = currentPos(); stopSource(); ui(); } }
const toggle = () => (source ? pause() : play());
const refresh = () => (source ? play() : draw());

function tick() {
  if (!source) return;
  pos = currentPos();
  if (pos < v0 || pos > v0 + viewLen) setView(pos - viewLen * 0.05, viewLen); // follow the playhead
  draw();
  raf = requestAnimationFrame(tick);
}

function ui() {
  $('play').innerHTML = source ? iconLabel('pause', 'Pause') : iconLabel('play', 'Play');
  draw();
}

// --- Drawing ---
function draw() {
  const w = W(), h = canvas.clientHeight, sr = buf.sampleRate;
  const { k, limit } = gainFor(a, b);
  output.gain.value = k;
  setLimiter(limiter, limit);

  g.fillStyle = C['wave-bg'];
  g.fillRect(0, 0, w, h);

  // Ruler with ticks at least ~70px apart.
  const step = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800]
    .find((s) => (s / viewLen) * w >= 70) ?? 3600;
  const dec = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  g.fillStyle = C.muted;
  g.font = '11px system-ui';
  for (let i = Math.ceil(v0 / step); i * step <= v0 + viewLen; i++) {
    const t = i * step, x = X(t);
    g.fillRect(x, RULER - 6, 1, 6);
    g.fillText(`${Math.floor(t / 60)}:${(t % 60).toFixed(dec).padStart(dec ? 3 + dec : 2, '0')}`, x + 3, 12);
  }

  const top = RULER, mid = top + (h - top) / 2, amp = ((h - top) / 2) * k;
  g.fillStyle = C.region;
  for (const r of regions) g.fillRect(X(r.a), top, X(r.b) - X(r.a), h - top);
  g.fillStyle = C.sel;
  g.fillRect(X(a), top, X(b) - X(a), h - top);

  // Waveform, scaled by the current volume so you see what you'll hear.
  const spp = (viewLen / w) * sr;
  for (let x = 0; x < w; x++) {
    const s0 = v0 * sr + x * spp, [lo, hi] = peakRange(bk, s0, s0 + spp), t = (s0 + spp / 2) / sr;
    const y0 = Math.max(top, mid - hi * amp), y1 = Math.min(h, mid - lo * amp);
    g.fillStyle = t >= a && t <= b ? C.wave : C['wave-dim'];
    g.fillRect(x, y0, 1, Math.max(1, y1 - y0));
  }

  g.fillStyle = C['region-edge'];
  regions.forEach((r, i) => { g.fillRect(X(r.a), top, 1, h - top); g.fillRect(X(r.b), top, 1, h - top); g.fillText(String(i + 1), X(r.a) + 4, h - 6); });

  g.fillStyle = C.edge;
  for (const t of [a, b]) { g.fillRect(X(t) - 1, top, 2, h - top); g.fillRect(X(t) - 5, top, 10, 8); }

  const p = X(pos);
  g.fillStyle = C.head;
  g.fillRect(p - 0.5, 0, 1.5, h);
  g.beginPath(); g.moveTo(p - 5, 0); g.lineTo(p + 5, 0); g.lineTo(p, 7); g.fill();

  if (hoverX != null) {
    const label = fmt(T(hoverX)), tw = g.measureText(label).width + 8, lx = Math.min(hoverX + 6, w - tw);
    g.fillStyle = C.muted; g.fillRect(hoverX, top, 1, h - top);
    g.fillStyle = C['wave-bg']; g.fillRect(lx, top + 2, tw, 16);
    g.fillStyle = C.head; g.fillText(label, lx + 4, top + 14);
  }

  const db = 20 * Math.log10(k);
  $('gainLabel').textContent = `${db >= 0 ? '+' : ''}${db.toFixed(1)} dB`;
  $('limitTag').hidden = !limit;
  $('volLabel').textContent = `${+$('vol').value > 0 ? '+' : ''}${$('vol').value} dB`;
  $('pos').textContent = `${fmt(pos)} / ${fmt(dur)}`;
  $('len').textContent = fmt(b - a);
  if (document.activeElement !== $('start')) $('start').value = a.toFixed(2);
  if (document.activeElement !== $('end')) $('end').value = b.toFixed(2);
  $('undo').disabled = !undoStack.length;
  $('redo').disabled = !redoStack.length;
  $('cut').disabled = b - a < 0.01 || b - a > dur - 0.01;
  $('kbpsField').hidden = $('format').value !== 'mp3';
  drawMini();
}

function drawMini() {
  const w = mini.clientWidth, h = mini.clientHeight, mx = (t) => (t / dur) * w;
  if (!miniCols || miniCols.length !== w) {
    const spp = bk.len / w;
    miniCols = Array.from({ length: w }, (_, x) => peakRange(bk, x * spp, (x + 1) * spp));
  }
  mg.fillStyle = C['wave-bg'];
  mg.fillRect(0, 0, w, h);
  mg.fillStyle = C.sel;
  mg.fillRect(mx(a), 0, mx(b) - mx(a), h);
  mg.fillStyle = C['wave-dim'];
  miniCols.forEach(([lo, hi], x) => mg.fillRect(x, h / 2 - (hi * h) / 2, 1, Math.max(1, ((hi - lo) * h) / 2)));
  if (viewLen < dur) {
    mg.strokeStyle = C.edge;
    mg.lineWidth = 1.5;
    mg.strokeRect(mx(v0) + 0.75, 0.75, Math.max(3, mx(v0 + viewLen) - mx(v0) - 1.5), h - 1.5);
  }
  mg.fillStyle = C.head;
  mg.fillRect(mx(pos), 0, 1, h);
}

function fit(c, cx) {
  c.width = c.clientWidth * devicePixelRatio;
  c.height = c.clientHeight * devicePixelRatio;
  cx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
}
new ResizeObserver(() => { fit(canvas, g); fit(mini, mg); draw(); }).observe(canvas);

// --- Undo / redo: snapshots of buffer, selection and regions ---
const snapshot = () => ({ buf, a, b, regions: regions.map((r) => ({ ...r })) });
const same = (x, y) => x.buf === y.buf && x.a === y.a && x.b === y.b && JSON.stringify(x.regions) === JSON.stringify(y.regions);
let last = snapshot();

// ponytail: history holds every edited buffer (up to 50), so many cuts on a long recording use a lot of memory.
function commit() {
  const now = snapshot();
  if (same(now, last)) return;
  undoStack.push(last);
  if (undoStack.length > 50) undoStack.shift();
  redoStack = [];
  last = now;
}
function restore(s) {
  if (s.buf !== buf) setBuffer(s.buf);
  ({ a, b } = s);
  regions = s.regions.map((r) => ({ ...r }));
  pos = clamp(pos);
  last = snapshot();
  renderRegions();
  refresh();
}
function undo() { if (undoStack.length) { redoStack.push(snapshot()); restore(undoStack.pop()); } }
function redo() { if (redoStack.length) { undoStack.push(snapshot()); restore(redoStack.pop()); } }

// --- Editing ---
function select(s, e) { a = s; b = e; commit(); refresh(); }
const selectAll = () => select(0, dur);

function cut() {
  if (b - a < 0.01 || b - a > dur - 0.01) return;
  const sr = buf.sampleRate, gap = b - a;
  const chans = cutChannels(Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c)),
    Math.round(a * sr), Math.round(b * sr), Math.round(0.005 * sr));
  const next = new AudioBuffer({ length: chans[0].length, numberOfChannels: chans.length, sampleRate: sr });
  chans.forEach((d, c) => next.copyToChannel(d, c));
  // Regions overlapping the cut are dropped; later ones shift left.
  regions = regions.filter((r) => r.b <= a || r.a >= b).map((r) => (r.a >= b ? { a: r.a - gap, b: r.b - gap } : r));
  pos = a;
  setBuffer(next);
  a = 0;
  b = dur;
  commit();
  renderRegions();
  refresh();
}

function addRegion() {
  if (b - a < 0.01 || regions.some((r) => r.a === a && r.b === b)) return;
  regions.push({ a, b });
  regions.sort((x, y) => x.a - y.a);
  commit();
  renderRegions();
  draw();
}

function renderRegions() {
  $('exportAll').disabled = !regions.length;
  $('exportAll').querySelector('span').textContent = regions.length ? `Export ${regions.length} region${regions.length > 1 ? 's' : ''}` : 'Export regions';
  $('regions').replaceChildren(...regions.map((r, i) => {
    const li = Object.assign(document.createElement('li'), { className: 'list-row' });
    const tag = Object.assign(document.createElement('span'), { className: 'tag tag-info', textContent: i + 1 });
    const main = Object.assign(document.createElement('span'), { className: 'list-main' });
    main.append(
      Object.assign(document.createElement('span'), { className: 'list-title timecode', textContent: `${fmt(r.a)} – ${fmt(r.b)}` }),
      Object.assign(document.createElement('span'), { className: 'list-sub', textContent: `Length ${fmt(r.b - r.a)}` }),
    );
    const pick = Object.assign(document.createElement('button'), {
      className: 'btn btn-sm', innerHTML: iconLabel('select', 'Select'),
      onclick: () => { pos = r.a; select(r.a, r.b); },
    });
    const del = Object.assign(document.createElement('button'), {
      className: 'btn btn-ghost btn-sm btn-icon', innerHTML: icon('x'), title: 'Remove region',
      onclick: () => { regions.splice(i, 1); commit(); renderRegions(); draw(); },
    });
    del.setAttribute('aria-label', 'Remove region');
    li.append(tag, main, pick, del);
    return li;
  }));
}

// --- Waveform mouse ---
const nearEdge = (x) => (Math.abs(x - X(a)) <= GRAB ? 'a' : Math.abs(x - X(b)) <= GRAB ? 'b' : null);
function snapQuiet(t) {
  const sr = buf.sampleRate;
  return quietest(bk, t * sr, Math.max(0.05 * sr, (8 / W()) * viewLen * sr), 0.005 * sr) / sr;
}

canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  drag = { edge: nearEdge(e.offsetX), x0: e.offsetX, t0: T(e.offsetX), created: false, moved: false };
};

canvas.onpointermove = (e) => {
  hoverX = e.offsetX;
  canvas.style.cursor = nearEdge(e.offsetX) || drag?.edge ? 'ew-resize' : 'text';
  if (drag && (drag.edge || Math.abs(e.offsetX - drag.x0) >= 3)) {
    if (!drag.edge) { a = b = drag.t0; drag.edge = 'b'; drag.created = true; } // start a new selection
    drag.moved = true;
    const t = T(e.offsetX);
    if (drag.edge === 'a') a = t; else b = t;
    if (a > b) { [a, b] = [b, a]; drag.edge = drag.edge === 'a' ? 'b' : 'a'; }
  }
  if (!source) draw();
};

canvas.onpointerleave = () => { hoverX = null; if (!source) draw(); };

canvas.onpointerup = (e) => {
  if (!drag) return;
  if (!drag.moved) {
    if (!drag.edge) pos = T(e.offsetX); // plain click moves the playhead
  } else {
    if ($('snap').checked) {
      if (drag.created || drag.edge === 'a') a = snapQuiet(a);
      if (drag.created || drag.edge === 'b') b = snapQuiet(b);
    }
    if (b - a < 0.01) { a = 0; b = dur; }
  }
  drag = null;
  commit();
  refresh();
};

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) zoom(Math.exp(e.deltaY * 0.002), e.offsetX);
  else { setView(v0 + ((e.deltaX || e.deltaY) / W()) * viewLen, viewLen); draw(); }
}, { passive: false });

// Overview: click or drag to center the view there.
mini.onpointerdown = mini.onpointermove = (e) => {
  if (e.type === 'pointerdown') mini.setPointerCapture(e.pointerId);
  else if (!e.buttons) return;
  setView((e.offsetX / mini.clientWidth) * dur - viewLen / 2, viewLen);
  draw();
};

// Zoom by factor f, keeping the time under pixel x in place.
function zoom(f, x = W() / 2) {
  const t = v0 + (x / W()) * viewLen, len = Math.min(dur, Math.max(0.005, viewLen * f));
  setView(t - (x / W()) * len, len);
  draw();
}
const zoomToSelection = () => { const pad = (b - a) * 0.05; setView(a - pad, b - a + 2 * pad); draw(); };
const fitAll = () => { setView(0, dur); draw(); };

// --- Export: render through an OfflineAudioContext with the same fades/volume/limiter, at the chosen rate/channels ---
async function render(s, e) {
  const sr = +$('rate').value || buf.sampleRate, ch = $('channels').value === 'mono' ? 1 : buf.numberOfChannels;
  const oc = new OfflineAudioContext(ch, Math.max(1, Math.round((e - s) * sr)), sr);
  const src = oc.createBufferSource(), fade = oc.createGain(), vol = oc.createGain();
  const { k, limit } = gainFor(s, e);
  src.buffer = buf;
  scheduleFades(fade.gain, 0, s, s, e, 1);
  vol.gain.value = k;
  src.connect(fade).connect(vol);
  if (limit) {
    // ponytail: the compressor's ~6 ms lookahead shifts limited exports slightly; the WAV/MP3 encoders hard-clip any overshoot.
    const lim = oc.createDynamicsCompressor();
    setLimiter(lim, true);
    vol.connect(lim).connect(oc.destination);
  } else vol.connect(oc.destination);
  src.start(0, s, e - s);
  return oc.startRendering();
}

async function encode(s, e) {
  const out = await render(s, e);
  return $('format').value === 'mp3' ? encodeMp3(out, +$('kbps').value) : encodeWav(out, 0, out.duration);
}

function download(blob, name) {
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

async function working(btn, fn) {
  const span = btn.querySelector('span'), label = span.textContent;
  btn.disabled = true;
  span.textContent = 'Working…';
  try { await fn(); } finally { span.textContent = label; btn.disabled = false; renderRegions(); }
}

$('export').onclick = () => working($('export'), async () => download(await encode(a, b), `${baseName}.${$('format').value}`));
$('exportAll').onclick = () => working($('exportAll'), async () => {
  for (const [i, r] of regions.entries()) download(await encode(r.a, r.b), `${baseName} - ${i + 1}.${$('format').value}`);
});

// Drag-out: the file is prepared when the pointer reaches the chip, so it's ready by the time a drag starts.
let dragFile = null, dragUrl = '', dragKey = '';
async function prepareDrag() {
  const key = [version, a, b, ...['format', 'kbps', 'channels', 'rate', 'volMode', 'vol', 'fadeIn', 'fadeOut'].map((id) => $(id).value)].join();
  if (key === dragKey) return;
  dragKey = key;
  dragFile = null;
  $('drag').querySelector('span').textContent = 'Preparing…';
  const blob = await encode(a, b);
  if (key !== dragKey) return;
  URL.revokeObjectURL(dragUrl);
  dragFile = new File([blob], `${baseName}.${$('format').value}`, { type: blob.type });
  dragUrl = URL.createObjectURL(dragFile);
  $('drag').querySelector('span').textContent = 'Drag out';
}
$('drag').onpointerenter = prepareDrag;
$('drag').ondragstart = (e) => {
  if (!dragFile) return e.preventDefault();
  e.dataTransfer.setData('DownloadURL', `${dragFile.type}:${dragFile.name}:${dragUrl}`);
  e.dataTransfer.items.add(dragFile);
};

// --- Controls ---
$('play').onclick = toggle;
$('all').onclick = selectAll;
$('cut').onclick = cut;
$('addRegion').onclick = addRegion;
$('undo').onclick = undo;
$('redo').onclick = redo;
$('zoomIn').onclick = () => zoom(1 / 1.5);
$('zoomOut').onclick = () => zoom(1.5);
$('zoomSel').onclick = zoomToSelection;
$('zoomFit').onclick = fitAll;
$('start').onchange = () => select(clamp(Math.min(+$('start').value, b - 0.01)), b);
$('end').onchange = () => select(a, clamp(Math.max(+$('end').value, a + 0.01)));
for (const id of ['volMode', 'vol', 'format']) $(id).addEventListener('input', draw);
for (const id of ['fadeIn', 'fadeOut', 'speed']) $(id).addEventListener('change', refresh);

document.onkeydown = (e) => {
  if (e.target.matches('input[type=number], select')) return;
  const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
  if (mod && key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && key === 'y') { e.preventDefault(); redo(); return; }
  if (mod || e.altKey) return;
  const action = {
    ' ': toggle, escape: selectAll, delete: cut, backspace: cut, r: addRegion,
    '+': () => zoom(1 / 1.5), '=': () => zoom(1 / 1.5), '-': () => zoom(1.5), 0: fitAll, s: zoomToSelection,
    home: () => { pos = a; refresh(); },
  }[key];
  if (action) { e.preventDefault(); action(); }
};

renderRegions();
ui();
