// Builds one self-contained HTML file (CSS, JS and the worker inlined) that opens by
// double-click, with no server and no internet:  dist/halftone-dither-lab.html
import { build } from 'vite';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

await build({ root, base: './', logLevel: 'warn', build: { outDir: dist, emptyOutDir: true, assetsInlineLimit: 200_000, modulePreload: { polyfill: false } } });

const assetsDir = join(dist, 'assets');
const files = readdirSync(assetsDir);
const js = files.filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(assetsDir, f), 'utf8')).join('\n');
const css = files.filter((f) => f.endsWith('.css')).map((f) => readFileSync(join(assetsDir, f), 'utf8')).join('\n');

const html = readFileSync(join(dist, 'index.html'), 'utf8')
  .replace(/<script type="module"[^>]*src="[^"]+"[^>]*><\/script>\s*/g, '')
  .replace(/<link rel="stylesheet"[^>]*href="\.\/assets\/[^"]+"[^>]*>\s*/g, '');

const style = `<style>\n${css}\n</style>`;
const script = `<script type="module">\n${js.replace(/<\/script/gi, '<\\/script')}\n</script>`;
// function replacers: the bundle may contain "$&"-like sequences
const out = html
  .replace('</head>', () => `${style}\n</head>`)
  .replace('</body>', () => `${script}\n</body>`);

const path = join(dist, 'halftone-dither-lab.html');
writeFileSync(path, out);
console.log(`dist/halftone-dither-lab.html  ${(statSync(path).size / 1e3).toFixed(0)} KB`);
