// App wiring: image loading, render loop, view, compare, keyboard, export.
import './style.css';
import { defaults, History, applyPreset, paletteColors, CHARSETS } from './state.js';
import { Renderer } from './gl/renderer.js';
import { matrixValues } from './modes/bayer.js';
import { Thumbs } from './ui/thumbs.js';
import { dotMatrix } from './ui/wordmark.js';
import { hexToRgb } from './modes/diffusion-core.js';
import { renderAscii } from './modes/ascii.js';
import { buildPanel } from './ui/panel.js';
import { makeSample } from './sample.js';
// Inlined as a blob so the single-file build also works when opened from disk.
import DiffusionWorker from './workers/diffusion.worker.js?worker&inline';

const $ = (id) => document.getElementById(id);

// The app fills the window and never scrolls as a page. Guard against the browser
// scrolling it anyway (focus jumps, restored scroll position after a reload).
if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
window.addEventListener('scroll', () => { if (window.scrollY) window.scrollTo(window.scrollX, 0); });
window.scrollTo(0, 0);
const MAX_EDGE = 4096;
const EXPORT_MAX = 8192;
const EXPORT_TILE = 2048;
const PREVIEW_PX = 600_000;
const GL_MODES = new Set(['halftone', 'ordered']);

const stage = $('stage'), sheet = $('sheet');
const glCanvas = $('gl'), cpuCanvas = $('cpu'), origCanvas = $('orig');
const panel = $('panel');
const side = $('side');
$('wordmark').innerHTML = dotMatrix(['HALFTONE &', 'DITHER LAB'], { pitch: 3.4 });
const thumbs = new Thumbs();
let activePreset = null;

let params = defaults();
const history = new History(params);
let img = null;
let adjDirty = true, modeDirty = true, adjVersion = 0;
let adjCache = { version: -1, canvas: null };
let asciiText = '';

// ---------- toast ----------
let toastTimer = 0;
function toast(msg, kind = 'info') {
  const t = $('toast');
  t.textContent = msg;
  t.className = `toast ${kind}`;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, kind === 'error' ? 6000 : 4500);
}

// ---------- renderer ----------
let renderer = null;
try {
  renderer = new Renderer(glCanvas);
} catch {
  $('fatal').hidden = false;
}
glCanvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); toast('Graphics context lost. Restoring…', 'error'); });
glCanvas.addEventListener('webglcontextrestored', () => {
  renderer.init();
  if (img) renderer.setImage(img.bitmap);
  adjDirty = modeDirty = true;
  schedule();
  toast('Graphics restored.');
});

function ensureMatrix(key) {
  const m = matrixValues(key);
  renderer.setMatrix(key, m.values, m.n);
}

function adjustedCanvas() {
  if (adjCache.version === adjVersion) return adjCache.canvas;
  const data = renderer.readAdjusted();
  const c = adjCache.canvas || document.createElement('canvas');
  c.width = img.w; c.height = img.h;
  c.getContext('2d').putImageData(new ImageData(data, img.w, img.h), 0, 0);
  adjCache = { version: adjVersion, canvas: c };
  return c;
}

// ---------- render loop ----------
let raf = 0;
function changed({ adjust = false } = {}) {
  if (adjust) adjDirty = true;
  modeDirty = true;
  schedule();
}
function schedule() { if (!raf) raf = requestAnimationFrame(frame); }
function frame() {
  raf = 0;
  if (!img || !renderer) return;
  if (adjDirty) {
    renderer.runAdjust(params.adjust, img.levels);
    adjDirty = false;
    adjVersion++;
  }
  if (!modeDirty) return;
  modeDirty = false;
  renderMode(1);
}

function renderMode(scale, tile = null) {
  const m = params.mode;
  const gl = GL_MODES.has(m);
  glCanvas.hidden = !gl;
  cpuCanvas.hidden = gl;
  if (m === 'halftone') renderer.renderHalftone(params.halftone, scale, tile);
  else if (m === 'ordered') {
    ensureMatrix(params.ordered.matrix);
    renderer.renderOrdered(params.ordered, paletteColors(params, 'ordered'), params.ordered.matrix, scale, tile);
  } else if (m === 'diffusion') diffusion.request();
  else {
    cpuCanvas.classList.remove('pixelated');
    asciiText = renderAscii(cpuCanvas, adjustedCanvas(), img.w, img.h, params.ascii, asciiRamp(), paletteColors(params, 'ascii'));
  }
}

const asciiRamp = () => (params.ascii.charset === 'custom' ? params.ascii.chars : CHARSETS[params.ascii.charset]);

// ---------- error diffusion (worker) ----------
const diffusion = (() => {
  const worker = new DiffusionWorker();
  let busy = false, pending = null, gen = 0, seq = 0, timer = 0;
  const scratch = document.createElement('canvas');
  const sg = scratch.getContext('2d', { willReadFrequently: true });

  const target = () => {
    const s = params.diffusion;
    return [Math.max(1, Math.round(img.w / s.scale)), Math.max(1, Math.round(img.h / s.scale))];
  };
  const build = ({ kind, g }) => {
    const s = params.diffusion;
    let [w, h] = target();
    if (kind === 'preview') {
      const f = Math.min(1, Math.sqrt(PREVIEW_PX / (w * h)));
      w = Math.max(1, Math.round(w * f)); h = Math.max(1, Math.round(h * f));
    }
    scratch.width = w; scratch.height = h;
    sg.imageSmoothingQuality = 'high';
    sg.drawImage(adjustedCanvas(), 0, 0, w, h);
    const data = sg.getImageData(0, 0, w, h).data;
    return {
      id: ++seq, g, kind, width: w, height: h, data,
      palette: paletteColors(params, 'diffusion').map(hexToRgb),
      opts: { algo: s.algo, serpentine: s.serpentine, strength: s.strength / 100, linear: s.linear },
    };
  };
  const post = (spec) => {
    if (busy) { pending = spec; return; }
    busy = true;
    const job = build(spec);
    worker.postMessage(job, [job.data.buffer]);
  };
  const refining = (on) => { $('refining').hidden = !on; };

  worker.onmessage = (e) => {
    busy = false;
    const r = e.data;
    if (params.mode === 'diffusion') {
      cpuCanvas.width = r.width; cpuCanvas.height = r.height;
      cpuCanvas.getContext('2d').putImageData(new ImageData(r.data, r.width, r.height), 0, 0);
      cpuCanvas.classList.add('pixelated');
    }
    if (r.kind === 'full' && r.g === gen) refining(false);
    if (pending) { const p = pending; pending = null; post(p); }
  };
  worker.onerror = () => { busy = false; refining(false); toast('Error diffusion failed. Try a smaller pixel scale.', 'error'); };

  return {
    request() {
      gen++;
      clearTimeout(timer);
      const [w, h] = target();
      if (w * h <= PREVIEW_PX) {
        refining(false);
        post({ kind: 'full', g: gen });
        return;
      }
      refining(true);
      post({ kind: 'preview', g: gen });
      const g = gen;
      timer = setTimeout(() => post({ kind: 'full', g }), 150);
    },
    isRefining: () => !$('refining').hidden,
  };
})();

// ---------- image loading ----------
function computeLevels(bmp) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, 128, 128);
  const d = g.getImageData(0, 0, 128, 128).data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) hist[Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2])]++;
  const total = 128 * 128;
  let lo = 0, hi = 255, acc = 0;
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc > total * 0.005) { lo = i; break; } }
  acc = 0;
  for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc > total * 0.005) { hi = i; break; } }
  return hi - lo < 8 ? [0, 1] : [lo / 255, hi / 255];
}

async function setImage(source, name) {
  if (!renderer) return;
  const ow = source.width, oh = source.height;
  const limit = Math.min(MAX_EDGE, renderer.maxSize);
  const f = Math.min(1, limit / Math.max(ow, oh));
  let bmp;
  if (f < 1) {
    bmp = await createImageBitmap(source, {
      resizeWidth: Math.round(ow * f), resizeHeight: Math.round(oh * f), resizeQuality: 'high',
    });
    toast(`Image scaled to ${limit} px for processing (original ${ow} × ${oh}).`);
  } else {
    bmp = await createImageBitmap(source);
  }
  if (source instanceof ImageBitmap) source.close();
  img?.bitmap.close();
  img = { bitmap: bmp, w: bmp.width, h: bmp.height, ow, oh, name, levels: computeLevels(bmp) };

  renderer.setImage(bmp);
  origCanvas.width = img.w; origCanvas.height = img.h;
  origCanvas.getContext('2d').drawImage(bmp, 0, 0);
  sheet.style.width = `${img.w}px`;
  sheet.style.height = `${img.h}px`;
  adjCache = { version: -1, canvas: adjCache.canvas };
  adjDirty = modeDirty = true;
  const tc = $('chip-thumb').getContext('2d');
  const side0 = Math.min(img.w, img.h);
  tc.drawImage(bmp, (img.w - side0) / 2, (img.h - side0) / 2, side0, side0, 0, 0, 64, 64);
  fit();
  updateStatus();
  schedule();
  await thumbs.setImage(bmp, img.levels);
  refreshPanel();
}

const ACCEPT = /^image\/(png|jpeg|webp|gif)$/;
async function loadFile(file) {
  if (!file) return;
  if (!ACCEPT.test(file.type)) {
    toast(`Can't open ${file.name || 'this file'}: use PNG, JPEG, WebP or GIF.`, 'error');
    return;
  }
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    toast(`Can't read ${file.name || 'this image'}. The file may be damaged.`, 'error');
    return;
  }
  await setImage(bmp, file.name || 'Pasted image');
}

for (const id of ['file', 'file2']) {
  $(id).addEventListener('change', (e) => { loadFile(e.target.files[0]); e.target.value = ''; });
}

let dragDepth = 0;
window.addEventListener('dragenter', (e) => { if (e.dataTransfer?.types.includes('Files')) { dragDepth++; $('drop-hint').hidden = false; } });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop-hint').hidden = true; } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  $('drop-hint').hidden = true;
  loadFile(e.dataTransfer.files[0]);
});
window.addEventListener('paste', (e) => {
  const item = [...(e.clipboardData?.items || [])].find((i) => i.kind === 'file');
  if (item) loadFile(item.getAsFile());
});

// ---------- status ----------
function updateStatus() {
  if (!img) return;
  const size = img.ow !== img.w
    ? `${img.ow} × ${img.oh} → working ${img.w} × ${img.h}`
    : `${img.w} × ${img.h}`;
  $('status').innerHTML = `<b>${escapeHtml(img.name)}</b><small>${size} px</small>`;
  $('export-hint').textContent = params.mode === 'ascii' ? 'PNG · JPEG · TXT' : 'PNG · JPEG';
}
const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---------- panel, tabs, history ----------
function clearActivePreset() {
  if (!activePreset) return;
  activePreset = null;
  for (const b of panel.querySelectorAll('.preset.on')) b.classList.remove('on');
}
function rebuild() {
  buildPanel(panel, params, {
    set(sec, key, v) { params[sec][key] = v; clearActivePreset(); changed({ adjust: sec === 'adjust' }); },
    commit() { history.commit(params); syncHistoryButtons(); },
    rebuild,
    changed: () => { clearActivePreset(); changed({ adjust: true }); },
    loadPreset(p) {
      params = applyPreset(p);
      history.commit(params);
      afterParamsReplaced();
      activePreset = p.name;
      refreshPanel();
    },
    drawThumb: (p, cv) => thumbs.draw(p, cv),
    activePreset,
  });
  for (const b of document.querySelectorAll('#tabs button')) {
    const on = b.dataset.mode === params.mode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  }
  syncHistoryButtons();
}
function refreshPanel() {
  const top = side.scrollTop;
  rebuild();
  side.scrollTop = top;
}
function afterParamsReplaced() {
  activePreset = null;
  refreshPanel();
  changed({ adjust: true });
  updateStatus();
  if (!$('export-pop').hidden) buildExport();
}
function syncHistoryButtons() {
  $('btn-undo').disabled = !history.past.length;
  $('btn-redo').disabled = !history.future.length;
}
function undo() { const p = history.undo(); if (p) { params = p; afterParamsReplaced(); } }
function redo() { const p = history.redo(); if (p) { params = p; afterParamsReplaced(); } }
$('btn-undo').addEventListener('click', undo);
$('btn-redo').addEventListener('click', redo);

for (const b of document.querySelectorAll('#tabs button')) {
  b.addEventListener('click', () => {
    if (params.mode === b.dataset.mode) return;
    params.mode = b.dataset.mode;
    history.commit(params);
    afterParamsReplaced();
    side.scrollTop = 0;
  });
}

// ---------- view: zoom, pan, compare ----------
const view = { s: 1, x: 0, y: 0 };
let compare = false, holding = false, splitFrac = 0.5;

function applyView() {
  sheet.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.s})`;
  sheet.classList.toggle('zoomed', view.s >= 2);
  stage.style.backgroundPosition = `${view.x}px ${view.y}px`;
  $('zoom-val').textContent = `${Math.round(view.s * 100)}%`;
  updateCompare();
}
function fit() {
  if (!img) return;
  const r = stage.getBoundingClientRect();
  const left = 96, padX = 48, padTop = 84, padBottom = 88;
  const avail = r.width - left - padX * 2;
  // Same 3200% ceiling as manual zoom, so a tiny image is not blown up without limit.
  view.s = Math.min(32, avail / img.w, (r.height - padTop - padBottom) / img.h);
  view.x = left + padX + (avail - img.w * view.s) / 2;
  view.y = padTop + (r.height - padTop - padBottom - img.h * view.s) / 2;
  applyView();
}
function zoomTo(s, cx, cy) {
  s = Math.min(32, Math.max(0.05, s));
  view.x = cx - (cx - view.x) * (s / view.s);
  view.y = cy - (cy - view.y) * (s / view.s);
  view.s = s;
  applyView();
}
function actualSize() {
  const r = stage.getBoundingClientRect();
  zoomTo(1, r.width / 2, r.height / 2);
}

stage.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = stage.getBoundingClientRect();
  zoomTo(view.s * Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
}, { passive: false });

let pan = null;
stage.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.target.closest('.float, .split-handle, .toast')) return;
  pan = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
  stage.setPointerCapture(e.pointerId);
  stage.classList.add('panning');
});
stage.addEventListener('pointermove', (e) => {
  if (!pan) return;
  view.x = pan.vx + e.clientX - pan.x;
  view.y = pan.vy + e.clientY - pan.y;
  applyView();
});
const endPan = () => { pan = null; stage.classList.remove('panning'); };
stage.addEventListener('pointerup', endPan);
stage.addEventListener('pointercancel', endPan);
window.addEventListener('resize', fit);

function updateCompare() {
  const split = $('split');
  if (holding) {
    origCanvas.hidden = false;
    origCanvas.style.clipPath = 'none';
    split.hidden = true;
    return;
  }
  origCanvas.hidden = !compare;
  split.hidden = !compare;
  if (!compare || !img) return;
  const w = stage.clientWidth;
  const sx = splitFrac * w;
  split.style.left = `${sx}px`;
  const local = (sx - view.x) / view.s;
  origCanvas.style.clipPath = `inset(0 ${Math.max(0, img.w - local)}px 0 0)`;
}
$('btn-compare').addEventListener('click', () => {
  compare = !compare;
  if (compare && showOriginal) setShowOriginal(false);
  $('btn-compare').setAttribute('aria-pressed', String(compare));
  updateCompare();
});
const handle = document.querySelector('.split-handle');
handle.addEventListener('pointerdown', (e) => {
  handle.setPointerCapture(e.pointerId);
  const move = (ev) => {
    const r = stage.getBoundingClientRect();
    splitFrac = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
    updateCompare();
  };
  const up = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', up);
});

// The eye button toggles the original on and off; Space shows it only while held.
let showOriginal = false;
const setHold = (on) => { holding = on; $('btn-hold').setAttribute('aria-pressed', String(on)); updateCompare(); };
const setShowOriginal = (on) => { showOriginal = on; setHold(on); };
$('btn-hold').addEventListener('click', () => {
  if (!showOriginal && compare) { compare = false; $('btn-compare').setAttribute('aria-pressed', 'false'); }
  setShowOriginal(!showOriginal);
});
$('btn-fit').addEventListener('click', fit);
$('zoom-val').addEventListener('click', actualSize);
const zoomStep = (f) => { const r = stage.getBoundingClientRect(); zoomTo(view.s * f, r.width / 2, r.height / 2); };
$('btn-zoom-in').addEventListener('click', () => zoomStep(1.25));
$('btn-zoom-out').addEventListener('click', () => zoomStep(0.8));
$('btn-help').addEventListener('click', () => {
  const open = $('help').hidden;
  $('help').hidden = !open;
  $('btn-help').setAttribute('aria-expanded', String(open));
});

// ---------- keyboard ----------
const typing = (t) => t.matches?.('input[type="text"], textarea, select');
window.addEventListener('keydown', (e) => {
  if (typing(e.target)) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if (mod || e.altKey) return;
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) setHold(true); }
  else if (e.key === 'f' || e.key === 'F') fit();
  else if (e.key === '1') actualSize();
  else if (e.key === 'Escape') closeExport();
});
window.addEventListener('keyup', (e) => { if (e.code === 'Space') setHold(showOriginal); });
window.addEventListener('blur', () => setHold(showOriginal));

// ---------- export ----------
const exp = { format: 'png', scale: 1, quality: 90 };
let exportCounter = 0;

function fileName(ext) {
  const d = new Date();
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return `${params.mode}-${date}-${++exportCounter}.${ext}`;
}
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function exportSize() {
  const long = Math.max(img.w, img.h);
  const limit = EXPORT_MAX;
  const capped = long * exp.scale > limit;
  const s = capped ? limit / long : exp.scale;
  return { s, capped, limit, w: Math.round(img.w * s), h: Math.round(img.h * s) };
}
function currentPalette() {
  const m = params.mode;
  if (m === 'halftone') {
    const h = params.halftone;
    if (h.color === 'mono') return [h.paper, h.ink];
    if (h.color === 'duotone') return [h.paper, h.ink, h.ink2];
    return [h.paper, '#00a1e3', '#e3007a', '#ffeb00', '#1f1f21'];
  }
  if (m === 'ascii') {
    const a = params.ascii;
    if (a.source === 'mono') return [a.paper, a.ink];
    if (a.source === 'palette') return [a.paper, ...paletteColors(params, 'ascii')];
    return null;
  }
  return paletteColors(params, m);
}

function buildExport() {
  const pop = $('export-pop');
  // Vector SVG is not built yet, so it is not offered.
  const formats = [['png', 'PNG'], ['jpeg', 'JPEG']];
  if (params.mode === 'ascii') formats.push(['txt', 'TXT']);
  if (!formats.some(([f]) => f === exp.format)) exp.format = 'png';
  const raster = exp.format === 'png' || exp.format === 'jpeg';
  const size = exportSize();
  const pal = currentPalette();

  pop.innerHTML = `
    <div class="pop-label">Format</div>
    <div class="seg" data-k="format">${formats.map(([f, l]) => `<button type="button" data-v="${f}" class="${exp.format === f ? 'on' : ''}">${l}</button>`).join('')}</div>
    ${raster ? `
      <div class="pop-label">Scale</div>
      <div class="seg" data-k="scale">${[1, 2, 4].map((s) => `<button type="button" data-v="${s}" class="${exp.scale === s ? 'on' : ''}">${s}×</button>`).join('')}</div>
      ${exp.format === 'jpeg' ? `
        <div class="ctl"><div class="ctl-head"><span class="ctl-label">Quality</span><output>${exp.quality}</output></div>
        <input type="range" id="exp-q" min="40" max="100" step="1" value="${exp.quality}" style="--fill:${((exp.quality - 40) / 60) * 100}%"></div>` : ''}
      <p class="pop-note">${size.w} × ${size.h} px${size.capped ? ` · capped at ${size.limit} px on the long edge` : ''}</p>` : ''}
    ${exp.format === 'txt' ? `<p class="pop-note">Plain text, ${asciiText.split('\n').length} lines.</p>` : ''}
    <button type="button" class="btn btn-dark wide" id="exp-go">Download</button>
    ${pal ? `
      <div class="pop-sep"></div>
      <div class="pop-label">Palette</div>
      <div class="pop-pal">${pal.map((c) => `<span style="background:${c}" title="${c}"></span>`).join('')}</div>
      <div class="pop-row">
        <button type="button" class="btn" id="exp-hex">Copy hex</button>
        <button type="button" class="btn" id="exp-gpl">Download .gpl</button>
      </div>` : ''}`;

  for (const seg of pop.querySelectorAll('.seg')) {
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const k = seg.dataset.k;
      exp[k] = k === 'scale' ? Number(b.dataset.v) : b.dataset.v;
      buildExport();
    });
  }
  const q = $('exp-q');
  if (q) {
    q.addEventListener('input', () => {
      exp.quality = Number(q.value);
      q.previousElementSibling.querySelector('output').textContent = q.value;
      q.style.setProperty('--fill', `${((exp.quality - 40) / 60) * 100}%`);
    });
  }
  $('exp-go').addEventListener('click', runExport);
  $('exp-hex')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(pal.join('\n'));
      toast(`Copied ${pal.length} colours.`);
    } catch {
      toast("Couldn't access the clipboard.", 'error');
    }
  });
  $('exp-gpl')?.addEventListener('click', () => {
    const rows = pal.map((c) => { const [r, g, b] = hexToRgb(c); return `${String(r).padStart(3)} ${String(g).padStart(3)} ${String(b).padStart(3)}\t${c}`; });
    const text = `GIMP Palette\nName: Halftone Dither Lab ${params.mode}\nColumns: ${pal.length}\n#\n${rows.join('\n')}\n`;
    download(new Blob([text], { type: 'text/plain' }), fileName('gpl'));
  });
}

async function runExport() {
  if (!img) return;
  if (exp.format === 'txt') {
    download(new Blob([asciiText + '\n'], { type: 'text/plain' }), fileName('txt'));
    return;
  }
  if (params.mode === 'diffusion' && diffusion.isRefining()) {
    toast('Still refining at full size. Try again in a moment.');
    return;
  }
  const { s, capped, limit, w, h } = exportSize();
  const type = exp.format === 'png' ? 'image/png' : 'image/jpeg';
  const quality = exp.quality / 100;
  let blob;
  if (GL_MODES.has(params.mode)) {
    // Drawn in tiles and joined on a 2D canvas: browsers cap the WebGL canvas well below
    // 8192 x 8192 (and quietly shrink it), so a big export cannot be drawn in one go.
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const og = out.getContext('2d');
    const gl = renderer.gl;
    let ok = !!og;
    for (let y = 0; ok && y < h; y += EXPORT_TILE) {
      for (let x = 0; ok && x < w; x += EXPORT_TILE) {
        const tile = { x, y, w: Math.min(EXPORT_TILE, w - x), h: Math.min(EXPORT_TILE, h - y) };
        renderMode(s, tile);
        ok = gl.drawingBufferWidth === tile.w && gl.drawingBufferHeight === tile.h;
        if (ok) og.drawImage(glCanvas, 0, 0, tile.w, tile.h, x, y, tile.w, tile.h);
      }
    }
    renderMode(1);
    blob = ok ? await new Promise((res) => out.toBlob(res, type, quality)) : null;
  } else {
    const c = document.createElement('canvas');
    if (params.mode === 'ascii') {
      renderAscii(c, adjustedCanvas(), img.w, img.h, params.ascii, asciiRamp(), paletteColors(params, 'ascii'), s);
    } else {
      c.width = w; c.height = h;
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.drawImage(cpuCanvas, 0, 0, w, h);
    }
    blob = await new Promise((res) => c.toBlob(res, type, quality));
  }
  if (!blob) { toast('Export failed: the image is too large for this browser.', 'error'); return; }
  download(blob, fileName(exp.format === 'png' ? 'png' : 'jpg'));
  if (capped) toast(`Export capped at ${limit} px on the long edge (${w} × ${h}).`);
}

function openExport() { buildExport(); $('export-pop').hidden = false; $('btn-export').setAttribute('aria-expanded', 'true'); }
function closeExport() { $('export-pop').hidden = true; $('btn-export').setAttribute('aria-expanded', 'false'); }
$('btn-export').addEventListener('click', () => ($('export-pop').hidden ? openExport() : closeExport()));
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.export-wrap')) closeExport();
  if (!e.target.closest('#help, #btn-help')) { $('help').hidden = true; $('btn-help').setAttribute('aria-expanded', 'false'); }
});

// ---------- start ----------
rebuild();
if (renderer) setImage(makeSample(), 'Sample image');
