import { diffuse } from '../modes/diffusion-core.js';

self.onmessage = (e) => {
  const { id, kind, width, height, data, palette, opts } = e.data;
  const t0 = performance.now();
  const out = diffuse(data, width, height, palette, opts);
  self.postMessage({ id, kind, width, height, data: out, ms: performance.now() - t0 }, [out.buffer]);
};
