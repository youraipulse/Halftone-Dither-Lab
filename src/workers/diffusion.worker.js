import { diffuse } from '../modes/diffusion-core.js';

self.onmessage = (e) => {
  const { id, g, kind, width, height, data, palette, opts } = e.data;
  const t0 = performance.now();
  const out = diffuse(data, width, height, palette, opts);
  // Echo the generation: the page uses it to know the full-size pass for the latest change is done.
  self.postMessage({ id, g, kind, width, height, data: out, ms: performance.now() - t0 }, [out.buffer]);
};
