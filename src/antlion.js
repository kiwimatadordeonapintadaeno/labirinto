// Formiga-leão (Claude, v1.9): o 8º monstro.
// Funil: cava um funil de areia quase invisível. A formiga que pisa escorrega
// pro fundo e fica presa até MARTELAR pra subir (segurar sobe bem devagar).
// Areia: leque de areia à frente que deixa tonta, lenta e revelada.
// Passiva: o monstro sente quem está presa num funil, de qualquer distância.
import * as THREE from 'three';
import { fwdX, fwdZ } from './util.js';

export const ANTLION = {
  MAX_PITS: 4,
  PIT_R: 1.15,        // raio que prende (assinatura: funil grande)
  SUCK_R: 2.8,        // assinatura: suga quem passa perto
  SUCK: 2.6,          // m/s de succao
  PRESS: 0.1,         // subida por toque (5 toques/s ~ 2 s)
  HOLD: 0.1,          // subida por segundo segurando (10 s: martelar é muito melhor)
  BOT: 0.3,           // subida por segundo das bots
  PULL: 3.2,          // m/s puxando pro fundo
  SAFE: 1.2,          // s sem cair de novo depois de sair
  SPRAY_LEN: 7, SPRAY_COS: Math.cos(0.42),
  DAZE: 2.5, SLOW: 1.5, REVEAL: 1.5,
};

export class AntLion {
  constructor(g) {
    this.g = g;
    this.pits = [];
    this.tex = null;
  }

  texture() {
    if (this.tex) return this.tex;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    if (x && x.createRadialGradient) {
      const gr = x.createRadialGradient(64, 64, 4, 64, 64, 64);
      gr.addColorStop(0, 'rgba(20,12,4,0.95)');
      gr.addColorStop(0.45, 'rgba(90,64,34,0.7)');
      gr.addColorStop(0.8, 'rgba(150,118,72,0.35)');
      gr.addColorStop(1, 'rgba(150,118,72,0)');
      x.fillStyle = gr;
      x.fillRect(0, 0, 128, 128);
    }
    this.tex = new THREE.CanvasTexture(c);
    return this.tex;
  }

  dig(m) {
    const g = this.g, fx = fwdX(m.yaw), fz = fwdZ(m.yaw);
    let x = m.x + fx * 1.3, z = m.z + fz * 1.3;
    let y = g.map.floorNear(x, z, m.y);
    if (y === null || !g.map.walkable(x, y, z, 0.4)) { x = m.x; z = m.z; y = m.y; }
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(1.15, 24), new THREE.MeshBasicMaterial({ map: this.texture(), transparent: true, opacity: 0.75, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y + 0.035, z);
    g.scene.add(mesh);
    const pit = { x, y, z, mesh, ant: null, climb: 0 };
    this.pits.push(pit);
    if (this.pits.length > ANTLION.MAX_PITS) this.removePit(this.pits.find((p) => !p.ant) || this.pits[0]);
    g.debris?.emit(x, y + 0.2, z, 0x9a7a4c, 14, 1.8, 1.4);
    g.near(m) && g.sfx.noise?.(0.6, 400, 0.25, 0.7);
  }

  spray(m) {
    const g = this.g, fx = fwdX(m.yaw), fz = fwdZ(m.yaw);
    for (let i = 1; i <= 6; i++) g.burst?.emit(m.x + fx * i, m.y + 0.5, m.z + fz * i, 0xc8a060, 10, 1.6 + i * 0.2, 0.6);
    g.near(m) && g.sfx.noise?.(0.7, 2200, 0.3, 0.6);
    for (const a of g.ants) {
      if (!a.alive || a.hidden) continue;
      const vx = a.x - m.x, vz = a.z - m.z, d = Math.hypot(vx, vz);
      if (d > ANTLION.SPRAY_LEN || d < 0.01 || Math.abs(a.y - m.y) > 1.6) continue;
      if ((vx * fx + vz * fz) / d < ANTLION.SPRAY_COS || !g.map.sees(m, a)) continue;
      a.dazeUntil = Math.max(a.dazeUntil || 0, g.now + ANTLION.DAZE);
      a.slowUntil = Math.max(a.slowUntil || 0, g.now + ANTLION.SLOW);
      g.reveal(a, ANTLION.REVEAL, 'areia da formiga-leão');
    }
  }

  // chamado no passo de cada formiga, depois do mashTick. true = presa no funil.
  climbStep(e, inp, dt) {
    const g = this.g;
    if (e.kind !== 'ant') return false;
    const pit = e.pit;
    if (!pit) {
      if (!e.alive || e.hidden || e.state !== 'ok' || g.now < (e.pitSafeUntil || 0)) return false;
      // assinatura formiga-leao: o funil SUGA quem passa perto (da pra lutar contra)
      for (const p of this.pits) {
        if (p.ant || Math.abs(e.y - p.y) > 1) continue;
        const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz);
        if (d > ANTLION.SUCK_R || d <= ANTLION.PIT_R) continue;
        const k = ANTLION.SUCK * (1 - d / ANTLION.SUCK_R) * dt;
        g.move(e, (dx / d) * k, (dz / d) * k);
        if (e === g.local && g.R() < dt * 3) g.ui.toast('O funil está te sugando!', 'bad', 1.2);
      }
      for (const p of this.pits) {
        if (p.ant || Math.hypot(e.x - p.x, e.z - p.z) > ANTLION.PIT_R || Math.abs(e.y - p.y) > 1) continue;
        p.ant = e; p.climb = 0; e.pit = p;
        g.reveal(e, 1.5, 'caiu no funil');
        g.debris?.emit(p.x, p.y + 0.2, p.z, 0x9a7a4c, 20, 2, 1.6);
        if (g.near(e)) g.sfx.noise?.(0.5, 500, 0.3, 0.8);
        if (e === g.local) g.ui.toast('Funil! Martele pra subir', 'bad', 1.8);
        return true;
      }
      return false;
    }
    // presa: escorrega pro fundo e sobe martelando
    if (!e.alive || e.state !== 'ok') { this.free(e); return false; }
    const dx = pit.x - e.x, dz = pit.z - e.z, d = Math.hypot(dx, dz);
    if (d > 0.05) { const k = Math.min(1, (ANTLION.PULL * dt) / d); e.x += dx * k; e.z += dz * k; }
    pit.climb += e.ctrl ? ANTLION.BOT * dt : Math.min(inp.presses || 0, 3) * ANTLION.PRESS + (inp.interact ? ANTLION.HOLD * dt : 0);
    if (g.R() < dt * 2) g.reveal(e, 0.6, 'presa no funil'); // passiva: o monstro sente
    if (pit.climb >= 1) {
      this.free(e);
      e.pitSafeUntil = g.now + ANTLION.SAFE;
      g.debris?.emit(e.x, e.y + 0.2, e.z, 0x9a7a4c, 16, 2.4, 2);
      this.removePit(pit); // funil desmorona quando alguém sai
    }
    return true;
  }

  free(e) {
    if (e.pit) e.pit.ant = null;
    e.pit = null;
  }

  removePit(p) {
    if (!p) return;
    if (p.ant) this.free(p.ant);
    this.g.scene.remove(p.mesh);
    p.mesh.geometry.dispose();
    p.mesh.material.dispose();
    const i = this.pits.indexOf(p);
    if (i >= 0) this.pits.splice(i, 1);
  }
}
