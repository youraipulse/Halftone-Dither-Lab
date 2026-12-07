#version 300 es
// Amplitude-modulated halftone: one dot per rotated cell, sized by the cell's ink amount.
precision highp float;
uniform sampler2D uTex;   // adjusted image, mipmapped
uniform vec2 uSize;       // image size in px
uniform vec2 uOutSize;    // size of the area being drawn (a tile when exporting)
uniform vec2 uOrigin;     // top-left of that area in output px (0, 0 unless tiling)
uniform float uScale;     // export scale
uniform float uCell;
uniform float uAngle;     // radians
uniform float uGain;      // 0 .. 1
uniform float uSoft;      // 0 .. 1
uniform int uShape;       // 0 circle, 1 square, 2 diamond, 3 line, 4 cross
uniform int uColorMode;   // 0 mono, 1 duotone, 2 cmyk
uniform vec3 uPaper;
uniform vec3 uInk;
uniform vec3 uInk2;
uniform float uReg;
out vec4 o;

const float PI = 3.14159265;

vec3 srcAt(vec2 ip) {
  vec2 uv = clamp(ip, vec2(0.5), uSize - 0.5) / uSize;
  return textureLod(uTex, uv, log2(max(uCell * 0.6, 1.0))).rgb;
}

float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

// ch: 0 darkness, 1 C, 2 M, 3 Y, 4 K, 5 duotone shadows, 6 duotone body
float inkFor(vec3 c, int ch) {
  if (ch == 0) return 1.0 - lum(c);
  if (ch == 5) return pow(1.0 - lum(c), 1.7);
  if (ch == 6) return (1.0 - lum(c)) * 0.85;
  float k = 1.0 - max(c.r, max(c.g, c.b));
  if (ch == 4) return k;
  float d = max(1.0 - k, 1e-4);
  if (ch == 1) return (1.0 - c.r - k) / d;
  if (ch == 2) return (1.0 - c.g - k) / d;
  return (1.0 - c.b - k) / d;
}

float gain(float a) { return 1.0 - pow(1.0 - clamp(a, 0.0, 1.0), 1.0 + uGain * 2.0); }

float shapeCov(vec2 l, float a, float aa) {
  if (a < 0.002) return 0.0;
  float d, r;
  if (uShape == 0) { d = length(l); r = sqrt(a / PI); }
  else if (uShape == 1) { d = max(abs(l.x), abs(l.y)); r = 0.5 * sqrt(a); }
  else if (uShape == 2) { d = abs(l.x) + abs(l.y); r = sqrt(a * 0.5); }
  else if (uShape == 3) { if (abs(l.x) > 0.5) return 0.0; d = abs(l.y); r = 0.5 * a; }
  else {
    if (max(abs(l.x), abs(l.y)) > 0.5) return 0.0;
    d = min(abs(l.x), abs(l.y)); r = 0.5 * (1.0 - sqrt(1.0 - a));
  }
  return (1.0 - smoothstep(r - aa, r + aa, d)) * clamp(r / aa, 0.0, 1.0);
}

float layer(vec2 p, float ang, vec2 off, int ch) {
  float cs = cos(ang), sn = sin(ang);
  vec2 v = p - off;
  vec2 q = vec2(cs * v.x + sn * v.y, -sn * v.x + cs * v.y) / uCell;
  vec2 id = floor(q);
  float aa = (0.7 / uScale + uSoft * uCell * 0.35) / uCell;
  float cov = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 c = id + vec2(float(i), float(j)) + 0.5;
      vec2 cp = c * uCell;
      vec2 ip = vec2(cs * cp.x - sn * cp.y, sn * cp.x + cs * cp.y) + off;
      float a = gain(inkFor(srcAt(ip), ch));
      cov = max(cov, shapeCov(q - c, a, aa));
    }
  }
  return cov;
}

void main() {
  vec2 p = (uOrigin + vec2(gl_FragCoord.x, uOutSize.y - gl_FragCoord.y)) / uScale;
  vec3 col;
  if (uColorMode == 0) {
    col = mix(uPaper, uInk, layer(p, uAngle, vec2(0.0), 0));
  } else if (uColorMode == 1) {
    float a = layer(p, uAngle + PI / 6.0, vec2(0.0), 6);
    float b = layer(p, uAngle, vec2(0.0), 5);
    col = uPaper * mix(vec3(1.0), uInk2, a) * mix(vec3(1.0), uInk, b);
  } else {
    float base = uAngle - PI / 4.0;
    float r = uReg;
    float c = layer(p, base + radians(15.0), vec2(r, 0.0), 1);
    float m = layer(p, base + radians(75.0), vec2(-r * 0.6, r * 0.8), 2);
    float y = layer(p, base, vec2(r * 0.3, -r), 3);
    float k = layer(p, base + radians(45.0), vec2(0.0), 4);
    col = uPaper
      * mix(vec3(1.0), vec3(0.0, 0.63, 0.89), c)
      * mix(vec3(1.0), vec3(0.89, 0.0, 0.48), m)
      * mix(vec3(1.0), vec3(1.0, 0.92, 0.0), y)
      * mix(vec3(1.0), vec3(0.12, 0.12, 0.13), k);
  }
  o = vec4(col, 1.0);
}
