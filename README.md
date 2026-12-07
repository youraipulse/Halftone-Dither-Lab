# Halftone & Dither Lab

Turn any image into halftone, dither or ASCII art right in your browser. Drop in a picture, move a slider, download the result.

Everything runs on your machine. There is no server, no account, no analytics and no network requests: your image never leaves the browser.

Made by **AI Pulse**.

![Error diffusion with the CGA palette](docs/images/diffusion-v2.png)

## Screenshots

| Halftone, CMYK misprint | Compare with the original |
| --- | --- |
| ![Halftone CMYK](docs/images/halftone-v2.png) | ![Compare split](docs/images/compare-v2.png) |
| **Ordered dither, CGA palette** | **ASCII, Terminal preset** |
| ![Ordered dither](docs/images/ordered-v2.png) | ![ASCII](docs/images/ascii-v2.png) |
| **Error diffusion, Atkinson 1-bit** | **Export options** |
| ![Bitmap poster](docs/images/bitmap-poster-v2.png) | ![Export options](docs/images/export-v2.png) |

## Features

**Four modes**

- **Error diffusion**: Floyd-Steinberg, Atkinson, Stucki, Sierra Lite and Jarvis, with serpentine scan, diffusion strength and pixel scale. Runs in a Web Worker: a fast preview while you drag, then a full-size pass when you stop.
- **Ordered dither**: Bayer 2×2, 4×4, 8×8 and blue noise, with threshold bias and pixel scale. Real time on the GPU.
- **Halftone**: circle, square, diamond, line and cross dots, with cell size, angle, dot gain and edge softness. Mono, duotone and CMYK-style colour with a registration offset for the misprinted look. Real time on the GPU.
- **ASCII**: classic, blocks, dots, numbers or your own characters, in one ink colour, the original colours or a palette.

**Palettes**: 1-bit, 2-bit grey, Game Boy, two CGA sets, or a custom palette of 2 to 8 colours. Colour matching in sRGB or linear space.

**Adjustments before every mode**: brightness, contrast, gamma, blur, sharpen, invert and auto levels.

**Workflow**

- 16 presets, four per mode, each with a live thumbnail of your image.
- A draggable split to compare with the original, or the eye button (or hold Space) to see the original.
- Zoom and pan, undo and redo (50 steps), and a reset for every section.
- Open images by file picker, drag and drop, or paste.

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| Space (hold) | Show the original |
| F | Fit to window |
| 1 | Zoom to 100% |
| Ctrl Z | Undo |
| Ctrl Shift Z or Ctrl Y | Redo |
| Double-click a slider | Reset it |
| Esc | Close popovers |

## Getting started

You need [Node.js](https://nodejs.org/) 18 or newer.

```bash
npm install
npm run dev
```

Open the local URL that Vite prints (for example `http://localhost:5173`).

Other commands:

| Command | What it does |
| --- | --- |
| `npm run build` | Production build in `dist/` |
| `npm run build:standalone` | One self-contained file, `dist/halftone-dither-lab.html`, that opens straight from disk with no server |
| `npm run test` | Unit tests for the dither matrices and diffusion kernels |

## Input

PNG, JPEG, WebP and GIF (first frame). Photo orientation from EXIF is respected. Images longer than 4096 px are scaled down for processing, and the tool tells you when that happens. On first launch a generated sample image is shown, so the canvas is never empty.

## Export

| Format | Modes | Options |
| --- | --- | --- |
| PNG | All | Scale 1×, 2×, 4×. The longest edge is capped at 8192 px, and the tool says so when it caps. |
| JPEG | All | Scale and quality |
| TXT | ASCII | The character grid as plain text |
| Palette | All | The colours in use, copied as a hex list or downloaded as a `.gpl` (GIMP palette) |

## Known limitations

- Error diffusion is not real time at full size. You see a fast preview while dragging, then it refines when you stop.
- No vector SVG export yet, and no PNG with a transparent background.
- ASCII uses your system's monospace font, so letter shapes depend on the font your system provides.
- Real-time modes need WebGL2. Current Chrome, Edge, Firefox and Safari all support it.

## Credits and licences

- Code: MIT, see [LICENSE](LICENSE).
- [DM Sans](https://github.com/googlefonts/dm-fonts) by The DM Sans Project Authors, SIL Open Font License 1.1. A Latin subset is bundled in `src/fonts/`, with the licence in [src/fonts/OFL.txt](src/fonts/OFL.txt).
- The blue-noise matrix and the sample image are generated in code. The app itself bundles no third-party images.
- The screenshots show third-party logos only to demonstrate the tool. All trademarks belong to their owners, and this project is not affiliated with or endorsed by them.
- Built with [Vite](https://vitejs.dev/) (MIT), used for development only.
