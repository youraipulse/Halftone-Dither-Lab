// Parameters, presets and undo/redo history.

export const PALETTES = {
  '1bit': { name: '1-bit', colors: ['#1b1b1b', '#f4f1ea'] },
  grey2: { name: '2-bit grey', colors: ['#000000', '#555555', '#aaaaaa', '#ffffff'] },
  gameboy: { name: 'Game Boy', colors: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'] },
  cga1: { name: 'CGA cyan / magenta', colors: ['#000000', '#55ffff', '#ff55ff', '#ffffff'] },
  cga2: { name: 'CGA green / red', colors: ['#000000', '#55ff55', '#ff5555', '#ffff55'] },
  custom: { name: 'Custom', colors: null },
};

export const CHARSETS = {
  classic: ' .:-=+*#%@',
  blocks: ' ░▒▓█',
  dots: ' .·•●',
  numbers: ' 1723549680',
};

export function defaults() {
  return {
    mode: 'diffusion',
    adjust: { brightness: 0, contrast: 0, gamma: 1, blur: 0, sharpen: 0, invert: false, autoLevels: false },
    halftone: {
      shape: 'circle', cell: 14, angle: 45, gain: 0, softness: 15,
      color: 'mono', paper: '#f4f1ea', ink: '#1b1b1b', ink2: '#e8452c', reg: 3,
    },
    ordered: {
      matrix: 'bayer4', scale: 3, bias: 0, palette: '1bit', linear: false,
      custom: ['#1b1b1b', '#e8452c', '#f4f1ea'],
    },
    diffusion: {
      algo: 'floyd', scale: 2, strength: 100, serpentine: true, palette: '1bit', linear: false,
      custom: ['#1b1b1b', '#e8452c', '#f4f1ea'],
    },
    ascii: {
      charset: 'classic', chars: ' .oO@', cell: 12, invert: false,
      source: 'mono', paper: '#f4f1ea', ink: '#1b1b1b', palette: 'gameboy',
      custom: ['#1b1b1b', '#e8452c', '#f4f1ea'],
    },
  };
}

export const PRESETS = [
  { name: 'Newsprint', set: { mode: 'halftone', adjust: { contrast: 12 }, halftone: { shape: 'circle', cell: 9, angle: 45, paper: '#ece7dc', ink: '#232323', softness: 20 } } },
  { name: 'Riso duotone', set: { mode: 'halftone', halftone: { color: 'duotone', cell: 12, angle: 15, paper: '#f3efe6', ink: '#2b4fb8', ink2: '#ff5e8a', softness: 10 } } },
  { name: 'CMYK misprint', set: { mode: 'halftone', halftone: { color: 'cmyk', cell: 10, reg: 4, paper: '#f6f3ec' } } },
  { name: 'Line screen', set: { mode: 'halftone', halftone: { shape: 'line', cell: 8, angle: 30, gain: 10 } } },
  { name: 'Game Boy', set: { mode: 'ordered', ordered: { matrix: 'bayer4', scale: 4, palette: 'gameboy' } } },
  { name: 'Blue noise', set: { mode: 'ordered', ordered: { matrix: 'blue', scale: 2, palette: '1bit' } } },
  { name: 'CGA screen', set: { mode: 'ordered', ordered: { matrix: 'bayer8', scale: 3, palette: 'cga1' } } },
  { name: 'Grey 2-bit', set: { mode: 'ordered', ordered: { matrix: 'bayer8', scale: 2, palette: 'grey2' } } },
  { name: 'Bitmap poster', set: { mode: 'diffusion', adjust: { contrast: 20 }, diffusion: { algo: 'atkinson', scale: 2, palette: '1bit' } } },
  { name: 'Fine print', set: { mode: 'diffusion', diffusion: { algo: 'floyd', scale: 1, palette: '1bit' } } },
  { name: 'Game Boy photo', set: { mode: 'diffusion', diffusion: { algo: 'stucki', scale: 3, palette: 'gameboy' } } },
  { name: 'CGA print', set: { mode: 'diffusion', diffusion: { algo: 'jarvis', scale: 3, palette: 'cga2' } } },
  { name: 'Terminal', set: { mode: 'ascii', ascii: { charset: 'classic', cell: 10, invert: true, paper: '#0d110d', ink: '#62f07f' } } },
  { name: 'Typewriter', set: { mode: 'ascii', ascii: { charset: 'classic', cell: 9, paper: '#f4f1ea', ink: '#1b1b1b' } } },
  { name: 'Colour type', set: { mode: 'ascii', adjust: { contrast: 15 }, ascii: { charset: 'blocks', cell: 10, source: 'original', paper: '#111111', invert: true } } },
  { name: 'Game Boy text', set: { mode: 'ascii', adjust: { brightness: 30, gamma: 1.3 }, ascii: { charset: 'classic', cell: 9, invert: true, source: 'palette', palette: 'gameboy', paper: '#0f380f' } } },
];

export function applyPreset(preset) {
  const p = defaults();
  for (const [k, v] of Object.entries(preset.set)) {
    if (typeof v === 'object') Object.assign(p[k], v);
    else p[k] = v;
  }
  return p;
}

export function paletteColors(params, section) {
  const s = params[section];
  const key = s.palette;
  return key === 'custom' ? s.custom : PALETTES[key].colors;
}

export class History {
  constructor(initial, limit = 50) {
    this.limit = limit;
    this.past = [];
    this.future = [];
    this.last = JSON.stringify(initial);
  }
  commit(params) {
    const snap = JSON.stringify(params);
    if (snap === this.last) return;
    this.past.push(this.last);
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
    this.last = snap;
  }
  undo() {
    if (!this.past.length) return null;
    this.future.push(this.last);
    this.last = this.past.pop();
    return JSON.parse(this.last);
  }
  redo() {
    if (!this.future.length) return null;
    this.past.push(this.last);
    this.last = this.future.pop();
    return JSON.parse(this.last);
  }
}
