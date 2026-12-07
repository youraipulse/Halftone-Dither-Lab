// Error-diffusion dithering. Pure functions, shared by the worker and the tests.

export const KERNELS = {
  floyd: { name: 'Floyd-Steinberg', div: 16, taps: [[1, 0, 7], [-1, 1, 3], [0, 1, 5], [1, 1, 1]] },
  atkinson: { name: 'Atkinson', div: 8, taps: [[1, 0, 1], [2, 0, 1], [-1, 1, 1], [0, 1, 1], [1, 1, 1], [0, 2, 1]] },
  stucki: {
    name: 'Stucki', div: 42,
    taps: [[1, 0, 8], [2, 0, 4], [-2, 1, 2], [-1, 1, 4], [0, 1, 8], [1, 1, 4], [2, 1, 2], [-2, 2, 1], [-1, 2, 2], [0, 2, 4], [1, 2, 2], [2, 2, 1]],
  },
  sierraLite: { name: 'Sierra Lite', div: 4, taps: [[1, 0, 2], [-1, 1, 1], [0, 1, 1]] },
  jarvis: {
    name: 'Jarvis', div: 48,
    taps: [[1, 0, 7], [2, 0, 5], [-2, 1, 3], [-1, 1, 5], [0, 1, 7], [1, 1, 5], [2, 1, 3], [-2, 2, 1], [-1, 2, 3], [0, 2, 5], [1, 2, 3], [2, 2, 1]],
  },
};

export function hexToRgb(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/**
 * @param {Uint8ClampedArray} rgba source pixels
 * @param {number[][]} palette list of [r, g, b] bytes
 * @returns {Uint8ClampedArray} RGBA output containing only palette colours
 */
export function diffuse(rgba, w, h, palette, { algo = 'floyd', serpentine = true, strength = 1, linear = false } = {}) {
  const k = KERNELS[algo] || KERNELS.floyd;
  const conv = linear ? (b) => toLinear(b / 255) : (b) => b / 255;
  const pal = palette.map((c) => c.map(conv));
  const buf = new Float32Array(w * h * 3);
  for (let i = 0, j = 0; i < w * h; i++, j += 3) {
    buf[j] = conv(rgba[i * 4]);
    buf[j + 1] = conv(rgba[i * 4 + 1]);
    buf[j + 2] = conv(rgba[i * 4 + 2]);
  }
  const out = new Uint8ClampedArray(w * h * 4);
  const taps = k.taps.map(([dx, dy, wt]) => [dx, dy, (wt / k.div) * strength]);

  for (let y = 0; y < h; y++) {
    const rev = serpentine && (y & 1);
    for (let n = 0; n < w; n++) {
      const x = rev ? w - 1 - n : n;
      const j = (y * w + x) * 3;
      const r = buf[j], g = buf[j + 1], b = buf[j + 2];
      let best = 0, bd = Infinity;
      for (let p = 0; p < pal.length; p++) {
        const dr = r - pal[p][0], dg = g - pal[p][1], db = b - pal[p][2];
        const d = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
        if (d < bd) { bd = d; best = p; }
      }
      const o = (y * w + x) * 4;
      out[o] = palette[best][0]; out[o + 1] = palette[best][1]; out[o + 2] = palette[best][2]; out[o + 3] = 255;
      const er = r - pal[best][0], eg = g - pal[best][1], eb = b - pal[best][2];
      for (const [dx, dy, f] of taps) {
        const nx = x + (rev ? -dx : dx), ny = y + dy;
        if (nx < 0 || nx >= w || ny >= h) continue;
        const q = (ny * w + nx) * 3;
        buf[q] += er * f; buf[q + 1] += eg * f; buf[q + 2] += eb * f;
      }
    }
  }
  return out;
}
