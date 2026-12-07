#version 300 es
// Horizontal Gaussian blur pass (the vertical pass lives in adjust.frag).
precision highp float;
uniform sampler2D uTex;
uniform vec2 uSize;
uniform float uRadius;
out vec4 o;

void main() {
  vec2 p = gl_FragCoord.xy;
  if (uRadius < 0.25) { o = texture(uTex, p / uSize); return; }
  float sigma = uRadius * 0.5;
  vec4 acc = vec4(0.0);
  float wsum = 0.0;
  for (int i = -10; i <= 10; i++) {
    float d = float(i) * uRadius / 10.0;
    float w = exp(-0.5 * (d / sigma) * (d / sigma));
    acc += texture(uTex, (p + vec2(d, 0.0)) / uSize) * w;
    wsum += w;
  }
  o = acc / wsum;
}
