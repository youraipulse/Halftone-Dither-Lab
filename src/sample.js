// Neutral generated sample shown on first launch, so the canvas is never blank.

export function makeSample(w = 1600, h = 1067) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');

  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#29374f');
  bg.addColorStop(0.62, '#b9a891');
  bg.addColorStop(1, '#e9e0d1');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);

  // floor shadows
  g.filter = 'blur(28px)';
  g.fillStyle = 'rgba(20, 16, 12, 0.55)';
  g.beginPath(); g.ellipse(w * 0.42, h * 0.86, 330, 46, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(w * 0.75, h * 0.87, 170, 26, 0, 0, Math.PI * 2); g.fill();
  g.filter = 'none';

  const sphere = (x, y, r, light, mid, dark) => {
    const s = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r);
    s.addColorStop(0, light);
    s.addColorStop(0.45, mid);
    s.addColorStop(1, dark);
    g.fillStyle = s;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  };
  sphere(w * 0.42, h * 0.53, 340, '#fff3e4', '#e8794a', '#3a1409');
  sphere(w * 0.75, h * 0.72, 165, '#f1fbff', '#4fa3b8', '#0b2830');

  // tonal ramp along the bottom edge
  const ramp = g.createLinearGradient(0, 0, w, 0);
  ramp.addColorStop(0, '#000');
  ramp.addColorStop(1, '#fff');
  g.fillStyle = ramp;
  g.fillRect(0, h - 44, w, 44);
  return c;
}
