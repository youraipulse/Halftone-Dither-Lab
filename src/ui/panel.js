// Control panel: a column of cards built from the parameter object for the current mode.
import { PALETTES, PRESETS, CHARSETS, defaults } from '../state.js';
import { KERNELS } from '../modes/diffusion-core.js';

const SHAPE_ICONS = {
  circle: '<circle cx="8" cy="8" r="5"/>',
  square: '<rect x="3.5" y="3.5" width="9" height="9" rx="0.5"/>',
  diamond: '<path d="M8 2.5 13.5 8 8 13.5 2.5 8Z"/>',
  line: '<rect x="2" y="6" width="12" height="4" rx="0.5"/>',
  cross: '<path d="M6.5 2.5h3v4h4v3h-4v4h-3v-4h-4v-3h4Z"/>',
};

const INK_SETS = [
  { name: 'Ink on paper', paper: '#f4f1ea', ink: '#1b1b1b', ink2: '#e8452c' },
  { name: 'Blueprint', paper: '#1e3f8f', ink: '#eef1f7', ink2: '#9ec3ff' },
  { name: 'Riso', paper: '#f3efe6', ink: '#2b4fb8', ink2: '#ff5e8a' },
  { name: 'Newsprint', paper: '#e6e0d2', ink: '#2a2a2a', ink2: '#b3412c' },
];

const MODE_INFO = {
  halftone: { title: 'Halftone', tag: 'GPU · real time' },
  ordered: { title: 'Ordered dither', tag: 'GPU · real time' },
  diffusion: { title: 'Error diffusion', tag: 'Refines after you stop' },
  ascii: { title: 'ASCII', tag: 'Text grid' },
};

const RESET_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 9.5a5.5 5.5 0 1 1 1.6 4.2M4.5 5v4.5H9"/></svg>';

function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid);
  return e;
}

export function buildPanel(root, params, api) {
  const { set, commit, rebuild, loadPreset } = api;

  const head = (label, out) => h('div', { class: 'ctl-head' }, h('span', { class: 'ctl-label' }, label), out);

  const slider = (sec, key, label, min, max, step, fmt = (v) => v) => {
    const s = params[sec];
    const out = h('output', {}, fmt(s[key]));
    const input = h('input', { type: 'range', min, max, step, value: s[key], 'aria-label': label });
    const fill = () => input.style.setProperty('--fill', `${((input.value - min) / (max - min)) * 100}%`);
    fill();
    input.addEventListener('input', () => {
      const v = Number(input.value);
      out.textContent = fmt(v);
      fill();
      set(sec, key, v);
    });
    input.addEventListener('change', commit);
    input.addEventListener('dblclick', () => {
      const d = defaults()[sec][key];
      input.value = d; out.textContent = fmt(d); fill(); set(sec, key, d); commit();
    });
    return h('div', { class: 'ctl' }, head(label, out), input);
  };

  const seg = (sec, key, label, options, opts = {}) => {
    const s = params[sec];
    const group = h('div', { class: `seg${opts.icons ? ' seg-icons' : ''}`, role: 'radiogroup', 'aria-label': label });
    for (const o of options) {
      const on = s[key] === o.v;
      const btn = h('button', {
        type: 'button', role: 'radio', 'aria-checked': String(on), title: o.title || o.label,
        class: on ? 'on' : '',
        onclick: () => { set(sec, key, o.v); commit(); rebuild(); },
      });
      if (o.icon) btn.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${o.icon}</svg>`;
      else btn.textContent = o.label;
      group.append(btn);
    }
    return h('div', { class: 'ctl' }, label ? head(label) : null, group);
  };

  const toggle = (sec, key, label) => {
    const input = h('input', { type: 'checkbox', checked: params[sec][key] });
    input.addEventListener('change', () => { set(sec, key, input.checked); commit(); rebuild(); });
    return h('label', { class: 'ctl toggle' }, h('span', { class: 'ctl-label' }, label), input, h('span', { class: 'switch' }));
  };

  const color = (sec, key, label) => {
    const val = params[sec][key];
    const code = h('span', { class: 'hex' }, val.toUpperCase());
    const input = h('input', { type: 'color', value: val, 'aria-label': label });
    const chip = h('span', { class: 'chip', style: `background:${val}` });
    input.addEventListener('input', () => { set(sec, key, input.value); code.textContent = input.value.toUpperCase(); chip.style.background = input.value; });
    input.addEventListener('change', commit);
    return h('label', { class: 'color-field' }, chip, h('span', { class: 'color-text' }, h('span', { class: 'color-label' }, label), code), input);
  };

  const select = (sec, key, label, options) => {
    const sel = h('select', { 'aria-label': label },
      options.map((o) => h('option', { value: o.v, selected: params[sec][key] === o.v }, o.label)));
    sel.addEventListener('change', () => { set(sec, key, sel.value); commit(); rebuild(); });
    return h('div', { class: 'ctl' }, head(label), h('div', { class: 'select' }, sel));
  };

  const paletteCtl = (sec) => {
    const s = params[sec];
    const opts = Object.entries(PALETTES).map(([v, p]) => ({ v, label: p.name }));
    const wrap = h('div', { class: 'ctl' });
    wrap.append(select(sec, 'palette', 'Palette', opts));
    const row = h('div', { class: 'swatches' });
    if (s.palette === 'custom') {
      s.custom.forEach((c, i) => {
        const input = h('input', { type: 'color', value: c, 'aria-label': `Colour ${i + 1}` });
        const sw = h('label', { class: 'swatch editable', style: `background:${c}`, title: c }, input);
        input.addEventListener('input', () => {
          const next = [...params[sec].custom]; next[i] = input.value;
          sw.style.background = input.value; set(sec, 'custom', next);
        });
        input.addEventListener('change', commit);
        const rm = h('button', {
          type: 'button', class: 'swatch-x', title: 'Remove colour', 'aria-label': 'Remove colour',
          disabled: s.custom.length <= 2,
          onclick: () => { set(sec, 'custom', params[sec].custom.filter((_, j) => j !== i)); commit(); rebuild(); },
        }, '×');
        row.append(h('div', { class: 'swatch-wrap' }, sw, rm));
      });
      if (s.custom.length < 8) {
        row.append(h('button', {
          type: 'button', class: 'swatch add', title: 'Add colour', 'aria-label': 'Add colour',
          onclick: () => { set(sec, 'custom', [...params[sec].custom, '#888888']); commit(); rebuild(); },
        }, '+'));
      }
    } else {
      for (const c of PALETTES[s.palette].colors) row.append(h('span', { class: 'swatch', style: `background:${c}`, title: c }));
    }
    wrap.append(row);
    return wrap;
  };

  const card = (title, { sec, tag, badge } = {}, ...kids) => h('section', { class: 'card' },
    h('header', { class: 'card-head' },
      h('h3', {}, title),
      badge != null ? h('span', { class: 'badge' }, String(badge)) : null,
      tag ? h('span', { class: 'tag' }, tag) : null,
      sec ? h('button', {
        type: 'button', class: 'card-reset', title: `Reset ${title.toLowerCase()}`, 'aria-label': `Reset ${title.toLowerCase()}`,
        html: RESET_ICON,
        onclick: () => { params[sec] = defaults()[sec]; commit(); rebuild(); api.changed(); },
      }) : null),
    h('div', { class: 'card-body' }, ...kids));

  const px = (v) => `${v} px`;
  const pct = (v) => `${v}%`;
  const deg = (v) => `${v}°`;
  const signed = (v) => (v > 0 ? `+${v}` : `${v}`);

  const m = params.mode;
  const out = [];

  // Presets with live previews
  const presets = PRESETS.filter((p) => p.set.mode === m);
  out.push(card('Presets', { badge: presets.length },
    h('div', { class: 'presets' }, presets.map((p) => {
      const cv = h('canvas', { 'aria-hidden': 'true' });
      api.drawThumb(p, cv);
      return h('button', {
        type: 'button', class: `preset${api.activePreset === p.name ? ' on' : ''}`, onclick: () => loadPreset(p),
      }, h('span', { class: 'preset-img' }, cv), h('span', { class: 'preset-name' }, p.name));
    }))));

  const info = MODE_INFO[m];
  if (m === 'halftone') {
    const s = params.halftone;
    out.push(card(info.title, { sec: 'halftone', tag: info.tag },
      seg('halftone', 'shape', 'Dot shape', Object.keys(SHAPE_ICONS).map((k) => ({ v: k, icon: SHAPE_ICONS[k], title: k[0].toUpperCase() + k.slice(1) })), { icons: true }),
      slider('halftone', 'cell', 'Cell size', 2, 80, 1, px),
      slider('halftone', 'angle', s.color === 'cmyk' ? 'Screen rotation' : 'Angle', 0, 90, 1, deg),
      slider('halftone', 'gain', 'Dot gain', 0, 100, 1, pct),
      slider('halftone', 'softness', 'Edge softness', 0, 100, 1, pct),
    ));
    const colours = [seg('halftone', 'color', null, [
      { v: 'mono', label: 'Mono' }, { v: 'duotone', label: 'Duotone' }, { v: 'cmyk', label: 'CMYK' }])];
    colours.push(h('div', { class: 'color-grid' },
      color('halftone', 'paper', 'Paper'),
      s.color !== 'cmyk' ? color('halftone', 'ink', s.color === 'duotone' ? 'Ink 1' : 'Ink') : null,
      s.color === 'duotone' ? color('halftone', 'ink2', 'Ink 2') : null));
    if (s.color === 'cmyk') {
      colours.push(slider('halftone', 'reg', 'Registration offset', 0, 20, 0.5, px));
      colours.push(h('p', { class: 'note' }, 'Classic screen angles: C 15°, M 75°, Y 0°, K 45°.'));
    } else {
      colours.push(h('div', { class: 'ctl' }, head('Ink sets'), h('div', { class: 'ink-sets' }, INK_SETS.map((k) => h('button', {
        type: 'button', title: k.name, 'aria-label': k.name,
        onclick: () => { Object.assign(params.halftone, { paper: k.paper, ink: k.ink, ink2: k.ink2 }); commit(); rebuild(); api.changed(); },
      }, h('span', { style: `background:${k.paper}` }), h('span', { style: `background:${k.ink}` }),
        s.color === 'duotone' ? h('span', { style: `background:${k.ink2}` }) : null)))));
    }
    out.push(card('Colour', {}, ...colours));
  } else if (m === 'ordered') {
    out.push(card(info.title, { sec: 'ordered', tag: info.tag },
      seg('ordered', 'matrix', 'Matrix', [
        { v: 'bayer2', label: '2×2' }, { v: 'bayer4', label: '4×4' }, { v: 'bayer8', label: '8×8' }, { v: 'blue', label: 'Blue noise' }]),
      slider('ordered', 'scale', 'Pixel scale', 1, 16, 1, px),
      slider('ordered', 'bias', 'Threshold bias', -50, 50, 1, signed),
    ));
    out.push(card('Palette', { badge: (params.ordered.palette === 'custom' ? params.ordered.custom : PALETTES[params.ordered.palette].colors).length },
      paletteCtl('ordered'),
      seg('ordered', 'linear', 'Colour matching', [{ v: false, label: 'sRGB' }, { v: true, label: 'Linear' }])));
  } else if (m === 'diffusion') {
    out.push(card(info.title, { sec: 'diffusion', tag: info.tag },
      select('diffusion', 'algo', 'Algorithm', Object.entries(KERNELS).map(([v, k]) => ({ v, label: k.name }))),
      slider('diffusion', 'scale', 'Pixel scale', 1, 16, 1, px),
      slider('diffusion', 'strength', 'Diffusion strength', 0, 100, 1, pct),
      toggle('diffusion', 'serpentine', 'Serpentine scan'),
      h('p', { class: 'note' }, 'Not real time at full size: you see a fast preview while dragging, then it refines.'),
    ));
    out.push(card('Palette', { badge: (params.diffusion.palette === 'custom' ? params.diffusion.custom : PALETTES[params.diffusion.palette].colors).length },
      paletteCtl('diffusion'),
      seg('diffusion', 'linear', 'Colour matching', [{ v: false, label: 'sRGB' }, { v: true, label: 'Linear' }])));
  } else {
    const s = params.ascii;
    const kids = [
      seg('ascii', 'charset', 'Characters', [
        { v: 'classic', label: 'Classic' }, { v: 'blocks', label: 'Blocks' }, { v: 'dots', label: 'Dots' },
        { v: 'numbers', label: '123' }, { v: 'custom', label: 'Custom' }]),
    ];
    if (s.charset === 'custom') {
      const input = h('input', { type: 'text', class: 'text', value: s.chars, spellcheck: 'false', 'aria-label': 'Custom characters, light to dark' });
      input.addEventListener('input', () => set('ascii', 'chars', input.value));
      input.addEventListener('change', commit);
      kids.push(h('div', { class: 'ctl' }, head('Light to dark'), input));
    } else {
      kids.push(h('p', { class: 'ramp' }, CHARSETS[s.charset]));
    }
    kids.push(slider('ascii', 'cell', 'Cell size', 4, 48, 1, px), toggle('ascii', 'invert', 'Invert'));
    out.push(card(info.title, { sec: 'ascii', tag: info.tag }, ...kids));
    const col = [seg('ascii', 'source', null, [
      { v: 'mono', label: 'Mono' }, { v: 'original', label: 'Original' }, { v: 'palette', label: 'Palette' }])];
    col.push(h('div', { class: 'color-grid' }, color('ascii', 'paper', 'Background'), s.source === 'mono' ? color('ascii', 'ink', 'Text') : null));
    if (s.source === 'palette') col.push(paletteCtl('ascii'));
    out.push(card('Colour', {}, ...col));
  }

  out.push(card('Adjustments', { sec: 'adjust' },
    slider('adjust', 'brightness', 'Brightness', -100, 100, 1, signed),
    slider('adjust', 'contrast', 'Contrast', -100, 100, 1, signed),
    slider('adjust', 'gamma', 'Gamma', 0.2, 3, 0.01, (v) => Number(v).toFixed(2)),
    slider('adjust', 'blur', 'Blur', 0, 10, 0.1, (v) => `${Number(v).toFixed(1)} px`),
    slider('adjust', 'sharpen', 'Sharpen', 0, 100, 1, pct),
    h('div', { class: 'toggle-row' }, toggle('adjust', 'invert', 'Invert'), toggle('adjust', 'autoLevels', 'Auto levels')),
  ));

  root.replaceChildren(...out);
}
