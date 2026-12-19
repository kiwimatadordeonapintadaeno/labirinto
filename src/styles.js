// Estilos visuais: cada um troca materiais, contornos, olhos, proporções, luz, neblina
// e um filtro de tela (pós-processamento). Usado pela vitrine (estilos.html) e, depois
// de escolhido, pelo jogo.
import * as THREE from 'three';

// ---------- estilos ----------
// chars/props/map: tipo de material ('standard', 'toon', 'lambert', 'flat', 'gloss', 'clay', 'rim')
// pal: ajuste de cor (sat, light, pastel, hue, toy)
// outline: contorno nos bonecos { color, ant, mon } (espessura em metros)
// eyes: 'googly' | 'cute' | 'glow' | 'angry' | null
// post: filtro de tela
export const STYLES = [
  {
    id: 'atual', name: 'Atual (referência)', desc: 'Referência antiga, só para comparar na vitrine.',
    chars: 'standard', map: { type: 'standard', tex: true }, props: 'standard',
    hemi: [0x6a5a50, 0x1a0e08, 0.6], lamp: [0xffcf9a, 4.5, 26], fog: [0x070403, 0.037], lampScale: 1, exposure: 1.15,
  },
  {
    // padrão do jogo: imagem limpa (sem pixelização/scanline), escuro legível,
    // luz localizada dos fungos/rainha/saída e olhos acesos só nos monstros.
    // O visual PS1 virou a qualidade "retro" nas configurações.
    id: 'terror', name: 'Terror limpo (padrão do jogo)', desc: 'Escuro e nítido: pouca luz ambiente, fungos e rainha iluminam o caminho, olhos do monstro acesos no breu.',
    chars: 'standard', map: { type: 'lambert', tex: true, flat: false, tint: 0xffffff }, props: 'standard',
    pal: { sat: 1.08, light: 0.02 }, eyes: 'glow', antEyes: false, eyeColor: 0xff1a08, eyeGlow: 7, eyeOpacity: 0.95, // v1.3.0: olhos vermelhos lidos de longe
    hemi: [0x8a6a4a, 0x2a1a0e, 0.55], key: { color: 0xffd9a8, intensity: 40, pos: 'front' }, lamp: [0xffd9a8, 10, 26],
    fog: [0x140d07, 0.042], lampScale: 1, exposure: 1.18,
    post: { contrast: 1.1, sat: 0.96, vignette: 0.72, grain: 0.012 },
  },
  {
    id: 'cartoon', name: 'Cartoon com contorno', desc: 'Sombras em faixas, contorno preto grosso, cores fortes e olhos grandes.',
    chars: 'toon', steps: 3, map: { type: 'toon', tex: true, tint: 0xe0b48a, steps: 3 }, props: 'toon',
    pal: { sat: 1.4, light: 0.03 }, outline: { color: 0x120804, ant: 0.012, mon: 0.03 }, eyes: 'googly',
    hemi: [0xffe2c0, 0x5a3020, 1.1], key: { color: 0xffe0b0, intensity: 55, pos: 'front' }, lamp: [0xffe6c8, 3, 30],
    fog: [0x2a1408, 0.02], lampScale: 1, exposure: 1.25,
    post: { edge: 1, edgeColor: 0x120804, edgeDepth: 0.06, sat: 1.15 },
  },
  {
    id: 'sombrio', name: 'Sombrio', desc: 'Quase tudo no escuro; só a luz de lanterna recorta os bichos. Granulado e cantos pretos.',
    chars: 'rim', rimColor: 0x6a8aff, rim: 0.6, map: { type: 'standard', tex: true, bump: 5, tint: 0x8a7a70 }, props: 'standard',
    pal: { sat: 0.55, light: -0.08 }, eyes: 'glow', eyeColor: 0xff2a10,
    hemi: [0x202838, 0x050302, 0.12], key: { color: 0xffd8a8, intensity: 120, pos: 'top', angle: 0.35 }, back: { color: 0x5070ff, intensity: 2.5 },
    fog: [0x010101, 0.07], lampScale: 0.35, exposure: 1.1,
    post: { contrast: 1.3, sat: 0.7, grain: 0.09, vignette: 1.3 },
  },
  {
    id: 'exagerado', name: 'Exagerado', desc: 'Proporções de desenho animado: cabeças enormes, corpos gordinhos, cores berrantes.',
    chars: 'toon', steps: 4, map: { type: 'toon', tex: false, tint: 0xd08850, steps: 4 }, props: 'toon',
    pal: { sat: 1.9, light: 0.15, hue: 0.0 }, outline: { color: 0x200a2a, ant: 0.018, mon: 0.045 }, eyes: 'googly', eyeScale: 2.2, antEyeScale: 1.3, chunky: [1.2, 0.85, 1.1], antHead: 1.55,
    hemi: [0xffd0f0, 0x402060, 1.4], key: { color: 0xfff0c0, intensity: 70, pos: 'front' }, back: { color: 0x40ffe0, intensity: 3 },
    fog: [0x301040, 0.018], lampScale: 1.2, exposure: 1.3,
    post: { edge: 0.8, edgeColor: 0x200a2a, sat: 1.2 },
  },
  {
    id: 'fofo', name: 'Fofo com olhos', desc: 'Olhos pretos brilhantes, tons pastel e luz macia: bonitinho por fora, assustador no escuro.',
    chars: 'lambert', map: { type: 'lambert', tex: true, tint: 0xf0b8a8 }, props: 'lambert',
    pal: { pastel: 0.2, sat: 1.25 }, eyes: 'cute', eyeScale: 1.7, antEyeScale: 1.5, antHead: 1.3,
    hemi: [0xffe8f0, 0x6a4050, 1.2], key: { color: 0xfff0e0, intensity: 35, pos: 'front' }, lamp: [0xffe0e8, 2, 30],
    fog: [0x3a2028, 0.025], lampScale: 0.8, exposure: 1.25,
    post: { bloom: 0.35, contrast: 0.9, bright: 0.03 },
  },
  {
    id: 'papel', name: 'Papel recortado', desc: 'Cores chapadas, sem sombra, borda clara como recorte de papel e textura de papel.',
    chars: 'flat', map: { type: 'lambert', tex: false, flat: true, tint: 0xc08a5a }, props: 'flat',
    pal: { sat: 1.2, light: 0.1 }, outline: { color: 0xf6ecd8, ant: 0.014, mon: 0.035 }, eyes: 'googly',
    hemi: [0xfff4e0, 0x806050, 1.6], key: { color: 0xffffff, intensity: 30, pos: 'side' },
    fog: [0x4a2e1c, 0.015], lampScale: 0.6, exposure: 1.2,
    post: { paper: 0.55, poster: 5, edge: 0.7, edgeColor: 0x2a160a, edgeDepth: 0.08 },
  },
  {
    id: 'ps1', name: 'Retrô de 32 bits (qualidade retro)', desc: 'Só na qualidade retro das configurações: 300 linhas, pixelado, poucas cores, scanline e granulado.',
    chars: 'lambert', flatShade: true, lowPoly: 1, map: { type: 'lambert', tex: true, flat: true, tint: 0x8a9078 }, props: 'lambert',
    pal: { sat: 1.45, light: 0.14 }, eyes: 'glow', antEyes: false, eyeColor: 0xffe040,
    hemi: [0xe0d8c8, 0x3a3020, 1.5], key: { color: 0xfff0d8, intensity: 35, pos: 'front' }, lamp: [0xffe4b8, 8, 28], fog: [0x2a3220, 0.04], lampScale: 0.8, exposure: 1.4,
    post: { pixel: 4, poster: 12, scan: 0.2, grain: 0.025, contrast: 1.12, sat: 1.1 },
  },
  {
    id: 'noir', name: 'Noir', desc: 'Preto e branco de alto contraste, uma luz dura de lado e sombras compridas.',
    chars: 'standard', map: { type: 'standard', tex: true, bump: 4 }, props: 'standard', noSprites: true,
    eyes: 'glow', eyeColor: 0xffffff,
    hemi: [0x303030, 0x000000, 0.08], key: { color: 0xffffff, intensity: 160, pos: 'side', angle: 0.5 }, back: { color: 0xffffff, intensity: 1.5 },
    fog: [0x000000, 0.05], lampScale: 0.2, exposure: 1.2,
    post: { mode: 1, contrast: 1.7, grain: 0.12, vignette: 1.4, bright: -0.03 },
  },
  {
    id: 'bio', name: 'Bioluminescente', desc: 'Escuridão total; os bichos brilham nas bordas em neon e os fungos iluminam tudo.',
    chars: 'rim', rim: 2.2, rimFromColor: true, map: { type: 'standard', tex: true, tint: 0x283860 }, props: 'rim',
    pal: { sat: 1.6, light: -0.15 }, eyes: 'glow',
    hemi: [0x102040, 0x000008, 0.3], lamp: [0x60a0ff, 2, 20], fog: [0x000510, 0.045], lampScale: 2.2, exposure: 1.3,
    post: { bloom: 1.3, sat: 1.3, vignette: 0.8 },
  },
  {
    id: 'massinha', name: 'Massinha', desc: 'Como animação de massinha: tudo fosco, gordinho, com marcas de dedo e olhos colados.',
    chars: 'clay', map: { type: 'clay', tex: true, tint: 0xd0a070 }, props: 'clay',
    pal: { sat: 1.2, light: 0.06 }, eyes: 'bead', eyeScale: 1.3, chunky: [1.18, 0.92, 1.1], antHead: 1.3,
    hemi: [0xfff0d8, 0x705040, 0.9], key: { color: 0xffe8c8, intensity: 85, pos: 'side', angle: 0.8 }, lamp: [0xffe0c0, 1.5, 30],
    fog: [0x3a2618, 0.02], lampScale: 0.4, exposure: 1.15,
    post: { grain: 0.035, sat: 0.95, contrast: 1.05 },
  },
  {
    id: 'aquarela', name: 'Aquarela', desc: 'Pintado à mão: bordas que escorrem, cores lavadas e textura de papel.',
    chars: 'lambert', map: { type: 'lambert', tex: true, tint: 0xe0b090 }, props: 'lambert',
    pal: { pastel: 0.15, sat: 1.0 },
    hemi: [0xfff8f0, 0x705850, 1.6], key: { color: 0xffffff, intensity: 30, pos: 'front' },
    fog: [0x7a5a44, 0.03], lampScale: 0.4, exposure: 1.3,
    post: { wobble: 1, paper: 0.8, poster: 9, sat: 0.95, edge: 0.75, edgeTint: 0.5, edgeDepth: 0.08, bright: 0.05, contrast: 0.95 },
  },
  {
    id: 'hq', name: 'Quadrinhos', desc: 'HQ: tinta preta, pontinhos de retícula nas sombras, cores chapadas e olhar bravo.',
    chars: 'toon', steps: 2, map: { type: 'toon', tex: false, tint: 0xc87840, steps: 2 }, props: 'toon',
    pal: { sat: 1.7, light: 0.1 }, outline: { color: 0x000000, ant: 0.014, mon: 0.04 }, eyes: 'angry',
    hemi: [0xfff0d0, 0x603018, 1.2], key: { color: 0xffffff, intensity: 70, pos: 'side' },
    fog: [0x401808, 0.015], lampScale: 0.8, exposure: 1.25,
    post: { halftone: 6, poster: 6, edge: 1, edgeColor: 0x000000, edgeDepth: 0.05, sat: 1.2 },
  },
  {
    id: 'termico', name: 'Câmera térmica', desc: 'Visão de calor: os monstros queimam em branco e amarelo, a terra fria fica azul.',
    chars: 'heat', map: { type: 'lambert', tex: true, tint: 0x302830 }, props: 'lambert', noSprites: true,
    hemi: [0xffffff, 0x202020, 0.3], key: { color: 0xffffff, intensity: 50, pos: 'side' }, fog: [0x000000, 0.02], lampScale: 0.05, exposure: 1.0,
    post: { mode: 3, grain: 0.05, scan: 0.15, contrast: 1.1 },
  },
  {
    id: 'filme', name: 'Filme antigo', desc: 'Película velha em sépia: riscos, granulado, cantos queimados e a luz tremendo.',
    chars: 'standard', map: { type: 'standard', tex: true }, props: 'standard',
    eyes: 'glow', eyeColor: 0xfff0c0,
    hemi: [0x8a7a6a, 0x1a1008, 0.7], key: { color: 0xfff0d0, intensity: 70, pos: 'front', angle: 0.6 }, lamp: [0xffe0b0, 3, 26],
    fog: [0x0a0604, 0.035], lampScale: 0.8, exposure: 1.2,
    post: { mode: 2, grain: 0.16, vignette: 1.5, scratch: 1, contrast: 1.2 },
  },
  {
    id: 'brinquedo', name: 'Brinquedo de plástico', desc: 'Bonecos de plástico brilhante em cores primárias, como miniaturas de brinquedo.',
    chars: 'gloss', map: { type: 'standard', tex: true, tint: 0xd89a60, rough: 0.8 }, props: 'gloss',
    pal: { toy: true, sat: 1.6, light: 0.1 }, eyes: 'googly',
    hemi: [0xfff8f0, 0x705040, 1.4], key: { color: 0xffffff, intensity: 90, pos: 'front', angle: 0.6 }, back: { color: 0xffffff, intensity: 2 },
    fog: [0x3a2010, 0.015], lampScale: 0.6, exposure: 1.2,
    post: { bloom: 0.25, sat: 1.1 },
  },
  {
    id: 'gotico', name: 'Gótico sangrento', desc: 'Luz vermelha de sangue, silhuetas pretas e olhos amarelos acesos.',
    chars: 'rim', rimColor: 0xff2010, rim: 1.4, map: { type: 'standard', tex: true, bump: 4, tint: 0x804040 }, props: 'standard',
    pal: { sat: 0.4, light: -0.25 }, eyes: 'glow', eyeColor: 0xffd020, eyeScale: 1.2,
    hemi: [0x501010, 0x000000, 0.35], key: { color: 0xff3020, intensity: 110, pos: 'top', angle: 0.5 }, back: { color: 0xff2010, intensity: 4 },
    fog: [0x100000, 0.05], lampScale: 0.4, exposure: 1.2,
    post: { contrast: 1.35, vignette: 1.4, grain: 0.06, bloom: 0.4 },
  },
  {
    id: 'lowpoly', name: 'Low poly', desc: 'Formas facetadas e cores de pôr do sol, limpo e moderno.',
    chars: 'lambert', flatShade: true, lowPoly: 0, map: { type: 'lambert', tex: false, flat: true, tint: 0xb8c8c0 }, props: 'lambert',
    pal: { sat: 1.3, light: 0.05 },
    hemi: [0xffd0a0, 0x5040a0, 1.3], key: { color: 0xffb070, intensity: 45, pos: 'side' }, back: { color: 0x8060ff, intensity: 3 },
    fog: [0x3a2450, 0.03], lampScale: 0.2, exposure: 1.15,
    post: { sat: 1.1 },
  },
  {
    id: 'lapis', name: 'Esboço a lápis', desc: 'Desenhado a lápis no papel: hachuras nas sombras e traço nas bordas.',
    chars: 'lambert', map: { type: 'lambert', tex: true, tint: 0xd8d0c0 }, props: 'lambert', noSprites: true,
    pal: { sat: 0 }, outline: { color: 0x2a2a2a, ant: 0.006, mon: 0.015 },
    hemi: [0xffffff, 0x404040, 1.0], key: { color: 0xffffff, intensity: 70, pos: 'side' },
    fog: [0xf0ebe0, 0.035], lampScale: 0.3, exposure: 1.2,
    post: { mode: 1, hatch: 1, paper: 0.6, edge: 0.9, edgeColor: 0x303030, edgeDepth: 0.06, bright: 0.12, wobble: 0.4 },
  },
];

// ---------- materiais ----------
const gradCache = {};
function gradient(n) {
  if (gradCache[n]) return gradCache[n];
  const d = new Uint8Array(n);
  for (let i = 0; i < n; i++) d[i] = Math.round(40 + (215 * i) / (n - 1));
  const t = new THREE.DataTexture(d, n, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return (gradCache[n] = t);
}

let _noise;
function noiseTex() {
  if (_noise) return _noise;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 700; i++) {
    const v = (100 + Math.random() * 60) | 0;
    g.fillStyle = `rgba(${v},${v},${v},.5)`;
    g.beginPath();
    g.ellipse(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 6, 1 + Math.random() * 3, Math.random() * 3, 0, 7);
    g.fill();
  }
  _noise = new THREE.CanvasTexture(c);
  _noise.wrapS = _noise.wrapT = THREE.RepeatWrapping;
  return _noise;
}

export function recolor(hex, pal) {
  const c = new THREE.Color(hex);
  if (!pal) return c;
  const h = {};
  c.getHSL(h);
  if (pal.toy) {
    // cores de brinquedo: puxa para vermelho, amarelo, azul, verde
    const hues = [0, 0.13, 0.33, 0.6];
    h.h = hues.reduce((b, x) => (Math.abs(x - h.h) < Math.abs(b - h.h) ? x : b), hues[0]);
    h.s = Math.max(h.s, 0.75);
    h.l = Math.min(Math.max(h.l, 0.35), 0.6);
  }
  if (pal.hue) h.h = (h.h + pal.hue) % 1;
  if (pal.sat !== undefined) h.s = Math.min(1, h.s * pal.sat);
  if (pal.light) h.l = Math.min(1, Math.max(0, h.l + pal.light * (pal.light > 0 ? 1 - h.l : h.l)));
  if (pal.pastel) { h.s *= 1 - pal.pastel * 0.4; h.l = h.l + (0.82 - h.l) * pal.pastel; }
  c.setHSL(h.h, h.s, h.l);
  return c;
}

function addRim(m, color, strength, fromColor) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.rimColor = { value: new THREE.Color(color) };
    sh.uniforms.rimStr = { value: strength };
    sh.fragmentShader = 'uniform vec3 rimColor; uniform float rimStr;\n' + sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float rimF = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.5);
      totalEmissiveRadiance += ${fromColor ? 'normalize(diffuseColor.rgb + 0.05) * 1.2' : 'rimColor'} * rimF * rimStr;`
    );
  };
  m.customProgramCacheKey = () => 'rim' + (fromColor ? 1 : 0);
}

// material novo a partir do original (MeshStandardMaterial) no tipo do estilo
export function convert(base, type, st, role) {
  if (!base || !base.isMeshStandardMaterial) return base;
  let color = recolor(base.color.getHex(), st.pal);
  const emissive = recolor(base.emissive.getHex(), st.pal);
  const common = { color, transparent: base.transparent, opacity: base.opacity, side: base.side, vertexColors: base.vertexColors, flatShading: !!st.flatShade, map: base.map, alphaTest: base.alphaTest, depthWrite: base.depthWrite, depthTest: base.depthTest };
  const ei = base.emissiveIntensity;
  let m;
  switch (type) {
    case 'toon': delete common.flatShading; m = new THREE.MeshToonMaterial({ ...common, emissive, emissiveIntensity: ei, gradientMap: gradient(st.steps || 3) }); break;
    case 'lambert': m = new THREE.MeshLambertMaterial({ ...common, emissive, emissiveIntensity: ei }); break;
    case 'flat': delete common.flatShading; m = new THREE.MeshBasicMaterial({ ...common, color: color.clone().lerp(emissive, 0.3) }); break;
    case 'gloss': m = new THREE.MeshPhysicalMaterial({ ...common, emissive, emissiveIntensity: ei * 0.5, roughness: 0.18, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 }); break;
    case 'clay': m = new THREE.MeshStandardMaterial({ ...common, emissive, emissiveIntensity: ei * 0.6, roughness: 1, metalness: 0, bumpMap: noiseTex(), bumpScale: 1.5 }); break;
    case 'heat': {
      // calor: monstro quente, formiga morna, enfeites frios
      const v = role === 'mon' ? 0.8 : role === 'ant' ? 0.5 : 0.2;
      m = new THREE.MeshLambertMaterial({ ...common, color: new THREE.Color(v, v, v), emissive: new THREE.Color(v * 0.3, v * 0.3, v * 0.3) });
      break;
    }
    case 'rim':
      m = new THREE.MeshStandardMaterial({ ...common, emissive, emissiveIntensity: ei, roughness: base.roughness, metalness: base.metalness });
      addRim(m, st.rimColor || 0xffffff, st.rim || 1, st.rimFromColor);
      break;
    default:
      m = new THREE.MeshStandardMaterial({ ...common, emissive, emissiveIntensity: ei, roughness: base.roughness, metalness: base.metalness });
  }
  return m;
}

// contorno: casca invertida empurrada ao longo da normal (espessura constante em metros)
export function outlineMaterial(color, thick) {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, fog: false });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.thick = { value: thick };
    sh.vertexShader = 'uniform float thick;\n' + sh.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec3 vn = normalize(normalMatrix * normal);
      mvPosition.xyz += vn * thick;
      gl_Position = projectionMatrix * mvPosition;`
    ).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>');
  };
  m.customProgramCacheKey = () => 'outline' + thick;
  return m;
}

// ---------- olhos ----------
// pontos dos olhos de cada boneco (no grupo body), [x, y, z, raio]
export const EYES = {
  ant: [0.1, 0.33, -0.33, 0.04],
  aranha: [0.16, 0.95, -0.5, 0.1],
  louva: [0.17, 1.62, -0.52, 0.085],
  sapo: [0.42, 1.18, -0.78, 0.13],
  grilo: [0.22, 0.8, -0.88, 0.085],
  lacraia: [0.17, 0.44, -1.13, 0.06],
  vespa: [0.17, 1.36, -0.72, 0.09],
  escorpiao: [0.1, 0.62, -0.7, 0.06],
  leao: [0.17, 0.5, -0.68, 0.05],
};
const SPH = new THREE.SphereGeometry(1, 14, 10);

export function makeEyes(kind, st, glowTex) {
  const [x, y, z, r0] = EYES[kind];
  const r = r0 * (kind === 'ant' ? st.antEyeScale ?? st.eyeScale ?? 1 : st.eyeScale ?? 1);
  const g = new THREE.Group();
  const white = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x606060 });
  const black = new THREE.MeshBasicMaterial({ color: 0x050505 });
  for (const s of [-1, 1]) {
    const e = new THREE.Group();
    e.position.set(s * x, y, z);
    if (st.eyes === 'googly' || st.eyes === 'angry') {
      const w = new THREE.Mesh(SPH, white);
      w.scale.setScalar(r * 1.25);
      e.add(w);
      const p = new THREE.Mesh(SPH, black);
      p.scale.set(r * 0.55, r * 0.6, r * 0.3);
      p.position.set(s * -r * 0.25 + (Math.random() - 0.5) * r * 0.3, (Math.random() - 0.5) * r * 0.4, -r * 1.05);
      e.add(p);
      if (st.eyes === 'angry') {
        const brow = new THREE.Mesh(new THREE.BoxGeometry(r * 2.6, r * 0.45, r * 0.6), black);
        brow.position.set(0, r * 1.15, -r * 0.6);
        brow.rotation.z = s * 0.45;
        e.add(brow);
      }
    } else if (st.eyes === 'bead') {
      const b = new THREE.Mesh(SPH, new THREE.MeshPhongMaterial({ color: 0x0a0604, shininess: 80, specular: 0x888888 }));
      b.scale.setScalar(r * 0.95);
      e.add(b);
      const h = new THREE.Mesh(SPH, new THREE.MeshBasicMaterial({ color: 0xffffff }));
      h.scale.setScalar(r * 0.22);
      h.position.set(-r * 0.3, r * 0.35, -r * 0.85);
      e.add(h);
    } else if (st.eyes === 'cute') {
      const b = new THREE.Mesh(SPH, new THREE.MeshPhongMaterial({ color: 0x050308, shininess: 120, specular: 0xffffff }));
      b.scale.set(r * 1.2, r * 1.35, r * 1.1);
      e.add(b);
      const h = new THREE.Mesh(SPH, new THREE.MeshBasicMaterial({ color: 0xffffff }));
      h.scale.setScalar(r * 0.35);
      h.position.set(-r * 0.35, r * 0.45, -r * 1.0);
      e.add(h);
      const h2 = new THREE.Mesh(SPH, h.material);
      h2.scale.setScalar(r * 0.16);
      h2.position.set(r * 0.35, -r * 0.35, -r * 1.05);
      e.add(h2);
    } else if (st.eyes === 'glow') {
      const col = new THREE.Color(st.eyeColor || 0xffd040);
      // núcleo sem neblina: o ponto vermelho se lê antes do corpo no escuro.
      // depthTest LIGADO: parede oclui — nada de x-ray.
      const m = new THREE.Mesh(SPH, new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(3.5), fog: false }));
      m.scale.setScalar(r * 0.85);
      e.add(m);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, opacity: st.eyeOpacity ?? 0.4, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: false }));
      sp.scale.setScalar(r * (st.eyeGlow || 2.6));
      sp.renderOrder = 4;
      sp.userData.eyeBase = r * (st.eyeGlow || 2.6);
      sp.userData.eyeOpacity = st.eyeOpacity ?? 0.4;
      (g.userData.sprites = g.userData.sprites || []).push(sp);
      e.add(sp);
    }
    g.add(e);
  }
  g.userData.isEyes = true;
  return g;
}
