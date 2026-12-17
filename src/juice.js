import * as THREE from 'three';
// Recompensa na tela: pontos que pulam, faixas grandes nos momentos marcantes e o placar por categoria.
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
    this.pops.innerHTML = '';
    this.ban.className = '';
    this.streak = 0;
    this.streakT = 0;
  }

  // pontos para quem está jogando
  add(cat, pts, text) {
    const c = CATS[this.role][cat];
    if (!c) return;
    // sequência rápida rende bônus
    const now = performance.now();
    this.streak = now - this.streakT < 6000 ? this.streak + 1 : 1;
    this.streakT = now;
    const mult = this.streak >= 3 ? 1.5 : 1;
    pts = Math.round(pts * mult);
    this.cats[cat] += pts;
    this.total += pts;
    const d = document.createElement('div');
    d.innerHTML = `<b style="color:${c[1]}">+${pts}</b> ${text}${mult > 1 ? ` <i>x${this.streak}</i>` : ''}`;
    this.pops.prepend(d);
    while (this.pops.children.length > 5) this.pops.lastChild.remove();
    setTimeout(() => d.remove(), 2600);
  }

  // faixa grande no meio da tela
  banner(text, color = '#ffd34d', small = '') {
    const b = this.ban;
    b.innerHTML = `<span style="color:${color}">${text}</span>${small ? `<small>${small}</small>` : ''}`;
    b.className = '';
    void b.offsetWidth;
    b.className = 'on';
    clearTimeout(this.banT);
    this.banT = setTimeout(() => (b.className = ''), 2200);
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
