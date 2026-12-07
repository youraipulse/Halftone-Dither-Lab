// Live preset previews: each preset rendered on a centre crop of the current image.
import { Renderer } from '../gl/renderer.js';
import { matrixValues } from '../modes/bayer.js';
import { diffuse, hexToRgb } from '../modes/diffusion-core.js';
import { renderAscii } from '../modes/ascii.js';
import { applyPreset, paletteColors, CHARSETS } from '../state.js';

export const TW = 304;
export const TH = 200;

export class Thumbs {
  constructor() {
    this.glc = document.createElement('canvas');
    try { this.r = new Renderer(this.glc); } catch { this.r = null; }
    this.crop = null;
    this.cache = new Map();
    this.adj = document.createElement('canvas');
    this.tmp = document.createElement('canvas');
  }

  async setImage(bitmap, levels) {
    if (!this.r) return;
    const W = bitmap.width, H = bitmap.height;
    let cw = Math.min(W, TW * 2), ch = Math.round((cw * TH) / TW);
    if (ch > H) { ch = H; cw = Math.round((ch * TW) / TH); }
    const crop = await createImageBitmap(bitmap, Math.round((W - cw) / 2), Math.round((H - ch) / 2), cw, ch);
    this.crop?.close();
    this.crop = crop;
    this.cw = cw; this.ch = ch;
    this.scale = TW / cw;
    this.levels = levels;
    this.cache.clear();
    this.r.setImage(crop);
  }

  /** Draws the preset preview into `target` (a canvas in the panel). */
  draw(preset, target) {
    target.width = TW; target.height = TH;
    if (!this.r || !this.crop) return;
    if (!this.cache.has(preset.name)) this.cache.set(preset.name, this.render(preset));
    target.getContext('2d').drawImage(this.cache.get(preset.name), 0, 0);
  }

  render(preset) {
    const p = applyPreset(preset);
    const out = document.createElement('canvas');
    out.width = TW; out.height = TH;
    const g = out.getContext('2d');
    const { r, cw, ch } = this;
    r.runAdjust(p.adjust, this.levels);

    if (p.mode === 'halftone' || p.mode === 'ordered') {
      if (p.mode === 'halftone') r.renderHalftone(p.halftone, this.scale);
      else {
        const m = matrixValues(p.ordered.matrix);
        r.setMatrix(p.ordered.matrix, m.values, m.n);
        r.renderOrdered(p.ordered, paletteColors(p, 'ordered'), p.ordered.matrix, this.scale);
      }
      g.drawImage(this.glc, 0, 0, TW, TH);
      return out;
    }

    this.adj.width = cw; this.adj.height = ch;
    this.adj.getContext('2d').putImageData(new ImageData(r.readAdjusted(), cw, ch), 0, 0);

    if (p.mode === 'ascii') {
      const a = p.ascii;
      const ramp = a.charset === 'custom' ? a.chars : CHARSETS[a.charset];
      renderAscii(out, this.adj, cw, ch, a, ramp, paletteColors(p, 'ascii'), this.scale);
      return out;
    }

    const s = p.diffusion;
    const w = Math.max(1, Math.round(cw / s.scale)), h = Math.max(1, Math.round(ch / s.scale));
    this.tmp.width = w; this.tmp.height = h;
    const tg = this.tmp.getContext('2d', { willReadFrequently: true });
    tg.drawImage(this.adj, 0, 0, w, h);
    const px = diffuse(tg.getImageData(0, 0, w, h).data, w, h, paletteColors(p, 'diffusion').map(hexToRgb), {
      algo: s.algo, serpentine: s.serpentine, strength: s.strength / 100, linear: s.linear,
    });
    tg.putImageData(new ImageData(px, w, h), 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.tmp, 0, 0, TW, TH);
    return out;
  }
}
