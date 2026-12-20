// v2.2 (ordem do Mateus, #13): aranha distinta.
// - Teia no chão virou PASSIVA: a cada 8 s caminhando ela solta uma sozinha.
// - O botão arma uma ARMADILHA de teia (fios verticais no túnel). A formiga que
//   encostar é enrolada e fica PENDURADA DE CABEÇA PRA BAIXO, visível através
//   das paredes por 12 s, e só sai MARTELANDO (pedido: clicar várias vezes).
import * as THREE from 'three';
import { fwdX, fwdZ } from './util.js';

export const WEBTRAP = {
  PASSIVE_EVERY: 8,   // s caminhando entre teias de chão
  REACH: 0.9,         // m: encostou, enrolou
  MAX: 3,             // armadilhas armadas ao mesmo tempo
  REVEAL: 12,         // s visível através das paredes
  PRESSES: 14,        // toques pra se soltar (humana)
  BOT_RATE: 3.2,      // toques/s do bot
  MAX_TIME: 12,       // s: depois disso os fios cedem sozinhos (nunca trava a partida)
  LIFT: 0.75,         // m: altura da formiga pendurada
};

export class WebTraps {
  constructor(g) {
    this.g = g;
    this.traps = [];
  }

  // regra pura: aranha andando acumula tempo; a cada 8 s, uma teia de chão
  walkTick(m, dt) {
    if (m.type !== 'aranha' || !m.alive) return false;
    if ((m.speedNow || 0) < 0.5 || m.carrying) return false;
    m.webWalk = (m.webWalk || 0) + dt;
    if (m.webWalk < WEBTRAP.PASSIVE_EVERY) return false;
    m.webWalk = 0;
    return true;
  }

  mesh(x, y, z, yaw) {
    const g = this.g;
    if (!g.scene || !g.webTex) return null;
    const mat = new THREE.MeshBasicMaterial({ map: g.webTex, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.5), mat);
    m.position.set(x, y + 0.75, z);
    m.rotation.y = yaw;
    g.scene.add(m);
    return m;
  }

  // botão da aranha: arma a armadilha logo à frente, atravessando o túnel
  place(m) {
    const g = this.g;
    let x = m.x + fwdX(m.yaw) * 1.3, z = m.z + fwdZ(m.yaw) * 1.3;
    let y = g.map.floorNear ? g.map.floorNear(x, z, m.y) : m.y;
    if (y === null || (g.map.walkable && !g.map.walkable(x, y, z, 0.4))) { x = m.x; z = m.z; y = m.y; }
    const t = { x, y, z, yaw: m.yaw, mesh: this.mesh(x, y, z, m.yaw), born: g.now };
    this.traps.push(t);
    if (this.traps.length > WEBTRAP.MAX) this.remove(this.traps[0]);
    return t;
  }

  remove(t) {
    const i = this.traps.indexOf(t);
    if (i >= 0) this.traps.splice(i, 1);
    if (t.mesh) { this.g.scene.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh.material.dispose(); }
  }

  wrap(a, t) {
    const g = this.g;
    a.wrapped = { until: g.now + WEBTRAP.MAX_TIME, presses: 0, need: WEBTRAP.PRESSES, x: t.x, y: t.y, z: t.z };
    a.x = t.x; a.z = t.z; a.y = t.y;
    a.running = false; a.speedNow = 0;
    if (a.egg) g.dropEgg?.(a);
    g.reveal(a, WEBTRAP.REVEAL, 'enrolada na teia');
    a.wrapRevealUntil = g.now + WEBTRAP.REVEAL; // através das paredes, sem limite de distância
    g.near(a) && g.sfx.web();
    if (a === g.local) g.ui.toast('Enrolada! Martele pra se soltar', 'bad', 2.5);
    this.remove(t);
  }

  unwrap(a, freed = true) {
    const g = this.g;
    a.wrapped = null;
    a.wrapRevealUntil = Math.min(a.wrapRevealUntil || 0, g.now + (freed ? 1 : 0));
    if (freed) {
      a.safeUntil = Math.max(a.safeUntil || 0, g.now + 0.3);
      g.near(a) && g.sfx.tearLeaf?.();
      if (a === g.local) g.ui.toast('Livre!', 'good', 1.2);
    }
  }

  // passo da formiga enrolada: parada, só martela. true = consumiu o passo.
  step(a, inp, dt) {
    const w = a.wrapped;
    if (!w) return false;
    if (!a.alive || (a.state !== 'ok' && a.state !== 'hurt')) { this.unwrap(a, false); return false; }
    a.x = w.x; a.z = w.z; a.y = w.y;
    a.speedNow = 0; a.running = false;
    const n = a.ctrl ? WEBTRAP.BOT_RATE * dt : Math.min(inp.presses || 0, 6); // E/botão de ação contam toques
    w.presses += n;
    if (w.presses >= WEBTRAP.PRESSES || this.g.now >= w.until) this.unwrap(a, true);
    return true;
  }

  update() {
    const g = this.g;
    for (const t of [...this.traps])
      for (const a of g.ants) {
        if (!a.alive || a.hidden || a.wrapped || (a.state !== 'ok' && a.state !== 'hurt')) continue;
        if (Math.hypot(a.x - t.x, a.z - t.z) > WEBTRAP.REACH || Math.abs(a.y - t.y) > 1.2) continue;
        this.wrap(a, t);
        break;
      }
  }

  clear() { for (const t of [...this.traps]) this.remove(t); }
}
