// Visual do jogo: aplica um estilo de styles.js (hoje o "Retrô de 32 bits") na partida.
import * as THREE from 'three';
import { STYLES, convert, makeEyes } from './styles.js';
import { Post } from './post.js';
import { glowTexture } from './map.js';

export const LOOK_ID = 'ps1';
const LOW_H = 300; // linhas de imagem (o PS1 tinha 240)
const ICO = new THREE.IcosahedronGeometry(1, 1);
// dentro dos túneis não há a luz do salão da vitrine: mais luz ambiente e lanterna mais forte
const GAME = { hemi: 3, lamp: 12, fog: 0x241c14, mapTint: 0xf4e8cc };

export class Look {
  constructor(renderer, st = STYLES.find((s) => s.id === LOOK_ID)) {
    this.st = st;
    this.renderer = renderer;
    this.cache = new Map();
    this.glow = glowTexture();
    const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.post = new Post(renderer, sz.x, sz.y, LOW_H);
    this.post.set({ exposure: st.exposure ?? 1.15, ...(st.post || {}), pixel: 1 });
    this.sweepT = 0;
  }

  // luz e neblina do estilo
  setup(scene, hemi, lamp, monsterView, th) {
    const st = this.st;
    this.th = th;
    // visão do monstro: mundo quase sem cor, esverdeado e com borda colorida; as formigas em vermelho saltam
    if (monsterView) this.post.set({ exposure: st.exposure ?? 1.15, ...(st.post || {}), pixel: 1, sat: 0.62, tint: 0xeaffe4, aberr: 2, vignette: 0.85, contrast: 1.15, keepRed: 1 });
    scene.fog.color.set(th ? th.fog : GAME.fog);
    scene.background = new THREE.Color(th ? th.fog : GAME.fog);
    hemi.color.set(th ? th.hemiSky : st.hemi[0]);
    hemi.groundColor.set(th ? th.hemiGround : st.hemi[1]);
    hemi.intensity = th ? th.hemi : GAME.hemi;
    lamp.color.set(monsterView ? 0xe0d4ff : th ? th.lamp : st.lamp ? st.lamp[0] : 0xffffff);
    lamp.intensity = th ? th.lampI : GAME.lamp;
    lamp.distance = st.lamp ? st.lamp[2] : 28;
  }

  material(m, role) {
    if (!m || !m.isMeshStandardMaterial) return m;
    const key = m.uuid + role;
    let c = this.cache.get(key);
    if (!c) {
      c = m.userData.isMap ? m : convert(m, this.st.chars || 'standard', this.st, role);
      this.cache.set(key, c);
    }
    return c;
  }

  mesh(o, role) {
    if (o.userData.looked) return;
    o.userData.looked = true;
    if (Array.isArray(o.material)) return;
    const nm = this.material(o.material, role);
    if (nm !== o.material) {
      if (o.userData.baseMat === o.material) o.userData.baseMat = nm;
      o.material = nm;
    }
    if (role !== 'prop' && this.st.lowPoly !== undefined && o.geometry && o.geometry.type === 'SphereGeometry' && o.geometry.parameters.radius === 1) o.geometry = ICO;
  }

  // troca os materiais de tudo que ainda não passou pelo estilo
  sweep(root, role = 'prop') {
    root.traverse((o) => o.isMesh && this.mesh(o, role));
  }

  // bonecos: materiais, bolinhas facetadas e olhos (acesos só nos monstros)
  character(model, kind, role) {
    this.sweep(model.root, role);
    const st = this.st;
    if (st.eyes && !(kind === 'ant' && st.antEyes === false) && model.body) {
      const eyes = makeEyes(kind, st, this.glow);
      model.body.add(eyes);
      eyes.traverse((o) => { if (o.isMesh || o.isSprite) o.userData.looked = true; });
    }
  }

  // o chão e as paredes
  mapMesh(mesh) {
    const mp = this.st.map;
    if (!mp) return;
    const base = mesh.material;
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, color: new THREE.Color(this.th ? 0xffffff : GAME.mapTint), map: mp.tex ? base.map : null, flatShading: !!mp.flat });
    mesh.material = m;
    mesh.userData.looked = true;
  }

  // luzes do mapa (fungos): guarda a força de cada uma para poderem piscar
  mapLights(scene, before) {
    const out = [];
    for (const o of scene.children) {
      if (before.has(o)) continue;
      o.traverse((l) => {
        if (!l.isLight) return;
        l.intensity *= this.st.lampScale ?? 1;
        l.userData.base = l.intensity;
        l.userData.pos = l.getWorldPosition(new THREE.Vector3());
        out.push(l);
      });
    }
    return out;
  }

  // perigo (formiga): vermelho que pulsa, mais forte quanto mais perto
  danger(k, pulse) {
    const u = this.post.uniforms;
    const r = Math.min(1, k * (0.55 + 0.45 * pulse));
    u.tint.value.setRGB(1, 1 - r * 0.6, 1 - r * 0.65);
    if (this.baseVig === undefined) this.baseVig = u.vignette.value;
    u.vignette.value = this.baseVig + r * 0.5;
  }

  resize() {
    const sz = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.post.resize(sz.x, sz.y);
  }

  render(scene, camera, dt, time) {
    this.sweepT -= dt;
    if (this.sweepT <= 0) {
      this.sweepT = 0.5;
      this.sweep(scene);
    }
    this.post.render(scene, camera, time);
  }
}
