// Ordered-dither threshold matrices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bayer, normalize, blueNoise, matrixValues } from '../src/modes/bayer.js';

test('bayer 2x2 is the classic matrix', () => {
  assert.deepEqual(bayer(2), [0, 2, 3, 1]);
});

for (const n of [2, 4, 8]) {
  test(`bayer ${n}x${n} holds every rank exactly once`, () => {
    const m = bayer(n);
    assert.equal(m.length, n * n);
    assert.deepEqual([...m].sort((a, b) => a - b), Array.from({ length: n * n }, (_, i) => i));
  });
}

test('normalize maps ranks into (0, 1), evenly spaced', () => {
  const t = normalize([0, 1, 2, 3]);
  assert.deepEqual([...t], [0.125, 0.375, 0.625, 0.875]);
});

test('blue noise is a permutation and is deterministic', () => {
  const a = blueNoise(16), b = blueNoise(16);
  assert.deepEqual(a, b);
  assert.deepEqual([...a].sort((x, y) => x - y), Array.from({ length: 256 }, (_, i) => i));
});

test('blue noise has no large clumps: the darkest 10% are spread out', () => {
  const N = 32, r = blueNoise(N);
  const pts = [];
  r.forEach((v, i) => { if (v < N * N * 0.1) pts.push([i % N, (i / N) | 0]); });
  let minD = Infinity;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      let dx = Math.abs(pts[i][0] - pts[j][0]), dy = Math.abs(pts[i][1] - pts[j][1]);
      dx = Math.min(dx, N - dx); dy = Math.min(dy, N - dy);
      minD = Math.min(minD, Math.hypot(dx, dy));
    }
  }
  assert.ok(minD >= 1.4, `closest pair ${minD}`);
});

test('matrixValues returns cached values with the right size', () => {
  const a = matrixValues('bayer8');
  assert.equal(a.n, 8);
  assert.equal(a.values.length, 64);
  assert.equal(matrixValues('bayer8'), a);
  assert.equal(matrixValues('blue').n, 64);
});
