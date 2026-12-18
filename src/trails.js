// Linha-guia: com o monstro carregando, uma faixa discreta com chevrons pelo
// chão até cada lugar de enterro. Cheiro, não neon: estreita, translúcida e
// sem blending aditivo. O melhor caminho se distingue por FORMA também
// (mais largo, chevron duplo na textura, mais claro), não só por cor —
// funciona para quem não distingue vermelho/verde.
import * as THREE from 'three';
import { settings } from './settings.js';

const MAXQ = 1800;   // quads
const STEP = 0.65;   // comprimento de cada pedaço da faixa
const W = 0.13;      // meia largura (caminho comum)
const W_BEST = 0.19; // meia largura do melhor caminho

function arrowTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 32;
  const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 0, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.28)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 32);
  // chevron duplo + bordas tracejadas: direção legível sem depender de cor
  x.fillStyle = '#fff';
  for (const ox of [6, 30]) {
    x.beginPath();
    x.moveTo(ox, 4); x.lineTo(ox + 20, 16); x.lineTo(ox, 28); x.lineTo(ox + 9, 16);
    x.closePath();
    x.fill();
  }
  x.fillRect(0, 1, 26, 3);
  x.fillRect(38, 28, 26, 3);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  return t;
}

export class BurialTrails {
  constructor(g) {
    this.g = g;
    this.paths = [];
    this.next = 0;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAXQ * 4 * 3);
    this.uv = new Float32Array(MAXQ * 4 * 2);
    this.col = new Float32Array(MAXQ * 4 * 3);
    const idx = new Uint32Array(MAXQ * 6);
    for (let q = 0; q < MAXQ; q++) idx.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4 + 2, q * 4 + 1, q * 4 + 3], q * 6);
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    geo.setDrawRange(0, 0);
    this.tex = arrowTexture();
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      map: this.tex, vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide,
      fog: true, polygonOffset: true, polygonOffsetFactor: -4,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.mesh.visible = false;
    g.scene.add(this.mesh);
  }

  rebuild() {
    const g = this.g, m = g.monster, map = g.map;
    const paths = [];
    for (const s of g.spots) {
      if (s.ant) continue;
      const tgt = { x: s.x + s.nx * 0.6, y: s.y, z: s.z + s.nz * 0.6 };
      const p = map.findPath(m, tgt, false, true);
      if (!p || !p.length) continue;
      const full = [{ x: m.x, y: m.y, z: m.z }, ...p];
      // suaviza os cantos
      for (let it = 0; it < 2; it++)
        for (let i = 1; i < full.length - 1; i++) {
          const a = full[i - 1], b = full[i], c = full[i + 1];
          full[i] = { x: (a.x + b.x * 2 + c.x) / 4, y: (a.y + b.y * 2 + c.y) / 4, z: (a.z + b.z * 2 + c.z) / 4 };
        }
      let len = 0;
      for (let i = 1; i < full.length; i++) len += Math.hypot(full[i].x - full[i - 1].x, full[i].z - full[i - 1].z);
      paths.push({ full, len });
    }
    paths.sort((a, b) => a.len - b.len);
    this.fill(paths);
  }

  fill(paths) {
    const map = this.g.map;
    let q = 0;
    paths.forEach((p, k) => {
      const best = k === 0;
      // melhor: âmbar claro e largo; outros: azul-acinzentado e estreito
      const cr = best ? 1 : 0.45, cg = best ? 0.72 : 0.55, cb = best ? 0.3 : 0.85;
      const amp = (best ? 0.75 : 0.4) * (settings?.reduceEffects ? 0.8 : 1) * (settings?.colorblind ? 1.3 : 1);
      const wHalf = best ? W_BEST : W;
      // amostra a cada STEP, colando no chão
      const pts = [];
      let d = 0;
      for (let i = 1; i < p.full.length; i++) {
        const a = p.full[i - 1], b = p.full[i];
        const seg = Math.hypot(b.x - a.x, b.z - a.z) || 0.001;
        for (let u = 0; u < seg; u += STEP) {
          const f = u / seg, x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f, yy = a.y + (b.y - a.y) * f;
          const fl = map.floorNear(x, z, yy + 0.6, 1.2, 2);
          pts.push({ x, z, y: (fl ?? yy) + 0.07, d: d + u });
        }
        d += seg;
      }
      for (let i = 1; i < pts.length && q < MAXQ; i++) {
        const a = pts[i - 1], b = pts[i];
        if (a.d < 1) continue;
        const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
        const sx = (-dz / l) * wHalf, sz = (dx / l) * wHalf;
        const fadeA = Math.min(1, (a.d - 1) / 2.5) * amp, fadeB = Math.min(1, (b.d - 1) / 2.5) * amp;
        const P = this.pos, o = q * 12;
        P[o] = a.x + sx; P[o + 1] = a.y; P[o + 2] = a.z + sz;
        P[o + 3] = a.x - sx; P[o + 4] = a.y; P[o + 5] = a.z - sz;
        P[o + 6] = b.x + sx; P[o + 7] = b.y; P[o + 8] = b.z + sz;
        P[o + 9] = b.x - sx; P[o + 10] = b.y; P[o + 11] = b.z - sz;
        const U = this.uv, u = q * 8, ua = a.d / 1.0, ub = b.d / 1.0;
        U[u] = ua; U[u + 1] = 1; U[u + 2] = ua; U[u + 3] = 0; U[u + 4] = ub; U[u + 5] = 1; U[u + 6] = ub; U[u + 7] = 0;
        const C = this.col, c = q * 12;
        for (let v = 0; v < 4; v++) {
          const f = v < 2 ? fadeA : fadeB;
          C[c + v * 3] = cr * f; C[c + v * 3 + 1] = cg * f; C[c + v * 3 + 2] = cb * f;
        }
        q++;
      }
    });
    const geo = this.mesh.geometry;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.uv.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    geo.setDrawRange(0, q * 6);
  }

  update(dt) {
    const g = this.g, m = g.monster;
    const on = g.local === m && !!m.carrying;
    this.mesh.visible = on;
    if (!on) { this.next = 0; return; }
    if (g.now >= this.next) { this.next = g.now + 0.8; this.rebuild(); }
    if (!settings?.reduceEffects) this.tex.offset.x -= dt * 1.4; // chevrons correm devagar p/ o enterro
  }
}
