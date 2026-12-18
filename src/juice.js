import * as THREE from 'three';
import { settings } from './settings.js';
// Pontos contam em silêncio durante a partida (só aparecem no fim) e a faixa
// discreta marca só as fases. Sem pops, sem sequência/bônus de rapidez.
const CATS = {
  ant: { obj: ['Objetivo', '#ffd34d'], alt: ['Resgate', '#58ffc8'], cor: ['Coragem', '#ff8a5a'], sob: ['Sobrevivência', '#8ab8ff'] },
  monster: { caca: ['Caça', '#ff5a4a'], bru: ['Brutalidade', '#ff9a3a'], sac: ['Enterro', '#c88aff'], dev: ['Pressão', '#ffd34d'] },
};

export class Juice {
  constructor(role) {
    this.role = role;
    this.cats = {};
    for (const k of Object.keys(CATS[role])) this.cats[k] = 0;
    this.total = 0;
    this.pops = document.getElementById('pops');
    this.ban = document.getElementById('banner');
    if (this.pops) this.pops.innerHTML = '';
    this.ban.className = '';
  }

  // pontos para quem está jogando: só somam, sem nada na tela durante a partida
  add(cat, pts, _text) {
    const c = CATS[this.role][cat];
    if (!c || !Number.isFinite(pts)) return;
    pts = Math.round(pts);
    this.cats[cat] += pts;
    this.total += pts;
  }

  // faixa discreta de fase (CSS menor, sem escala gigante)
  banner(text, color = '#ffd34d', small = '') {
    const b = this.ban;
    b.innerHTML = `<span style="color:${color}">${text}</span>${small ? `<small>${small}</small>` : ''}`;
    b.className = '';
    void b.offsetWidth;
    b.className = settings.reduceEffects ? 'on reduced' : 'on';
    clearTimeout(this.banT);
    this.banT = setTimeout(() => (b.className = ''), settings.reduceEffects ? 2600 : 2200);
  }

  summary() {
    return Object.entries(this.cats).map(([k, v]) => ({ name: CATS[this.role][k][0], color: CATS[this.role][k][1], v }));
  }
}

// estouro de partículas (golpe, ovo, resgate)
export class Burst {
  constructor(scene, glowTex, max = 300) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.i = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: glowTex, size: 0.16, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.pts.frustumCulled = false;
    this.pts.userData.looked = true;
    this.pts.renderOrder = 8;
    scene.add(this.pts);
    for (let k = 0; k < max; k++) this.pos[k * 3 + 1] = -999;
  }

  emit(x, y, z, color, n = 30, speed = 4, up = 2.5) {
    if (settings.reduceEffects) return; // sem partículas
    if (settings.quality === 'low' || settings.quality === 'retro') n = Math.ceil(n / 3);
    else if (settings.quality === 'med') n = Math.ceil(n * 0.7);
    const c = new THREE.Color(color);
    for (let k = 0; k < n; k++) {
      const i = this.i;
      this.i = (this.i + 1) % this.max;
      this.pos.set([x, y, z], i * 3);
      const a = Math.random() * 6.283, s = speed * (0.3 + Math.random() * 0.7);
      this.vel.set([Math.cos(a) * s, up * (0.4 + Math.random()), Math.sin(a) * s], i * 3);
      this.life[i] = 0.5 + Math.random() * 0.5;
      this.col.set([c.r, c.g, c.b], i * 3);
    }
  }

  update(dt) {
    let any = false;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt;
      const o = i * 3;
      this.vel[o + 1] -= 9 * dt;
      this.pos[o] += this.vel[o] * dt; this.pos[o + 1] += this.vel[o + 1] * dt; this.pos[o + 2] += this.vel[o + 2] * dt;
      this.col[o] *= 0.985; this.col[o + 1] *= 0.985; this.col[o + 2] *= 0.985;
      if (this.life[i] <= 0) this.pos[o + 1] = -999;
    }
    if (any) { this.pts.geometry.attributes.position.needsUpdate = true; this.pts.geometry.attributes.color.needsUpdate = true; }
  }
}

// v1.5.0: fragmentos sólidos (folha rasgando, lasca de galho, pedrinha) —
// pool instanciado com teto, sem alocação por frame e sem luz nova.
// Qualidade baixa/reduzir efeitos diminui a contagem, nunca zera o feedback.
export class Debris {
  constructor(scene, max = 120) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.rot = new Float32Array(max * 3);
    this.rotVel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.scale = new Float32Array(max);
    this.i = 0;
    this.dummy = new THREE.Object3D();
    this.color = new THREE.Color();
    this.color2 = new THREE.Color();
    const geo = new THREE.TetrahedronGeometry(0.06);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff }), max);
    this.mesh.instanceMatrix.setUsage?.(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.userData.looked = true;
    for (let k = 0; k < max; k++) {
      this.dummy.position.set(0, -999, 0);
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(k, this.dummy.matrix);
      this.mesh.setColorAt(k, this.color.setHex(0xffffff));
    }
    scene.add(this.mesh);
  }

  aliveCount() {
    let n = 0;
    for (let k = 0; k < this.max; k++) if (this.life[k] > 0) n++;
    return n;
  }

  emit(x, y, z, color, n = 14, speed = 2.2, up = 1.6) {
    if (settings.quality === 'low' || settings.quality === 'retro') n = Math.ceil(n / 3);
    else if (settings.quality === 'med') n = Math.ceil(n * 0.7);
    if (settings.reduceEffects) n = Math.max(2, Math.ceil(n / 4));
    this.color.setHex(color);
    for (let k = 0; k < n; k++) {
      const i = this.i;
      this.i = (this.i + 1) % this.max; // teto rígido: recicla o mais antigo
      const o = i * 3;
      this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z;
      const a = Math.random() * 6.283, s = speed * (0.25 + Math.random() * 0.85);
      this.vel[o] = Math.cos(a) * s;
      this.vel[o + 1] = up * (0.3 + Math.random() * 0.9);
      this.vel[o + 2] = Math.sin(a) * s;
      this.rot[o] = Math.random() * 6.28; this.rot[o + 1] = Math.random() * 6.28; this.rot[o + 2] = 0;
      this.rotVel[o] = (Math.random() - 0.5) * 14;
      this.rotVel[o + 1] = (Math.random() - 0.5) * 14;
      this.life[i] = this.maxLife[i] = 0.55 + Math.random() * 0.55;
      this.scale[i] = 0.7 + Math.random() * 1.1;
      const jitter = 0.75 + Math.random() * 0.5;
      this.mesh.setColorAt(i, this.color2.copy(this.color).multiplyScalar(jitter));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt) {
    let any = false;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt;
      const o = i * 3;
      this.vel[o + 1] -= 7.5 * dt;
      const drag = Math.exp(-dt * 1.6);
      this.vel[o] *= drag; this.vel[o + 2] *= drag;
      this.pos[o] += this.vel[o] * dt;
      this.pos[o + 1] += this.vel[o + 1] * dt;
      this.pos[o + 2] += this.vel[o + 2] * dt;
      this.rot[o] += this.rotVel[o] * dt;
      this.rot[o + 1] += this.rotVel[o + 1] * dt;
      const fade = Math.min(1, Math.max(0, this.life[i]) / (this.maxLife[i] * 0.4));
      this.dummy.position.set(this.pos[o], this.life[i] > 0 ? this.pos[o + 1] : -999, this.pos[o + 2]);
      this.dummy.rotation.set(this.rot[o], this.rot[o + 1], this.rot[o + 2]);
      this.dummy.scale.setScalar(this.scale[i] * fade);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
