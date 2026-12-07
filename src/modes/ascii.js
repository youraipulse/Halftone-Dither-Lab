// ASCII art: average each cell, pick a character by darkness, draw it on a canvas.
import { hexToRgb } from './diffusion-core.js';

export const MONO_FONT = 'ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace';

/**
 * @param {HTMLCanvasElement} out target canvas
 * @param {CanvasImageSource} src adjusted image
 * @returns {string} the text, one line per row
 */
export function renderAscii(out, src, W, H, p, ramp, palette, scale = 1) {
  // Count characters by code point, so one emoji is one character. Fewer than two -> fallback.
  const given = [...ramp];
  const chars = given.length > 1 ? given : [' ', '@'];
  const ctx = out.getContext('2d');
  out.width = Math.round(W * scale);
  out.height = Math.round(H * scale);
  const font = (px) => `${px}px ${MONO_FONT}`;
  ctx.font = font(100);
  const ratio = ctx.measureText('M').width / 100;
  const ch = p.cell, cw = p.cell * ratio;
  const cols = Math.max(1, Math.floor(W / cw)), rows = Math.max(1, Math.floor(H / ch));
  const offX = (W - cols * cw) / 2, offY = (H - rows * ch) / 2;

  const small = document.createElement('canvas');
  small.width = cols; small.height = rows;
  const sg = small.getContext('2d', { willReadFrequently: true });
  sg.imageSmoothingQuality = 'high';
  sg.drawImage(src, 0, 0, cols, rows);
  const px = sg.getImageData(0, 0, cols, rows).data;

  ctx.fillStyle = p.paper;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.font = font(ch * scale);
  ctx.textBaseline = 'top';
  const pal = palette.map(hexToRgb);
  const lines = [];
  for (let y = 0; y < rows; y++) {
    let line = '';
    for (let x = 0; x < cols; x++) {
      const i = (y * cols + x) * 4;
      const r = px[i], g = px[i + 1], b = px[i + 2];
      const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      const v = p.invert ? l : 1 - l;
      const c = chars[Math.min(chars.length - 1, Math.round(v * (chars.length - 1)))];
      line += c;
      if (c === ' ') continue;
      if (p.source === 'mono') ctx.fillStyle = p.ink;
      else if (p.source === 'original') ctx.fillStyle = `rgb(${r},${g},${b})`;
      else {
        let best = pal[0], bd = Infinity;
        for (const q of pal) {
          const d = (q[0] - r) ** 2 + (q[1] - g) ** 2 + (q[2] - b) ** 2;
          if (d < bd) { bd = d; best = q; }
        }
        ctx.fillStyle = `rgb(${best[0]},${best[1]},${best[2]})`;
      }
      ctx.fillText(c, (offX + x * cw) * scale, (offY + y * ch) * scale);
    }
    lines.push(line.replace(/\s+$/, ''));
  }
  return lines.join('\n');
}
