// Dot-matrix wordmark: a 5×7 bitmap font drawn as round SVG dots (halftone-style).

const GLYPHS = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  '&': ['.##..', '#..#.', '#.#..', '.#...', '#.#.#', '#..#.', '.##.#'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
};

/** Returns an SVG string. `accent` marks characters drawn in the accent colour. */
export function dotMatrix(lines, { pitch = 4, radius = 0.36, accent = '&' } = {}) {
  const cols = Math.max(...lines.map((l) => l.length)) * 6 - 1;
  const w = cols * pitch, h = (lines.length * 8 - 1) * pitch;
  let dots = '';
  lines.forEach((line, li) => {
    [...line].forEach((ch, ci) => {
      const g = GLYPHS[ch] || GLYPHS[' '];
      const cls = accent.includes(ch) ? ' class="acc"' : '';
      g.forEach((row, ry) => {
        [...row].forEach((v, rx) => {
          if (v !== '#') return;
          const x = (ci * 6 + rx + 0.5) * pitch, y = (li * 8 + ry + 0.5) * pitch;
          dots += `<circle${cls} cx="${x}" cy="${y}" r="${pitch * radius}"/>`;
        });
      });
    });
  });
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">${dots}</svg>`;
}
