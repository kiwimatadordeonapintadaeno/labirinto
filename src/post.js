// Filtro de tela: a cena é desenhada numa textura e passa por este shader
// (tom, cor, contorno pela profundidade, retícula, hachura, papel, granulado...).
import * as THREE from 'three';

export const POST_DEFAULTS = {
  exposure: 1.15, contrast: 1, bright: 0, sat: 1, mode: 0, poster: 0, pixel: 1,
  edge: 0, edgeColor: 0x000000, edgeDepth: 0.06, edgeTint: 0, halftone: 0, hatch: 0,
  paper: 0, grain: 0, vignette: 0.55, scan: 0, bloom: 0, aberr: 0, wobble: 0, scratch: 0, tint: 0xffffff, keepRed: 0, cocoon: 0,
  duoA: 0x000000, duoB: 0xffffff, // mode 4: duas cores (sombra -> luz)
};

const frag = /* glsl */ `
#include <packing>
uniform sampler2D tColor, tDepth;
uniform vec2 res;
uniform float near, far, time;
uniform float exposure, contrast, bright, sat, poster, pixel, edge, edgeDepth, edgeTint, halftone, hatch, paper, grain, vignette, scan, bloom, aberr, wobble, scratch, keepRed, cocoon;
uniform int mode;
uniform vec3 edgeColor, tint, duoA, duoB;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return 0.5 * vnoise(p) + 0.25 * vnoise(p * 2.1) + 0.125 * vnoise(p * 4.3) + 0.0625 * vnoise(p * 8.7); }
vec3 aces(vec3 x) { x *= exposure * 0.6; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
vec3 toScreen(vec3 c) { return pow(aces(c), vec3(1.0 / 2.2)); }
float depthAt(vec2 uv) { return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, near, far); }
vec3 sampleC(vec2 uv) {
  if (aberr > 0.0) {
    vec2 d = (uv - 0.5) * aberr / res.x * 2.0;
    return vec3(toScreen(texture2D(tColor, uv + d).rgb).r, toScreen(texture2D(tColor, uv).rgb).g, toScreen(texture2D(tColor, uv - d).rgb).b);
  }
  return toScreen(texture2D(tColor, uv).rgb);
}
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float hline(float v, float p, float w) { return smoothstep(0.0, w, abs(mod(v, p) - p * 0.5)); }

void main() {
  vec2 uv = vUv;
  vec2 fc = gl_FragCoord.xy;
  if (wobble > 0.0) uv += wobble * (vec2(fbm(uv * 9.0), fbm(uv * 9.0 + 7.3)) - 0.5) * 6.0 / res;
  if (pixel > 1.0) uv = (floor(uv * res / pixel) + 0.5) * pixel / res;
  vec3 c = sampleC(uv);
  if (bloom > 0.0) {
    vec3 b = vec3(0.0);
    for (int i = 0; i < 24; i++) {
      float a = float(i) * 2.399, r = 4.0 + float(i) * 1.6;
      b += max(toScreen(texture2D(tColor, uv + vec2(cos(a), sin(a)) * r / res).rgb) - 0.55, 0.0);
    }
    c += b / 24.0 * bloom * 2.5;
  }
  c = (c - 0.5) * contrast + 0.5 + bright;
  float l = lum(c);
  vec3 o = c;
  c = mix(vec3(l), c, sat);
  // vermelho forte não perde a cor (formigas no raio-x do monstro)
  float rd = keepRed * smoothstep(0.42, 0.62, o.r - max(o.g, o.b));
  c = mix(c, o * vec3(1.35, 0.6, 0.55), rd);
  if (poster > 0.0) c = floor(c * poster + 0.5) / poster;
  c = clamp(c, 0.0, 1.0);
  l = lum(c);
  if (mode == 1) c = vec3(l);
  else if (mode == 2) c = vec3(l * 1.07, l * 0.86, l * 0.62) + vec3(0.06, 0.03, 0.0);
  else if (mode == 4) c = mix(duoA, duoB, l);
  else if (mode == 3) {
    // térmico: azul frio -> roxo -> vermelho -> amarelo -> branco
    float t = clamp(l * 1.2, 0.0, 1.0);
    c = t < 0.25 ? mix(vec3(0.02, 0.02, 0.15), vec3(0.35, 0.0, 0.55), t / 0.25)
      : t < 0.5 ? mix(vec3(0.35, 0.0, 0.55), vec3(0.95, 0.1, 0.1), (t - 0.25) / 0.25)
      : t < 0.75 ? mix(vec3(0.95, 0.1, 0.1), vec3(1.0, 0.85, 0.1), (t - 0.5) / 0.25)
      : mix(vec3(1.0, 0.85, 0.1), vec3(1.0), (t - 0.75) / 0.25);
  }
  // retícula de HQ nas partes escuras
  if (halftone > 0.0) {
    vec2 p = mat2(0.707, -0.707, 0.707, 0.707) * fc / halftone;
    float r = sqrt(max(0.0, 0.85 - l)) * 0.75;
    float d = smoothstep(r, r - 0.1, length(fract(p) - 0.5));
    c = mix(c, c * 0.25, d);
  }
  // hachura a lápis
  if (hatch > 0.0) {
    float h = 1.0;
    if (l < 0.75) h *= hline(fc.x + fc.y, 9.0, 1.4);
    if (l < 0.5) h *= hline(fc.x - fc.y, 9.0, 1.4);
    if (l < 0.3) h *= hline(fc.x + fc.y + 4.5, 6.0, 1.2);
    if (l < 0.15) h *= hline(fc.y, 5.0, 1.1);
    float n = fbm(fc * 0.02);
    c = mix(c, vec3(mix(0.25, 0.97, h)) * vec3(1.0, 0.98, 0.94), hatch * (0.85 + n * 0.15));
  }
  // contorno pela profundidade
  if (edge > 0.0) {
    float w = 1.3;
    float d0 = depthAt(uv);
    float dx = abs(depthAt(uv + vec2(w, 0) / res) - d0) + abs(depthAt(uv - vec2(w, 0) / res) - d0);
    float dy = abs(depthAt(uv + vec2(0, w) / res) - d0) + abs(depthAt(uv - vec2(0, w) / res) - d0);
    float e = smoothstep(edgeDepth, edgeDepth * 2.5, (dx + dy) / max(d0, 0.5));
    vec3 ec = edgeTint > 0.0 ? c * (1.0 - edgeTint) : edgeColor;
    c = mix(c, ec, e * edge);
  }
  if (paper > 0.0) {
    float pn = fbm(fc * 0.012) * 0.6 + fbm(fc * 0.09) * 0.4;
    c *= mix(1.0, 0.82 + pn * 0.3, paper);
    c = mix(c, c + vec3(0.06, 0.05, 0.02), paper * 0.5);
  }
  if (scratch > 0.0) {
    float t = floor(time * 12.0);
    for (int i = 0; i < 3; i++) {
      float x = hash(vec2(t, float(i)));
      float on = step(0.4, hash(vec2(float(i), t + 3.0)));
      c = mix(c, vec3(0.95, 0.9, 0.8), on * scratch * (1.0 - smoothstep(0.0, 1.2 / res.x, abs(uv.x - x))) * 0.7);
    }
    c *= 0.94 + 0.06 * hash(vec2(t, 1.0));
  }
  if (scan > 0.0) c *= 1.0 - scan * (0.5 + 0.5 * sin(fc.y * 3.14159 * 0.5));
  if (grain > 0.0) c += (hash(fc + fract(time) * 100.0) - 0.5) * grain;
  vec2 q = vUv - 0.5;
  c *= mix(tint, vec3(1.0), rd);
  c *= 1.0 - vignette * smoothstep(0.35, 0.85, length(q * vec2(res.x / res.y, 1.0) * 0.8));
  // preso no casulo: cor de terra, fios de seda e barro fechando pelas bordas
  if (cocoon > 0.0) {
    vec2 sp = fc / max(res.y, 1.0) * 720.0;
    float rr = length(q * vec2(res.x / res.y, 1.0));
    float cl = lum(c);
    c = mix(c, vec3(cl) * vec3(1.0, 0.74, 0.47) + vec3(0.03, 0.015, 0.0), cocoon * 0.7);
    float wv = fbm(sp * 0.006 + vec2(time * 0.03, 0.0)) * 90.0;
    float f1 = (1.0 - hline(sp.x * 0.7 + sp.y * 1.3 + wv, 61.0, 1.6)) * smoothstep(0.48, 0.62, fbm(sp * 0.008 + 3.1));
    float f2 = (1.0 - hline(sp.x * 1.25 - sp.y * 0.55 + wv * 0.8, 83.0, 1.6)) * smoothstep(0.48, 0.62, fbm(sp * 0.008 + 9.7));
    float f3 = (1.0 - hline(sp.y + sp.x * 0.15 + wv * 1.4, 107.0, 1.3)) * smoothstep(0.5, 0.64, fbm(sp * 0.007 + 17.3));
    float silk = clamp(f1 + f2 + f3, 0.0, 1.0) * smoothstep(0.05, 0.5, rr + 0.15);
    c = mix(c, vec3(0.95, 0.9, 0.8), cocoon * 0.45 * silk);
    float dirt = fbm(sp * 0.01 + time * 0.04);
    float clump = fbm(sp * 0.045);
    float close = smoothstep(0.5 - cocoon * 0.38, 0.78 - cocoon * 0.3, rr + (dirt - 0.5) * 0.55);
    c = mix(c, vec3(0.2, 0.12, 0.06) * (0.45 + clump * 1.0), close * min(1.0, cocoon * 1.25));
    c *= 1.0 - cocoon * 0.18 * (0.5 + 0.5 * sin(time * 2.6));
    c += (hash(fc + fract(time) * 50.0) - 0.5) * 0.07 * cocoon;
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

export class Post {
  // low: altura fixa (em pixels) da imagem desenhada (0 = resolução nativa).
  // nearest=true amplia sem suavizar (só o retrô); sem nearest, reduzir a altura
  // é só economia de GPU, com imagem limpa.
  constructor(renderer, w, h, low = 0, opts = {}) {
    this.renderer = renderer;
    this.low = low;
    this.nearest = !!opts.nearest;
    this.samples = opts.samples ?? (low && this.nearest ? 0 : 4);
    this.w = w; this.h = h;
    const [rw, rh] = this.size(w, h);
    const filt = this.nearest ? THREE.NearestFilter : THREE.LinearFilter;
    this.rt = new THREE.WebGLRenderTarget(rw, rh, { type: THREE.HalfFloatType, minFilter: filt, magFilter: filt, samples: this.samples });
    this.rt.depthTexture = new THREE.DepthTexture(rw, rh);
    this.uniforms = {
      tColor: { value: this.rt.texture }, tDepth: { value: this.rt.depthTexture }, res: { value: new THREE.Vector2(w, h) },
      near: { value: 0.05 }, far: { value: 90 }, time: { value: 0 },
    };
    for (const [k, v] of Object.entries(POST_DEFAULTS)) this.uniforms[k] = { value: k === 'edgeColor' || k === 'tint' || k === 'duoA' || k === 'duoB' ? new THREE.Color(v) : v };
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: frag,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  size(w, h) {
    return this.low ? [Math.max(1, Math.round((this.low * w) / h)), this.low] : [w, h];
  }

  resize(w, h) {
    this.w = w; this.h = h;
    const [rw, rh] = this.size(w, h);
    this.rt.setSize(rw, rh);
    this.uniforms.res.value.set(w, h);
  }

  // troca resolução/filtro/AA sem recriar o alvo (qualidade muda no menu)
  setResolution(low = 0, nearest = false, samples = 4) {
    if (this.low === low && this.nearest === nearest && this.samples === samples) return;
    this.low = low;
    this.nearest = nearest;
    this.samples = samples;
    const filt = nearest ? THREE.NearestFilter : THREE.LinearFilter;
    this.rt.texture.minFilter = filt;
    this.rt.texture.magFilter = filt;
    this.rt.texture.needsUpdate = true;
    this.rt.samples = samples;
    this.resize(this.w, this.h);
    this.rt.dispose(); // força realocar com o novo samples/filtro no próximo uso
  }

  set(p) {
    const all = { ...POST_DEFAULTS, ...p };
    for (const [k, v] of Object.entries(all)) {
      if (!this.uniforms[k]) continue;
      if (k === 'edgeColor' || k === 'tint' || k === 'duoA' || k === 'duoB') this.uniforms[k].value.set(v);
      else this.uniforms[k].value = v;
    }
  }

  render(scene, camera, time = 0) {
    const r = this.renderer;
    this.uniforms.near.value = camera.near;
    this.uniforms.far.value = camera.far;
    this.uniforms.time.value = time;
    r.setRenderTarget(this.rt);
    r.render(scene, camera);
    r.setRenderTarget(null);
    r.render(this.scene, this.cam);
  }
}
