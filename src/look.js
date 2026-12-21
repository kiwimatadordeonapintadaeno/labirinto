// Visual do jogo: padrão limpo e escuro ("terror"), sem pixelização forçada.
// A qualidade (settings.quality) decide resolução e filtro:
//   low   -> altura menor, imagem limpa, sem bloom/granulado (celular fraco)
//   med   -> limpo equilibrado (teto de altura, AA leve)
//   high  -> resolução nativa, AA cheio, brilho suave
//   retro -> PS1: 300 linhas, nearest, posterize/scanline/granulado
// Materiais são convertidos na criação/registro (character/sweep/mapMesh);
// NÃO há varredura periódica da cena no render.
import * as THREE from 'three';
import { STYLES, convert, makeEyes } from './styles.js';
import { Post } from './post.js';
import { glowTexture } from './map.js';
import { settings, onSettings, isCoarseTouch } from './settings.js';
import { indexChar, shapeChar, adornChar, seedOf } from './anatomy.js';

export const LOOK_ID = 'terror';
// identidade escolhida na aba Visuais (settings.visual); vazio = padrão terror
export function chosenStyle() {
  const v = settings?.visual;
  return STYLES.find((s) => s.fresh && s.id === v) || STYLES.find((s) => s.id === LOOK_ID);
}
const RETRO_H = 300; // linhas de imagem do modo retro (o PS1 tinha 240)
const ICO = new THREE.IcosahedronGeometry(1, 1);
// dentro dos túneis a luz é localizada: ambiente baixo, lanterna é a luz principal
const GAME = { hemi: 0.55, lamp: 10, fog: 0x140d07, fogDensity: 0.042, mapTint: 0xffffff };

export const QUALITY_PROFILES = {
  low: { height: 400, nearest: false, samples: 0, grain: 0, bloom: 0, poster: 0, scan: 0, pixel: 1 },
  med: { height: 700, nearest: false, samples: 0, grain: 0, bloom: 0, poster: 0, scan: 0, pixel: 1 },
  high: { height: 0, nearest: false, samples: 2, grain: 0.012, bloom: 0.14, poster: 0, scan: 0, pixel: 1 },
  retro: { height: RETRO_H, nearest: true, samples: 0, grain: 0.03, bloom: 0, poster: 12, scan: 0.18, pixel: 1 },
};

export class Look {
  constructor(renderer, st = chosenStyle()) {
    this.st = st;
    this.renderer = renderer;
    this.cache = new Map();
    this.glow = glowTexture();
    this.monsterView = false;
    this.th = null;
    this.baseVig = undefined;
    this.dyn = 1; // resolução dinâmica adaptativa (main.js mede o FPS)
    const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
    const prof = this.profile();
    this.post = new Post(renderer, sz.x, sz.y, this.targetHeight(sz.y, prof), { nearest: prof.nearest, samples: prof.samples });
    this.applyPost();
    // qualidade/reduzir efeitos podem mudar no menu, no meio da partida
    if (typeof onSettings === 'function') {
      this.unsub = onSettings(() => {
        this.resize();
        this.applyPost();
        if (this._setupArgs) this.setup(...this._setupArgs);
      });
    }
  }

  // troca de identidade no meio da partida (aba Visuais no pause)
  setStyle(st) {
    this.st = st;
    this.cache.clear();
    this.applyPost();
    if (this._setupArgs) this.setup(...this._setupArgs);
    if (this._mapMesh) this.mapMesh(this._mapMesh);
    this.applyScenery();
  }

  profile() {
    const base = QUALITY_PROFILES[settings?.quality] || QUALITY_PROFILES.med;
    // médio em tela de toque: teto menor (o gargalo é fragmento, não geometria)
    if (settings?.quality === 'med' && isCoarseTouch()) return { ...base, height: 540 };
    return base;
  }

  setDynScale(v) {
    const nv = Math.min(1, Math.max(0.5, v));
    if (Math.abs(nv - this.dyn) < 0.01) return;
    this.dyn = nv;
    this.resize();
  }

  // altura do alvo de render: nunca acima do nativo (não inventa pixel)
  targetHeight(nativeH, prof = this.profile()) {
    const cap = prof.height ? prof.height : nativeH;
    return Math.max(240, Math.round(Math.min(cap, nativeH) * this.dyn));
  }

  // filtro de tela do estilo + qualidade + visão do monstro + reduzir efeitos
  applyPost() {
    const st = this.st, prof = this.profile(), reduce = !!settings?.reduceEffects;
    const base = { exposure: st.exposure ?? 1.15, ...(st.post || {}) };
    // o estilo não manda mais em pixelização: quem manda é a qualidade
    const p = {
      ...base,
      pixel: prof.pixel,
      poster: prof.poster,
      scan: reduce ? prof.scan * 0.4 : prof.scan,
      grain: reduce ? 0 : prof.grain,
      bloom: reduce ? 0 : prof.bloom,
    };
    if (this.monsterView) {
      // visão do monstro legível, sem raio-x: mundo dessaturado e frio,
      // vermelho (formiga/ovo à vista) continua saltando. Nada de depthTest
      // desligado: revelar através da parede é decisão do gameplay.
      Object.assign(p, {
        sat: 0.55, tint: 0xdfe6f2, aberr: reduce ? 0 : 1.4,
        vignette: 0.85, contrast: 1.14, keepRed: 0.85,
      });
    }
    this.post.set(p);
    this.baseVig = this.post.uniforms.vignette.value;
  }

  // luz e neblina do tema (ambiente baixo; fungos/rainha/saída são luzes do mapa)
  setup(scene, hemi, lamp, monsterView, th) {
    const st = this.st;
    this._setupArgs = [scene, hemi, lamp, monsterView, th];
    this.th = th;
    this.monsterView = !!monsterView;
    this.applyPost();
    scene.fog.color.set(th ? th.fog : GAME.fog);
    if (scene.fog.isFogExp2) scene.fog.density = (st.fresh ? st.fog[1] : th?.fogDensity ?? GAME.fogDensity) * (monsterView ? 0.9 : 1);
    scene.background = new THREE.Color(th ? th.fog : GAME.fog);
    hemi.color.set(th ? th.hemiSky : st.hemi[0]);
    hemi.groundColor.set(th ? th.hemiGround : st.hemi[1]);
    hemi.intensity = th ? th.hemi : GAME.hemi;
    lamp.color.set(monsterView ? 0xd8dcff : th && !st.fresh ? th.lamp : identLamp(st) ?? (th ? th.lamp : 0xffffff));
    lamp.intensity = th ? th.lampI : GAME.lamp;
    lamp.distance = st.lamp ? st.lamp[2] : 26;
    if (st.fresh) {
      // identidade: cor da neblina e do ambiente dela; força continua a do mapa
      scene.fog.color.set(st.fog[0]);
      scene.background = new THREE.Color(st.fog[0]);
      hemi.color.set(st.hemi[0]);
      hemi.groundColor.set(st.hemi[1]);
      hemi.intensity = Math.max(hemi.intensity, st.hemi[2] * 0.7);
      if (!monsterView && identLamp(st) != null) lamp.color.set(identLamp(st));
    }
  }

  material(m, role) {
    if (!m || !m.isMeshStandardMaterial) return m;
    const key = m.uuid + role;
    let c = this.cache.get(key);
    if (!c) {
      const type = role === 'prop' && this.st.fresh ? this.st.props || 'standard' : this.st.chars || 'standard';
      c = m.userData.isMap ? m : convert(m, type, this.st, role);
      this.cache.set(key, c);
    }
    return c;
  }

  // registro de um mesh recém-criado: converte o material uma única vez
  mesh(o, role) {
    if (o.userData.looked || o.userData.noLook) return;
    o.userData.looked = true;
    if (Array.isArray(o.material)) return;
    const nm = this.material(o.material, role);
    if (nm !== o.material) {
      if (o.userData.baseMat === o.material) o.userData.baseMat = nm;
      o.material = nm;
    }
    if (role !== 'prop' && this.st.lowPoly !== undefined && o.geometry && o.geometry.type === 'SphereGeometry' && o.geometry.parameters.radius === 1) o.geometry = ICO;
  }

  // converte tudo sob root AGORA (chamar na criação: boneco, viewmodel, prop).
  // Não é chamado por frame; objetos criados depois devem se registrar aqui
  // ou simplesmente manter o material padrão (que já é o visual limpo).
  sweep(root, role = 'prop') {
    root.traverse((o) => o.isMesh && this.mesh(o, role));
  }

  // bonecos: materiais e olhos (acesos só nos monstros no padrão terror)
  character(model, kind, role) {
    this.sweep(model.root, role);
    const st = this.st;
    if (st.anat && !model._anat) {
      // identidade com anatomia própria (o boneco tem que ter sido montado sem mescla)
      const ch = { model, kind, role };
      indexChar(ch);
      const seed = seedOf(st, kind.length * 7 + (role === 'ant' ? 1 : 0));
      shapeChar(ch, st.anat, seed);
      const extras = adornChar(ch, st, this.glow, seed);
      model._anat = ch;
      model.eyeSprites = [];
      for (const o of extras) o.traverse((x) => { x.userData.looked = true; x.userData.noLook = true; if (x.isSprite) model.eyeSprites.push(x); });
    }
    if (st.eyes && !(kind === 'ant' && st.antEyes === false) && model.body && !model._eyesAdded) {
      model._eyesAdded = true;
      const eyes = makeEyes(kind, st, this.glow);
      model.body.add(eyes);
      model.eyeSprites = eyes.userData.sprites || []; // glow dos olhos (escala dinâmica no render)
      eyes.traverse((o) => { if (o.isMesh || o.isSprite) { o.userData.looked = true; o.userData.noLook = true; } });
    }
  }

  // o chão e as paredes (cores por vértice do tema, textura de terra por cima)
  mapMesh(mesh) {
    const mp = this.st.map;
    const gr = this.st.fresh && this.st.ground;
    recolorGround(mesh, gr);
    this._mapMesh = mesh;
    if (!mp) return;
    const base = mesh.userData.baseMat0 || mesh.material;
    mesh.userData.baseMat0 = base;
    const tint = new THREE.Color(gr ? 0xffffff : this.st.fresh ? mp.tint ?? 0xffffff : this.th ? 0xffffff : GAME.mapTint);
    let m;
    if (this.st.fresh && mp.type === 'toon') {
      // identidade desenhada: chão e paredes em faixas, como os bichos
      m = new THREE.MeshToonMaterial({ vertexColors: true, color: tint, map: mp.tex ? base.map : null, gradientMap: convert(new THREE.MeshStandardMaterial(), 'toon', { steps: mp.steps || 3 }).gradientMap });
    } else if (this.st.fresh && mp.type === 'standard') {
      // identidade com relevo: a textura de terra vira relevo de verdade
      m = new THREE.MeshStandardMaterial({ vertexColors: true, color: tint, map: mp.tex ? base.map : null, bumpMap: mp.tex ? base.map : null, bumpScale: mp.bump ?? 2.5, roughness: 0.95, metalness: 0, flatShading: !!mp.flat });
    } else m = new THREE.MeshLambertMaterial({ vertexColors: true, color: tint, map: mp.tex ? base.map : null, flatShading: !!mp.flat });
    mesh.material = m;
    mesh.userData.looked = true;
  }

  // luzes do mapa (fungos/rainha/água/saída): guarda a força para poderem piscar
  mapLights(scene, before) {
    const out = [];
    for (const o of scene.children) {
      if (before.has(o)) continue;
      o.traverse((l) => {
        if (!l.isLight) return;
        l.userData.orig = l.intensity;
        l.intensity *= this.st.lampScale ?? 1;
        l.userData.base = l.intensity;
        l.userData.pos = l.getWorldPosition(new THREE.Vector3());
        out.push(l);
      });
    }
    this._mapLights = out;
    return out;
  }

  // cenário (raízes, fungos, pedras, cristais, brilhos): a identidade vale pra eles também
  scenery(scene, before) {
    const meshes = [], sprites = [];
    for (const o of scene.children) {
      if (before.has(o)) continue;
      o.traverse((m) => {
        if (m.isMesh && !m.userData.isMap) { m.userData.propBase = m.material; meshes.push(m); }
        else if (m.isSprite) { m.userData.spriteVis = m.visible; sprites.push(m); }
      });
    }
    this._scenery = { meshes, sprites };
    this.applyScenery();
  }

  applyScenery() {
    const st = this.st, sc = this._scenery;
    if (sc) {
      for (const m of sc.meshes) {
        const b = m.userData.propBase;
        if (Array.isArray(b)) continue;
        m.material = st.fresh ? this.material(b, 'prop') : b;
      }
      for (const s of sc.sprites) s.visible = s.userData.spriteVis && !(st.fresh && st.noSprites);
    }
    // força das luzes do mapa (o pisca-pisca usa userData.base)
    for (const l of this._mapLights || []) {
      if (l.userData.orig === undefined) continue;
      l.intensity = l.userData.orig * (st.lampScale ?? 1);
      l.userData.base = l.intensity;
    }
  }

  // perigo (formiga): vermelho que pulsa, mais forte quanto mais perto
  danger(k, pulse) {
    const u = this.post.uniforms;
    const cap = settings?.reduceEffects ? 0.45 : 1;
    const r = Math.min(1, k * (0.55 + 0.45 * pulse)) * cap;
    if (!this.monsterView) u.tint.value.setRGB(1, 1 - r * 0.6, 1 - r * 0.65);
    if (this.baseVig === undefined) this.baseVig = u.vignette.value;
    u.vignette.value = this.baseVig + r * 0.5;
  }

  resize() {
    const sz = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const prof = this.profile();
    this.post.setResolution(this.targetHeight(sz.y, prof), prof.nearest, prof.samples);
    this.post.resize(sz.x, sz.y);
  }

  render(scene, camera, dt, time) {
    // sem sweep: nada de percorrer a cena a cada 0,5 s
    this.post.render(scene, camera, time);
  }

  dispose() {
    if (this.unsub) this.unsub();
    this.post.rt.dispose();
  }
}

// Repinta a terra do formigueiro com a paleta da identidade (cores por vértice).
// A luz e a sombra da terra viram posições na paleta; `bands` pinta faixas por altura
// (entalhe pintado, cerâmica...). Guarda as cores originais para o Padrão voltar.
// cor da lanterna da identidade: a dela, ou um tom claro da paleta do chão
export function identLamp(st) {
  if (!st?.fresh) return null;
  if (st.lamp) return st.lamp[0];
  if (!st.ground) return null;
  return new THREE.Color(st.ground.pal[st.ground.pal.length - 1]).lerp(new THREE.Color(0xffffff), 0.5).getHex();
}
const _lum = (r, g, b) => r * 0.299 + g * 0.587 + b * 0.114;
function recolorGround(mesh, gr) {
  const geo = mesh.geometry, attr = geo?.getAttribute?.('color');
  if (!attr) return;
  const ud = mesh.userData;
  if (!ud.baseColor) ud.baseColor = attr.array.slice();
  const src = ud.baseColor, dst = attr.array;
  if (!gr) {
    if (ud.groundId) { dst.set(src); attr.needsUpdate = true; ud.groundId = null; }
    return;
  }
  const key = JSON.stringify(gr);
  if (ud.groundId === key) return;
  ud.groundId = key;
  const n = src.length / 3, pos = geo.getAttribute('position').array;
  // faixa de luminância usada (ignora os extremos)
  const L = new Float32Array(n);
  for (let k = 0; k < n; k++) L[k] = _lum(src[k * 3], src[k * 3 + 1], src[k * 3 + 2]);
  const smp = [];
  for (let k = 0; k < n; k += Math.max(1, (n / 2000) | 0)) smp.push(L[k]);
  smp.sort((a, b) => a - b);
  const lo = smp[(smp.length * 0.04) | 0] ?? 0, hi = Math.max(lo + 1e-3, smp[(smp.length * 0.96) | 0] ?? 1);
  const pal = gr.pal.map((c) => new THREE.Color(c));
  const bands = gr.bands?.map((c) => new THREE.Color(c));
  const keep = gr.keep ?? 0.15, bandH = gr.bandH || 0.8, bandMix = gr.bandMix ?? 0.6, step = gr.step || 0;
  const at = (t, out) => {
    const f = t * (pal.length - 1), i = Math.min(pal.length - 2, Math.floor(f)), u = f - i;
    out.copy(pal[i]).lerp(pal[i + 1], u);
    return out;
  };
  const c = new THREE.Color();
  for (let k = 0; k < n; k++) {
    let t = Math.min(1, Math.max(0, (L[k] - lo) / (hi - lo)));
    if (step) t = Math.round(t * step) / step;
    at(t, c);
    if (bands) {
      const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2];
      const w = y + Math.sin(x * 0.9) * 0.18 + Math.sin(z * 1.1 + x * 0.3) * 0.18;
      const bi = ((Math.floor(w / bandH) % bands.length) + bands.length) % bands.length;
      const shade = 0.35 + 0.9 * t;
      c.r += (bands[bi].r * shade - c.r) * bandMix;
      c.g += (bands[bi].g * shade - c.g) * bandMix;
      c.b += (bands[bi].b * shade - c.b) * bandMix;
    }
    if (keep > 0 && L[k] > 1e-3) {
      // um pouco da cor do bioma (água, raízes, fungos) continua aparecendo
      const s = _lum(c.r, c.g, c.b) / L[k];
      c.r += (src[k * 3] * s - c.r) * keep;
      c.g += (src[k * 3 + 1] * s - c.g) * keep;
      c.b += (src[k * 3 + 2] * s - c.b) * keep;
    }
    dst[k * 3] = c.r; dst[k * 3 + 1] = c.g; dst[k * 3 + 2] = c.b;
  }
  attr.needsUpdate = true;
}
