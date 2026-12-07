// Error-diffusion dithering.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffuse, KERNELS, hexToRgb } from '../src/modes/diffusion-core.js';

const BW = [[0, 0, 0], [255, 255, 255]];
const flat = (w, h, v) => {
  const a = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) a.set([v, v, v, 255], i * 4);
  return a;
};
const whiteShare = (out) => {
  let n = 0;
  for (let i = 0; i < out.length; i += 4) if (out[i] === 255) n++;
  return n / (out.length / 4);
};

test('hexToRgb', () => {
  assert.deepEqual(hexToRgb('#e8452c'), [232, 69, 44]);
  assert.deepEqual(hexToRgb('#000000'), [0, 0, 0]);
});

test('every kernel spreads the whole error, except Atkinson (6/8 by design)', () => {
  for (const [name, k] of Object.entries(KERNELS)) {
    const sum = k.taps.reduce((s, t) => s + t[2], 0);
    assert.equal(sum, name === 'atkinson' ? 6 : k.div, name);
  }
});

for (const algo of Object.keys(KERNELS)) {
  test(`${algo}: output uses only palette colours and is opaque`, () => {
    const out = diffuse(flat(40, 30, 100), 40, 30, BW, { algo });
    for (let i = 0; i < out.length; i += 4) {
      assert.ok(out[i] === 0 || out[i] === 255);
      assert.equal(out[i + 3], 255);
    }
  });
}

test('50% grey dithers to about half white (Floyd-Steinberg)', () => {
  const share = whiteShare(diffuse(flat(64, 64, 128), 64, 64, BW, { algo: 'floyd' }));
  assert.ok(Math.abs(share - 0.5) < 0.03, `white share ${share}`);
});

test('Atkinson drops part of the error, so mid grey stays lighter or equal', () => {
  const share = whiteShare(diffuse(flat(64, 64, 128), 64, 64, BW, { algo: 'atkinson' }));
  assert.ok(share > 0.4 && share < 0.7, `white share ${share}`);
});

test('strength 0 is plain thresholding', () => {
  assert.equal(whiteShare(diffuse(flat(20, 20, 140), 20, 20, BW, { strength: 0 })), 1);
  assert.equal(whiteShare(diffuse(flat(20, 20, 110), 20, 20, BW, { strength: 0 })), 0);
});

test('pure black and white stay as they are', () => {
  assert.equal(whiteShare(diffuse(flat(16, 16, 0), 16, 16, BW)), 0);
  assert.equal(whiteShare(diffuse(flat(16, 16, 255), 16, 16, BW)), 1);
});

test('1 x 1 image and single-colour palette do not crash', () => {
  assert.equal(diffuse(flat(1, 1, 90), 1, 1, BW).length, 4);
  const out = diffuse(flat(8, 8, 90), 8, 8, [[10, 20, 30]]);
  assert.deepEqual([...out.slice(0, 4)], [10, 20, 30, 255]);
});
