#version 300 es
// Vertical blur + sharpen + levels, brightness, contrast, gamma, invert.
precision highp float;
uniform sampler2D uSrc;
uniform sampler2D uBlurH;
uniform vec2 uSize;
uniform float uRadius;
uniform float uBrightness; // -1 .. 1
uniform float uContrast;   // -1 .. 1
uniform float uGamma;
uniform float uSharpen;    // 0 .. 2
uniform int uInvert;
uniform vec2 uLevels;
out vec4 o;

vec3 flat3(vec4 c) { return mix(vec3(1.0), c.rgb, c.a); }

void main() {
  vec2 p = gl_FragCoord.xy;
  vec2 uv = p / uSize;
  vec3 c;
  if (uRadius < 0.25) {
    c = flat3(texture(uBlurH, uv));
  } else {
    float sigma = uRadius * 0.5;
    vec4 acc = vec4(0.0);
    float wsum = 0.0;
    for (int i = -10; i <= 10; i++) {
      float d = float(i) * uRadius / 10.0;
      float w = exp(-0.5 * (d / sigma) * (d / sigma));
      acc += texture(uBlurH, (p + vec2(0.0, d)) / uSize) * w;
      wsum += w;
    }
    c = flat3(acc / wsum);
  }
  if (uSharpen > 0.0) {
    vec2 px = 1.0 / uSize;
    vec3 s = flat3(texture(uSrc, uv));
    vec3 n = (flat3(texture(uSrc, uv + vec2(px.x, 0.0))) + flat3(texture(uSrc, uv - vec2(px.x, 0.0))) +
              flat3(texture(uSrc, uv + vec2(0.0, px.y))) + flat3(texture(uSrc, uv - vec2(0.0, px.y)))) * 0.25;
    c += uSharpen * (s - n) * 2.0;
  }
  c = (c - uLevels.x) / max(uLevels.y - uLevels.x, 1e-3);
  c += uBrightness;
  float k = uContrast >= 0.0 ? 1.0 / (1.0 - uContrast * 0.95) : 1.0 + uContrast;
  c = (c - 0.5) * k + 0.5;
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / uGamma));
  if (uInvert == 1) c = 1.0 - c;
  o = vec4(c, 1.0);
}
