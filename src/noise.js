// Correr faz barulho (Claude, issue #2): formiga correndo perto do monstro
// JOGADOR solta um anel de onda no chão. Diz onde, não quem. Aparece através
// das paredes (é som). O bot monstro já ouvia isso em ai.js (heard < 8,5 m);
// isto só dá ao humano a mesma informação. Sem texto na tela.
import * as THREE from 'three';

export const NOISE = {
  RANGE: 12,     // m até onde o monstro "ouve" a corrida
  EVERY: 0.6,    // s entre anéis da mesma formiga
  LIFE: 0.9,     // s de vida do anel
  R0: 0.3, R1: 1.7,
  MAX: 12,
};

export class NoiseRings {
  constructor(g) {
    this.g = g;
    this.rings = [];
    this.pool = [];
    this.next = new Map(); // formiga -> quando pode soltar o próximo anel
    this.count = 0;        // total de anéis (teste)
  }

  mesh() {
    if (this.pool.length) return this.pool.pop();
    const m = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 32), new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = 20;
    this.g.scene.add(m);
    return m;
  }

  // quem está fazendo barulho agora (regra pura, testável)
  loud(a) {
    return a.alive && a.inGame && !a.hidden && (a.state === 'ok' || a.state === 'hurt') && (a.running || a.slideT > 0) && (a.speedNow || 0) > 0.5;
  }

  update(dt) {
    const g = this.g, m = g.local;
    if (g.role === 'monster' && m && m.kind === 'monster') {
      for (const a of g.ants) {
        if (!this.loud(a) || g.waterfall?.near(a)) continue; // cachoeira abafa a corrida
        if (Math.hypot(a.x - m.x, a.z - m.z) > NOISE.RANGE || Math.abs(a.y - m.y) > 6) continue;
        if (g.now < (this.next.get(a) || 0)) continue;
        this.next.set(a, g.now + NOISE.EVERY);
        if (this.rings.length >= NOISE.MAX) continue;
        const mesh = this.mesh();
        mesh.position.set(a.x, a.y + 0.06, a.z);
        mesh.visible = true;
        this.rings.push({ mesh, born: g.now });
        this.count++;
      }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i], k = (g.now - r.born) / NOISE.LIFE;
      if (k >= 1) {
        r.mesh.visible = false;
        this.pool.push(r.mesh);
        this.rings.splice(i, 1);
        continue;
      }
      r.mesh.scale.setScalar(NOISE.R0 + (NOISE.R1 - NOISE.R0) * Math.sqrt(k));
      r.mesh.material.opacity = 0.55 * (1 - k);
    }
  }
}
