#version 300 es
// Ordered dither: Bayer or blue-noise threshold, then nearest palette colour.
precision highp float;
uniform sampler2D uTex;
uniform sampler2D uMatrix;  // R8 thresholds
uniform int uMatN;
uniform vec2 uSize;
uniform vec2 uOutSize;    // size of the area being drawn (a tile when exporting)
uniform vec2 uOrigin;     // top-left of that area in output px (0, 0 unless tiling)
uniform float uScale;
uniform float uPix;
uniform float uBias;
uniform vec3 uPal[8];
uniform int uPalN;
uniform int uLinear;
out vec4 o;

vec3 lin(vec3 c) { return uLinear == 1 ? pow(c, vec3(2.2)) : c; }

void main() {
  vec2 p = (uOrigin + vec2(gl_FragCoord.x, uOutSize.y - gl_FragCoord.y)) / uScale;
  vec2 cell = floor(p / uPix);
  vec2 center = (cell + 0.5) * uPix;
  vec3 c = textureLod(uTex, clamp(center, vec2(0.5), uSize - 0.5) / uSize, log2(max(uPix, 1.0))).rgb;
  ivec2 mi = ivec2(mod(cell, float(uMatN)));
  float t = texelFetch(uMatrix, mi, 0).r;
  float spread = 1.0 / float(max(uPalN - 1, 1));
  vec3 v = lin(c + (t - 0.5) * spread + uBias);
  int best = 0;
  float bd = 1e9;
  for (int i = 0; i < 8; i++) {
    if (i >= uPalN) break;
    vec3 d = v - lin(uPal[i]);
    float dist = dot(d * d, vec3(0.3, 0.59, 0.11));
    if (dist < bd) { bd = dist; best = i; }
  }
  o = vec4(uPal[best], 1.0);
}
