// WebGL2 setup: source texture, adjustment passes, mode passes.
import blurSrc from './shaders/blur.frag?raw';
import adjustSrc from './shaders/adjust.frag?raw';
import halftoneSrc from './shaders/halftone.frag?raw';
import orderedSrc from './shaders/ordered.frag?raw';
import { hexToRgb } from '../modes/diffusion-core.js';

const VERT = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const SHAPES = { circle: 0, square: 1, diamond: 2, line: 3, cross: 4 };
const COLOR_MODES = { mono: 0, duotone: 1, cmyk: 2 };
const rgb01 = (hex) => hexToRgb(hex).map((v) => v / 255);

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.matrices = new Map();
    this.init();
  }

  init() {
    const gl = this.canvas.getContext('webgl2', {
      preserveDrawingBuffer: true, antialias: false, premultipliedAlpha: false,
    });
    if (!gl) throw new Error('webgl2');
    this.gl = gl;
    this.maxSize = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_VIEWPORT_DIMS)[0]);
    this.progs = {
      blur: this.program(blurSrc),
      adjust: this.program(adjustSrc),
      halftone: this.program(halftoneSrc),
      ordered: this.program(orderedSrc),
    };
    this.vao = gl.createVertexArray();
    this.matrices.clear();
    this.tex = null;
  }

  program(fragSrc) {
    const gl = this.gl;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fragSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const locs = new Map();
    return { p, u: (name) => { if (!locs.has(name)) locs.set(name, gl.getUniformLocation(p, name)); return locs.get(name); } };
  }

  makeTex(w, h, mip = false) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  fbo(tex) {
    const gl = this.gl;
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return f;
  }

  freeImage() {
    const gl = this.gl;
    if (!this.tex) return;
    for (const t of Object.values(this.tex)) gl.deleteTexture(t);
    for (const f of Object.values(this.fbos)) gl.deleteFramebuffer(f);
    this.tex = null;
  }

  setImage(bitmap) {
    const gl = this.gl;
    this.freeImage();
    const w = bitmap.width, h = bitmap.height;
    this.w = w; this.h = h;
    const src = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const blurH = this.makeTex(w, h);
    const adj = this.makeTex(w, h, true);
    this.tex = { src, blurH, adj };
    this.fbos = { blurH: this.fbo(blurH), adj: this.fbo(adj) };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  draw(prog, target, w, h) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, w, h);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  bindTex(prog, name, tex, unit) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(prog.u(name), unit);
  }

  /** Runs blur + adjustments into the mipmapped `adj` texture. */
  runAdjust(a, levels) {
    const gl = this.gl;
    const { w, h } = this;
    let pr = this.progs.blur;
    gl.useProgram(pr.p);
    this.bindTex(pr, 'uTex', this.tex.src, 0);
    gl.uniform2f(pr.u('uSize'), w, h);
    gl.uniform1f(pr.u('uRadius'), a.blur);
    this.draw(pr, this.fbos.blurH, w, h);

    pr = this.progs.adjust;
    gl.useProgram(pr.p);
    this.bindTex(pr, 'uSrc', this.tex.src, 0);
    this.bindTex(pr, 'uBlurH', this.tex.blurH, 1);
    gl.uniform2f(pr.u('uSize'), w, h);
    gl.uniform1f(pr.u('uRadius'), a.blur);
    gl.uniform1f(pr.u('uBrightness'), a.brightness / 200);
    gl.uniform1f(pr.u('uContrast'), a.contrast / 100);
    gl.uniform1f(pr.u('uGamma'), a.gamma);
    gl.uniform1f(pr.u('uSharpen'), a.sharpen / 100);
    gl.uniform1i(pr.u('uInvert'), a.invert ? 1 : 0);
    gl.uniform2f(pr.u('uLevels'), a.autoLevels ? levels[0] : 0, a.autoLevels ? levels[1] : 1);
    this.draw(pr, this.fbos.adj, w, h);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.adj);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  setMatrix(key, values, n) {
    if (this.matrices.has(key)) return;
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const bytes = Uint8Array.from(values, (v) => Math.round(v * 255));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, n, n, 0, gl.RED, gl.UNSIGNED_BYTE, bytes);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.matrices.set(key, { t, n });
  }

  /** Sizes the canvas for the whole output, or for one tile of it when exporting large. */
  size(scale, tile) {
    const cw = tile ? tile.w : Math.round(this.w * scale), ch = tile ? tile.h : Math.round(this.h * scale);
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw; this.canvas.height = ch;
    }
    return [cw, ch];
  }

  renderHalftone(s, scale = 1, tile = null) {
    const gl = this.gl;
    const [cw, ch] = this.size(scale, tile);
    const pr = this.progs.halftone;
    gl.useProgram(pr.p);
    this.bindTex(pr, 'uTex', this.tex.adj, 0);
    gl.uniform2f(pr.u('uSize'), this.w, this.h);
    gl.uniform2f(pr.u('uOutSize'), cw, ch);
    gl.uniform2f(pr.u('uOrigin'), tile ? tile.x : 0, tile ? tile.y : 0);
    gl.uniform1f(pr.u('uScale'), scale);
    gl.uniform1f(pr.u('uCell'), s.cell);
    gl.uniform1f(pr.u('uAngle'), (s.angle * Math.PI) / 180);
    gl.uniform1f(pr.u('uGain'), s.gain / 100);
    gl.uniform1f(pr.u('uSoft'), s.softness / 100);
    gl.uniform1i(pr.u('uShape'), SHAPES[s.shape]);
    gl.uniform1i(pr.u('uColorMode'), COLOR_MODES[s.color]);
    gl.uniform3fv(pr.u('uPaper'), rgb01(s.paper));
    gl.uniform3fv(pr.u('uInk'), rgb01(s.ink));
    gl.uniform3fv(pr.u('uInk2'), rgb01(s.ink2));
    gl.uniform1f(pr.u('uReg'), s.reg);
    this.draw(pr, null, cw, ch);
  }

  renderOrdered(s, colors, matrixKey, scale = 1, tile = null) {
    const gl = this.gl;
    const [cw, ch] = this.size(scale, tile);
    const pr = this.progs.ordered;
    const m = this.matrices.get(matrixKey);
    gl.useProgram(pr.p);
    this.bindTex(pr, 'uTex', this.tex.adj, 0);
    this.bindTex(pr, 'uMatrix', m.t, 1);
    gl.uniform1i(pr.u('uMatN'), m.n);
    gl.uniform2f(pr.u('uSize'), this.w, this.h);
    gl.uniform2f(pr.u('uOutSize'), cw, ch);
    gl.uniform2f(pr.u('uOrigin'), tile ? tile.x : 0, tile ? tile.y : 0);
    gl.uniform1f(pr.u('uScale'), scale);
    gl.uniform1f(pr.u('uPix'), s.scale);
    gl.uniform1f(pr.u('uBias'), s.bias / 100);
    const pal = new Float32Array(24);
    colors.slice(0, 8).forEach((c, i) => pal.set(rgb01(c), i * 3));
    gl.uniform3fv(pr.u('uPal'), pal);
    gl.uniform1i(pr.u('uPalN'), Math.min(colors.length, 8));
    gl.uniform1i(pr.u('uLinear'), s.linear ? 1 : 0);
    this.draw(pr, null, cw, ch);
  }

  /** Adjusted image as RGBA bytes, top row first. */
  readAdjusted() {
    const gl = this.gl;
    const out = new Uint8ClampedArray(this.w * this.h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbos.adj);
    gl.readPixels(0, 0, this.w, this.h, gl.RGBA, gl.UNSIGNED_BYTE, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return out;
  }
}
