// Cenários: cada partida sorteia um. Terror escuro e legível: pouca luz ambiente,
// luz localizada (fungos/rainha/saída), paleta terrosa com um acento por tema.
// Campos funcionais leves: fungusDensity/fungusLight (jardim), particleDensity,
// decorDensity e ambientId (id do som ambiente, para o áudio usar se quiser).
import * as THREE from 'three';
import { settings, isCoarseTouch } from './settings.js';
import { rng } from './util.js';

// quanto de decoração/partícula cabe em cada qualidade
export function qualityDensity() {
  const q = settings?.quality || 'med';
  const coarse = isCoarseTouch();
  let d = q === 'low' ? 0.2 : q === 'retro' ? 0.32 : q === 'high' ? (coarse ? 0.7 : 1) : (coarse ? 0.36 : 0.7);
  if (settings?.reduceEffects) d *= 0.6;
  return d;
}

// cores em 0..1 (multiplicam o ruído da terra)
export const THEMES = [
  {
    id: 'terra', mapColor: '#a8784a', name: 'Terra Viva',
    wall: [0.34, 0.2, 0.11], floor: [0.42, 0.28, 0.15], ceil: [0.2, 0.12, 0.07], band: [0.55, 0.3, 0.13],
    levels: [[0.95, 0.92, 0.98], [1, 1, 1], [1.12, 1.06, 0.94]],
    fog: 0x140d07, fogDensity: 0.042, hemiSky: 0x8a6a4a, hemiGround: 0x2a1a0e, hemi: 0.55, lamp: 0xffd9a8, lampI: 10,
    glow: 0x37e8a8, root: 0x4a2f1c, rock: 0x5f4c38, particle: { kind: 'dust', color: 0xd8b888, n: 70 },
    decor: 'roots', ambientId: 'terra', fungusDensity: 1, fungusLight: 1, particleDensity: 0.8, decorDensity: 1, accent: 0xff8a3a,
  },
  {
    id: 'musgo', mapColor: '#6cc03c', name: 'Jardim de Musgo',
    wall: [0.22, 0.24, 0.13], floor: [0.2, 0.34, 0.14], ceil: [0.12, 0.15, 0.08], band: [0.3, 0.48, 0.16],
    levels: [[0.9, 1, 0.95], [1, 1, 1], [1.1, 1.08, 0.9]],
    fog: 0x0a140a, fogDensity: 0.046, hemiSky: 0x5a7a52, hemiGround: 0x14240f, hemi: 0.5, lamp: 0xe8ffd0, lampI: 9.5,
    glow: 0xb8e84a, root: 0x33401f, rock: 0x46543c, particle: { kind: 'firefly', color: 0xc8e85a, n: 60 },
    decor: 'grass', ambientId: 'musgo', fungusDensity: 1.35, fungusLight: 1.15, particleDensity: 1, decorDensity: 1.1, accent: 0xd8ff6a,
  },
  {
    id: 'mistica', mapColor: '#8a6cf0', name: 'Gruta Mística',
    wall: [0.16, 0.13, 0.28], floor: [0.19, 0.16, 0.34], ceil: [0.09, 0.07, 0.18], band: [0.12, 0.38, 0.42],
    levels: [[0.9, 0.95, 1.1], [1, 1, 1], [1.08, 0.95, 1.1]],
    fog: 0x0c0918, fogDensity: 0.044, hemiSky: 0x6a5f9a, hemiGround: 0x16102e, hemi: 0.5, lamp: 0xcfe0ff, lampI: 9.5,
    glow: 0x5ad8f0, root: 0x2a1f45, rock: 0x403468, particle: { kind: 'mote', color: 0x7ad0e8, n: 80 },
    decor: 'crystals', ambientId: 'mistica', fungusDensity: 0.8, fungusLight: 1.25, particleDensity: 1.1, decorDensity: 0.9, accent: 0x9a6aff,
  },
  {
    id: 'doce', mapColor: '#f07ab8', name: 'Formigueiro Florido',
    wall: [0.42, 0.18, 0.25], floor: [0.5, 0.27, 0.29], ceil: [0.26, 0.11, 0.17], band: [0.66, 0.24, 0.44],
    levels: [[1.05, 0.9, 1], [1, 1, 1], [1.08, 1.05, 0.9]],
    fog: 0x180d0e, fogDensity: 0.04, hemiSky: 0x9a6a72, hemiGround: 0x33161a, hemi: 0.55, lamp: 0xffe8d8, lampI: 10,
    glow: 0xe85ab8, root: 0x54302a, rock: 0x6e4a3e, particle: { kind: 'petal', color: 0xe88ab8, n: 55 },
    decor: 'flowers', ambientId: 'florido', fungusDensity: 0.9, fungusLight: 0.9, particleDensity: 0.85, decorDensity: 1, accent: 0xff7ad8,
  },
  {
    id: 'ambar', mapColor: '#f2a51c', name: 'Cavernas de Âmbar',
    wall: [0.46, 0.28, 0.06], floor: [0.56, 0.38, 0.09], ceil: [0.27, 0.15, 0.03], band: [0.82, 0.5, 0.07],
    levels: [[0.95, 0.9, 0.9], [1, 1, 1], [1.08, 1.05, 0.9]],
    fog: 0x170e04, fogDensity: 0.043, hemiSky: 0x9a743e, hemiGround: 0x331d07, hemi: 0.55, lamp: 0xffe4b0, lampI: 10,
    glow: 0xf09a20, root: 0x4d2a0e, rock: 0x6e4a20, particle: { kind: 'ember', color: 0xf0a038, n: 65 },
    decor: 'amber', ambientId: 'ambar', fungusDensity: 0.7, fungusLight: 0.85, particleDensity: 0.9, decorDensity: 0.95, accent: 0xffb030,
  },
];

export function pickTheme(seed) {
  return THEMES[Math.abs(Math.floor(seed)) % THEMES.length];
}

// decoração própria de cada cenário (instanciada: barata)
export function themeDecor(map, scene, R, th, glow, density = qualityDensity() * (th.decorDensity ?? 1), nodes = map.nodes) {
  const dummy = new THREE.Object3D();
  const inst = (geo, mat, max, fill) => {
    max = Math.max(1, Math.round(max * density));
    const im = new THREE.InstancedMesh(geo, mat, max);
    let n = 0;
    fill((m, c) => { if (n < max) { im.setMatrixAt(n, m); if (c) im.setColorAt(n, c); n++; } });
    im.count = n;
    im.computeBoundingSphere();
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    scene.add(im);
    return im;
  };
  const floorAt = (fill, tries, keep) => {
    tries = Math.max(1, Math.round(tries * density));
    for (let t = 0; t < tries; t++) {
      const n = nodes[(R() * nodes.length) | 0];
      const x = n.x + (R() - 0.5) * 1.2, z = n.z + (R() - 0.5) * 1.2;
      const y = map.floorNear(x, z, n.y);
      if (y === null) continue;
      if (keep && !keep(x, y, z)) continue;
      fill(x, y, z);
    }
  };
  const col = new THREE.Color();
  if (th.decor === 'grass') {
    // tufos de capim e samambaias
    const blade = new THREE.ConeGeometry(0.035, 1, 3);
    blade.translate(0, 0.5, 0);
    inst(blade, new THREE.MeshLambertMaterial({ color: 0xffffff }), 2600, (put) => {
      floorAt((x, y, z) => {
        for (let k = 0; k < 7; k++) {
          dummy.position.set(x + (R() - 0.5) * 0.35, y, z + (R() - 0.5) * 0.35);
          dummy.rotation.set((R() - 0.5) * 0.7, R() * 6, (R() - 0.5) * 0.7);
          const h = 0.07 + R() * 0.2;
          dummy.scale.set(1, h, 1);
          dummy.updateMatrix();
          put(dummy.matrix, col.setHSL(0.24 + R() * 0.08, 0.7, 0.3 + R() * 0.25));
        }
      }, 420);
    });
    const leaf = new THREE.PlaneGeometry(0.18, 0.6);
    leaf.translate(0, 0.3, 0);
    inst(leaf, new THREE.MeshLambertMaterial({ color: 0x5fb83a, side: THREE.DoubleSide }), 600, (put) => {
      floorAt((x, y, z) => {
        for (let k = 0; k < 6; k++) {
          dummy.position.set(x, y, z);
          dummy.rotation.set(0.7 + R() * 0.4, (k / 6) * 6.28 + R(), 0);
          dummy.scale.setScalar(0.7 + R() * 0.8);
          dummy.updateMatrix();
          put(dummy.matrix);
        }
      }, 90, (x, y, z) => map.field(x, y + 0.9, z) < 0.9);
    });
    // trepadeiras penduradas
    const vine = new THREE.CylinderGeometry(0.02, 0.02, 1, 4);
    vine.translate(0, -0.5, 0);
    inst(vine, new THREE.MeshLambertMaterial({ color: 0x4a9a2a }), 300, (put) => {
      for (let t = 0, T = Math.round(2000 * density); t < T; t++) {
        const n = nodes[(R() * nodes.length) | 0];
        const x = n.x + (R() - 0.5), z = n.z + (R() - 0.5);
        const c = map.ceilAbove(x, n.y, z);
        if (c - n.y < 1.6) continue;
        dummy.position.set(x, c + 0.05, z);
        dummy.rotation.set((R() - 0.5) * 0.3, 0, (R() - 0.5) * 0.3);
        dummy.scale.set(1, Math.min(0.5 + R() * 1.6, (c - n.y) * 0.6), 1);
        dummy.updateMatrix();
        put(dummy.matrix);
      }
    });
  } else if (th.decor === 'crystals') {
    // cristais que brilham nas paredes e no chão
    const cry = new THREE.OctahedronGeometry(0.16, 0);
    cry.scale(0.6, 1.8, 0.6);
    cry.translate(0, 0.2, 0);
    const spots = [];
    inst(cry, new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x3a2a8a, emissiveIntensity: 0.9 }), 900, (put) => {
      floorAt((x, y, z) => {
        const hue = R() < 0.5 ? 0.52 + R() * 0.06 : 0.76 + R() * 0.08;
        for (let k = 0; k < 5; k++) {
          dummy.position.set(x + (R() - 0.5) * 0.4, y - 0.05, z + (R() - 0.5) * 0.4);
          dummy.rotation.set((R() - 0.5) * 0.9, R() * 6, (R() - 0.5) * 0.9);
          dummy.scale.setScalar(0.6 + R() * 1.4);
          dummy.updateMatrix();
          put(dummy.matrix, col.setHSL(hue, 0.85, 0.62));
        }
        if (spots.length < 40 && R() < 0.4) spots.push({ x, y, z, hue });
      }, 170, (x, y, z) => map.field(x, y + 0.9, z) < 1.0);
    });
    for (const s of spots) glow(s.x, s.y + 0.4, s.z, new THREE.Color().setHSL(s.hue, 0.9, 0.6).getHex(), 1.6, 0.4);
  } else if (th.decor === 'flowers') {
    // florzinhas coloridas e cogumelos de pintinhas
    const petal = new THREE.CircleGeometry(0.12, 5);
    petal.rotateX(-Math.PI / 2);
    const stem = new THREE.CylinderGeometry(0.01, 0.012, 1, 4);
    stem.translate(0, 0.5, 0);
    const heads = [], stems = [];
    floorAt((x, y, z) => {
      for (let k = 0; k < 4; k++) {
        const px = x + (R() - 0.5) * 0.6, pz = z + (R() - 0.5) * 0.6, h = 0.18 + R() * 0.35;
        dummy.position.set(px, y, pz); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, h, 1); dummy.updateMatrix();
        stems.push(dummy.matrix.clone());
        dummy.position.set(px, y + h, pz); dummy.rotation.set((R() - 0.5) * 0.6, R() * 6, (R() - 0.5) * 0.6); dummy.scale.setScalar(0.8 + R() * 0.9); dummy.updateMatrix();
        heads.push({ m: dummy.matrix.clone(), c: new THREE.Color().setHSL([0.95, 0.12, 0.6, 0.83, 0.02][(R() * 5) | 0], 0.85, 0.62) });
      }
    }, 380);
    inst(stem, new THREE.MeshLambertMaterial({ color: 0x5aa83a }), stems.length || 1, (put) => stems.forEach((m) => put(m)));
    inst(petal, new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide, emissive: 0x302020 }), heads.length || 1, (put) => heads.forEach((h) => put(h.m, h.c)));
    const cap = new THREE.SphereGeometry(0.2, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    inst(cap, new THREE.MeshLambertMaterial({ color: 0xffffff }), 160, (put) => {
      floorAt((x, y, z) => {
        dummy.position.set(x, y + 0.12 + R() * 0.15, z);
        dummy.rotation.set((R() - 0.5) * 0.3, 0, (R() - 0.5) * 0.3);
        dummy.scale.setScalar(0.6 + R() * 1.3);
        dummy.updateMatrix();
        put(dummy.matrix, col.setHSL([0.0, 0.08, 0.55, 0.8][(R() * 4) | 0], 0.8, 0.55));
      }, 160, (x, y, z) => map.field(x, y + 0.9, z) < 0.9);
    });
  } else if (th.decor === 'amber') {
    // gotas de âmbar brilhante e seiva escorrendo
    const drop = new THREE.SphereGeometry(0.14, 8, 6);
    const spots = [];
    inst(drop, new THREE.MeshLambertMaterial({ color: 0xffb030, emissive: 0x8a4a00, emissiveIntensity: 1 }), 500, (put) => {
      floorAt((x, y, z) => {
        for (let k = 0; k < 3; k++) {
          dummy.position.set(x + (R() - 0.5) * 0.5, y + 0.05, z + (R() - 0.5) * 0.5);
          dummy.rotation.set(0, R() * 6, 0);
          const s = 0.5 + R() * 1.6;
          dummy.scale.set(s, s * (0.5 + R() * 0.6), s);
          dummy.updateMatrix();
          put(dummy.matrix);
        }
        if (spots.length < 30 && R() < 0.35) spots.push({ x, y, z });
      }, 170, (x, y, z) => map.field(x, y + 0.9, z) < 1.0);
    });
    for (const s of spots) glow(s.x, s.y + 0.3, s.z, 0xffa020, 1.4, 0.35);
  }
}

// partículas vivas perto de quem está olhando (vaga-lumes, poeira, pétalas, brasas...)
export class Ambience {
  constructor(scene, th, glowTex) {
    const p = th.particle;
    this.p = p;
    this.n = Math.max(8, Math.round(p.n * (th.particleDensity ?? 1) * qualityDensity()));
    this.R = rng(0x9e3779b9 ^ this.n);
    this.frame = 0;
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.n * 3);
    this.vel = new Float32Array(this.n * 3);
    this.ph = new Float32Array(this.n);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const size = { dust: 0.05, firefly: 0.11, mote: 0.08, petal: 0.09, ember: 0.07 }[p.kind] || 0.08;
    this.mat = new THREE.PointsMaterial({ map: glowTex, color: p.color, size, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.65, fog: false });
    this.pts = new THREE.Points(this.geo, this.mat);
    this.pts.frustumCulled = false;
    scene.add(this.pts);
    this.init = false;
  }

  // trocou de bioma: partículas do novo tema (vaga-lume, pétala, brasa...)
  setTheme(th) {
    if (!th || th.particle === this.p) return;
    this.p = th.particle;
    this.mat.color.set(this.p.color);
    this.mat.size = { dust: 0.05, firefly: 0.11, mote: 0.08, petal: 0.09, ember: 0.07 }[this.p.kind] || 0.08;
    this.mat.opacity = 0.65;
    this.init = false;
  }

  spawn(i, map, v, far) {
    for (let t = 0; t < 8; t++) {
      const a = this.R() * 6.28, d = far ? 6 + this.R() * 8 : 1.5 + this.R() * 12;
      const x = v.x + Math.cos(a) * d, z = v.z + Math.sin(a) * d, y = v.y + this.R() * 2.6;
      if (map.field(x, y, z) < 0.15) continue;
      this.pos.set([x, y, z], i * 3);
      const k = this.p.kind;
      const s = k === 'petal' ? 0.25 : k === 'ember' ? 0.35 : 0.15;
      this.vel.set([(this.R() - 0.5) * s, k === 'petal' ? -0.25 : k === 'ember' ? 0.35 : (this.R() - 0.5) * 0.1, (this.R() - 0.5) * s], i * 3);
      this.ph[i] = this.R() * 6.28;
      return;
    }
    this.pos.set([v.x, -99, v.z], i * 3);
  }

  update(dt, map, v, t) {
    if (!this.init) { for (let i = 0; i < this.n; i++) this.spawn(i, map, v, false); this.init = true; }
    const P = this.pos, V = this.vel, k = this.p.kind;
    for (let i = 0; i < this.n; i++) {
      const o = i * 3;
      const w = Math.sin(t * 1.3 + this.ph[i]);
      P[o] += (V[o] + (k === 'firefly' || k === 'mote' ? w * 0.25 : k === 'petal' ? w * 0.4 : 0)) * dt;
      P[o + 1] += (V[o + 1] + (k === 'firefly' ? Math.cos(t * 0.9 + this.ph[i]) * 0.2 : 0)) * dt;
      P[o + 2] += (V[o + 2] + (k === 'firefly' || k === 'mote' ? Math.cos(t * 1.1 + this.ph[i]) * 0.25 : 0)) * dt;
      const dx = P[o] - v.x, dz = P[o + 2] - v.z, dy = P[o + 1] - v.y;
      if (dx * dx + dz * dz > 15 * 15 || dy < -2.5 || dy > 4 || (((i + this.frame) & 3) === 0 && map.field(P[o], P[o + 1], P[o + 2]) < 0.02)) this.spawn(i, map, v, true);
    }
    this.frame++;
    this.geo.attributes.position.needsUpdate = true;
    // vaga-lume pisca
    if (k === 'firefly' || k === 'mote') this.mat.opacity = settings?.reduceEffects ? 0.55 : 0.5 + 0.2 * Math.sin(t * 3);
  }
}
