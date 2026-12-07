// Ordered-dither threshold matrices.

/** Bayer matrix of size n (power of two). Values are ranks 0 .. n*n-1, row-major. */
export function bayer(n) {
  let m = [0];
  let size = 1;
  while (size < n) {
    const next = new Array(size * 2 * size * 2);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const v = m[y * size + x] * 4;
        const w = size * 2;
        next[y * w + x] = v;
        next[y * w + x + size] = v + 2;
        next[(y + size) * w + x] = v + 3;
        next[(y + size) * w + x + size] = v + 1;
      }
    }
    m = next;
    size *= 2;
  }
  return m;
}

/** Thresholds in 0..1 from a rank matrix: (rank + 0.5) / count. */
export function normalize(ranks) {
  const n = ranks.length;
  return Float32Array.from(ranks, (r) => (r + 0.5) / n);
}

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Blue-noise rank matrix (N x N) from a void-and-cluster approximation.
 * Generated procedurally, so no texture file is bundled.
 */
export function blueNoise(N = 64, sigma = 1.5, seed = 7) {
  const n = N * N;
  const kernel = new Float32Array(n);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = Math.min(x, N - x), dy = Math.min(y, N - y);
      kernel[y * N + x] = Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma));
    }
  }
  let bin = new Uint8Array(n);
  let energy = new Float32Array(n);
  const toggle = (i, on) => {
    bin[i] = on ? 1 : 0;
    const ix = i % N, iy = (i / N) | 0, s = on ? 1 : -1;
    for (let y = 0; y < N; y++) {
      const ky = ((y - iy + N) % N) * N;
      for (let x = 0; x < N; x++) energy[y * N + x] += s * kernel[ky + ((x - ix + N) % N)];
    }
  };
  const tightest = () => {
    let best = -1, e = -Infinity;
    for (let i = 0; i < n; i++) if (bin[i] && energy[i] > e) { e = energy[i]; best = i; }
    return best;
  };
  const largestVoid = () => {
    let best = -1, e = Infinity;
    for (let i = 0; i < n; i++) if (!bin[i] && energy[i] < e) { e = energy[i]; best = i; }
    return best;
  };

  const rnd = mulberry32(seed);
  const ones = Math.floor(n * 0.1);
  let placed = 0;
  while (placed < ones) {
    const i = Math.floor(rnd() * n);
    if (!bin[i]) { toggle(i, true); placed++; }
  }
  for (let guard = 0; guard < n; guard++) {
    const c = tightest();
    toggle(c, false);
    const v = largestVoid();
    if (v === c) { toggle(c, true); break; }
    toggle(v, true);
  }

  const rank = new Int32Array(n);
  const bin0 = bin.slice(), energy0 = energy.slice();
  for (let r = ones - 1; r >= 0; r--) {
    const c = tightest();
    toggle(c, false);
    rank[c] = r;
  }
  bin = bin0; energy = energy0;
  for (let r = ones; r < n; r++) {
    const v = largestVoid();
    toggle(v, true);
    rank[v] = r;
  }
  return Array.from(rank);
}

const cache = new Map();
/** Threshold values for a matrix key: bayer2, bayer4, bayer8 or blue. Cached. */
export function matrixValues(key) {
  if (!cache.has(key)) {
    const n = key === 'blue' ? 64 : Number(key.slice(5));
    cache.set(key, { values: normalize(key === 'blue' ? blueNoise(n) : bayer(n)), n });
  }
  return cache.get(key);
}
