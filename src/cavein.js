// Desabamento vivo (Claude, v1.8.x): enquanto o formigueiro desaba, pedras
// caem do teto. Uma sombra no chão avisa ~1 s antes. Pedra na formiga: fica
// lenta e tonta. Pedra no monstro: atordoa (stunMonster, causa 'pedra').
// Cai mais rápido conforme o tempo acaba. Sem texto: só sombra, poeira e som.
import * as THREE from 'three';
import { fwdX, fwdZ } from './util.js';

export const CAVEIN = {
  WARN: 1.0,       // s de sombra antes do impacto
  FALL: 0.3,       // s caindo (fim da sombra)
  HIT_R: 0.95,     // raio do impacto
  MAX: 10,         // pedras ao mesmo tempo
  MAX_RAIN: 90,    // teto na chuva final (pool reaproveitado)
  GAP0: 1.5,       // intervalo no começo do desabamento
  GAP1: 0.45,      // intervalo no fim
  ANT_SLOW: 1.6,
  ANT_DAZE: 1.2,
  MONSTER_STUN: 1.4,
  STAY: 1.4,       // pedra fica no chão antes de afundar
};

export class CaveIn {
  constructor(g) {
    this.g = g;
    this.rocks = [];
    this.pool = [];
    this.t = 0.8;
    this.hits = { ant: 0, monster: 0 };
  }

  mesh() {
    if (this.pool.length) return this.pool.pop();
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), new THREE.MeshStandardMaterial({ color: 0x5b4330, roughness: 1, flatShading: true }));
    this.g.scene.add(shadow, rock);
    return { shadow, rock };
  }

  // frac: 0 começo, 1 fim. mult: 1 normal, 8 últimos 15s, 20 no zero (Mateus)
  update(dt, frac, mult = 1) {
    const g = this.g;
    this.t -= dt * mult;
    const cap = mult > 1 ? CAVEIN.MAX_RAIN : CAVEIN.MAX;
    while (this.t <= 0) {
      this.t += CAVEIN.GAP0 + (CAVEIN.GAP1 - CAVEIN.GAP0) * frac + g.R() * 0.35;
      if (this.rocks.length < cap) this.spawn(frac, mult);
    }
    for (let i = this.rocks.length - 1; i >= 0; i--) {
      const r = this.rocks[i];
      const k = g.now - r.born;
      const land = CAVEIN.WARN + CAVEIN.FALL;
      if (!r.hit && k >= land) this.impact(r);
      const fx = r.fx;
      if (k < land) {
        const w = Math.min(1, k / CAVEIN.WARN);
        fx.shadow.visible = true;
        fx.shadow.scale.setScalar(0.25 + w * (CAVEIN.HIT_R - 0.25));
        fx.shadow.material.opacity = 0.15 + 0.45 * w;
        const f = Math.max(0, (k - CAVEIN.WARN) / CAVEIN.FALL);
        fx.rock.visible = k >= CAVEIN.WARN;
        fx.rock.position.set(r.x, r.y + 0.35 + (1 - f * f) * 2.6, r.z);
      } else {
        fx.shadow.visible = false;
        const s = k - land;
        fx.rock.position.set(r.x, r.y + 0.3 - Math.max(0, s - CAVEIN.STAY) * 0.6, r.z);
        if (s > CAVEIN.STAY + 1) {
          fx.rock.visible = false;
          this.pool.push(fx);
          this.rocks.splice(i, 1);
        }
      }
      fx.rock.rotation.set(r.spin * k, r.spin * 0.7 * k, 0);
    }
  }

  spawn(frac, mult = 1) {
    const g = this.g;
    const ants = g.ants.filter((a) => a.alive && a.inGame);
    const m = g.monster;
    const viewer = g.viewer?.();
    const pool = mult > 1 && viewer && g.R() < 0.7 ? [viewer] : g.R() < 0.3 && m ? [m] : ants; // chuva cai no player
    if (!pool.length) return;
    const t = pool[(g.R() * pool.length) | 0];
    // mira um pouco à frente de quem corre; aperta o cerco no fim
    const lead = (t.speedNow || 0) * (0.7 + g.R() * 0.5);
    const ang = g.R() * Math.PI * 2, rad = g.R() * (mult > 1 ? 1.6 : 2.2 * (1 - frac * 0.5));
    const x = t.x + fwdX(t.yaw || 0) * lead + Math.cos(ang) * rad;
    const z = t.z + fwdZ(t.yaw || 0) * lead + Math.sin(ang) * rad;
    const y = g.map.floorNear(x, z, t.y + 0.3, 1, 2);
    if (y === null || y === undefined) return;
    const r = { x, y, z, born: g.now - (mult > 1 ? CAVEIN.WARN * g.R() : 0), land: g.now + CAVEIN.WARN + CAVEIN.FALL, hit: false, spin: 2 + g.R() * 4, fx: this.mesh() };
    r.fx.shadow.position.set(x, y + 0.04, z);
    r.fx.rock.visible = false;
    r.fx.rock.scale.setScalar(0.75 + g.R() * 0.5);
    this.rocks.push(r);
    // poeira caindo do teto: o aviso que se vê olhando pra cima
    g.debris?.emit(x, y + 2.8, z, 0x7a5a3c, 6, 0.4, -0.5);
  }

  impact(r) {
    const g = this.g;
    r.hit = true;
    const R2 = CAVEIN.HIT_R;
    for (const a of g.ants) {
      if (!a.alive || !a.inGame) continue;
      if (Math.hypot(a.x - r.x, a.z - r.z) > R2 + (a.radius || 0.3) || Math.abs(a.y - r.y) > 1.2) continue;
      a.slowUntil = Math.max(a.slowUntil || 0, g.now + CAVEIN.ANT_SLOW);
      a.dazeUntil = Math.max(a.dazeUntil || 0, g.now + CAVEIN.ANT_DAZE);
      this.hits.ant++;
      if (a === g.local) {
        g.sfx.ouch?.();
        if (!g.reduceFx()) g.shakeUntil = g.now + 0.35;
      }
    }
    const m = g.monster;
    if (m && Math.hypot(m.x - r.x, m.z - r.z) < R2 + 0.35 && Math.abs(m.y - r.y) < 1.6 && !g.stunImmune(m, true)) {
      if (g.stunMonster(m, CAVEIN.MONSTER_STUN, 'pedra', null)) this.hits.monster++;
    }
    g.debris?.emit(r.x, r.y + 0.25, r.z, 0x6b4e36, 18, 2.6, 2.2);
    g.burst?.emit(r.x, r.y + 0.3, r.z, 0x8a6a4a, 18, 2, 1.6);
    if (g.near(r)) {
      g.sfx.landThud?.();
      if (!g.reduceFx() && Math.hypot(g.viewer().x - r.x, g.viewer().z - r.z) < 6) g.shakeUntil = Math.max(g.shakeUntil || 0, g.now + 0.15);
    }
  }
}
