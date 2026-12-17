// Bots: produzem o mesmo "input" que um jogador humano. Para o online, basta
// trocar um bot por um controlador que recebe o input pela rede.
import { angDiff, yawTo } from './util.js';
import { emptyInput } from './controls.js';

const hyp = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function steer(e, inp, tx, tz, dt, turn = 7) {
  const want = yawTo(tx - e.x, tz - e.z);
  const d = angDiff(e.yaw, want);
  inp.dyaw = d * Math.min(1, dt * turn);
  inp.mz = Math.abs(d) < 1.1 ? 1 : 0.2;
}

class PathFollower {
  constructor() { this.path = null; }
  set(g, e, x, z) {
    this.path = g.map.findPath(e.x, e.z, x, z, e.kind === 'ant');
    this.failed = !this.path;
    if (!this.path) this.path = [{ x, z }];
  }
  follow(e, inp, dt, turn) {
    if (!this.path || !this.path.length) return false;
    let p = this.path[0];
    if (Math.hypot(p.x - e.x, p.z - e.z) < 0.55) {
      this.path.shift();
      if (!this.path.length) return false;
      p = this.path[0];
    }
    steer(e, inp, p.x, p.z, dt, turn);
    return true;
  }
}

class Stuck {
  constructor() { this.t = 0; this.last = null; }
  check(e, dt) {
    this.t += dt;
    if (this.t < 1.5) return false;
    this.t = 0;
    const was = this.last;
    this.last = { x: e.x, z: e.z };
    return was && hyp(was, e) < 0.4;
  }
}

export class AntBot {
  constructor() {
    this.pf = new PathFollower();
    this.mode = '';
    this.repath = 0;
    this.flee = 0;
    this.egg = null;
    this.seenT = 0;
    this.react = 0.25 + Math.random() * 0.45;
    this.brave = Math.random();
    this.stuck = new Stuck();
  }

  update(e, g, dt) {
    const inp = emptyInput();
    const m = g.monster;
    this.repath -= dt;
    // carregada ou enterrada: se debate e espera
    if (e.state === 'carried' || e.state === 'buried') { inp.interact = true; return inp; }
    if (e.state === 'down') {
      // rasteja na direção da colega de pé mais próxima
      let mate = null, md = 1e9;
      for (const a of g.ants) if (a !== e && a.alive && hyp(a, e) < md) { md = hyp(a, e); mate = a; }
      if (mate && md > 1) {
        if (this.repath <= 0) { this.repath = 1.5; this.pf.set(g, e, mate.x, mate.z); }
        this.pf.follow(e, inp, dt);
      }
      return inp;
    }
    const dm = hyp(e, m);
    const sees = dm < (m.camo ? 2.5 : 14) && g.map.los(e.x, e.z, m.x, m.z);
    const hears = dm < 4.5 && !m.camo;
    this.seenT = sees || hears ? this.seenT + dt : 0;
    if (this.seenT > this.react) {
      if (this.flee <= 0) this.repath = 0;
      this.flee = 3 + this.brave;
    }
    if (this.stuck.check(e, dt) && !e.collecting) {
      this.repath = 0;
      e.yaw += Math.PI * (Math.random() - 0.5);
    }

    if (this.flee > 0) {
      this.flee -= dt;
      this.mode = 'flee';
      if (this.repath <= 0) {
        this.repath = 0.9;
        const t = this.fleeTarget(e, g, m);
        this.pf.set(g, e, t.x, t.z);
      }
      if (!this.pf.follow(e, inp, dt, 9)) this.repath = 0;
      inp.sprint = dm < 9 || e.state === 'hurt';
      return inp;
    }

    // resgate: levantar caída / desenterrar
    const victim = this.pickVictim(e, g);
    if (victim) {
      const p = victim.state === 'buried' ? victim.spot : victim;
      if (hyp(e, p) < 1.3) {
        inp.dyaw = angDiff(e.yaw, yawTo(p.x - e.x, p.z - e.z)) * Math.min(1, dt * 8);
        inp.interact = true;
        inp.target = victim;
        return inp;
      }
      if (this.mode !== 'rescue' || this.repath <= 0) {
        this.mode = 'rescue';
        this.repath = 1.5;
        this.pf.set(g, e, p.x, p.z);
      }
      if (!this.pf.follow(e, inp, dt)) steer(e, inp, p.x, p.z, dt);
      inp.sprint = victim.state === 'buried' && victim.buryT < 15 && e.stamina > 1;
      return inp;
    }

    if (g.exitOpen) {
      if (this.mode !== 'exit' || this.repath <= 0) {
        this.mode = 'exit';
        this.repath = 2;
        this.pf.set(g, e, g.map.exit.x, g.map.exit.z);
      }
      if (!this.pf.follow(e, inp, dt)) steer(e, inp, g.map.exit.x, g.map.exit.z, dt);
      inp.sprint = e.stamina > 1.5;
      return inp;
    }

    if (!this.egg || this.egg.taken) {
      this.egg = g.pickEggFor(e);
      this.repath = 0;
    }
    const egg = this.egg;
    if (!egg) return inp;
    if (hyp(e, egg) < 1.2) {
      inp.dyaw = angDiff(e.yaw, yawTo(egg.x - e.x, egg.z - e.z)) * Math.min(1, dt * 8);
      inp.interact = true;
      inp.target = egg;
      return inp;
    }
    if (this.mode !== 'egg' || this.repath <= 0) {
      this.mode = 'egg';
      this.repath = 3;
      this.pf.set(g, e, egg.x, egg.z);
    }
    if (!this.pf.follow(e, inp, dt)) steer(e, inp, egg.x, egg.z, dt);
    return inp;
  }

  pickVictim(e, g) {
    let best = null, bs = 1e9;
    for (const v of g.ants) {
      if (v === e || (v.state !== 'down' && v.state !== 'buried')) continue;
      const p = v.state === 'buried' ? v.spot : v;
      const dm = hyp(p, g.monster);
      const urgent = v.state === 'buried' && v.buryT < 14;
      if (dm < 7 && !urgent) continue; // monstro vigiando de perto
      // só a colega de pé mais próxima vai (ou mais uma se for urgente)
      const closer = g.ants.filter((a) => a !== e && a.alive && hyp(a, p) < hyp(e, p)).length;
      if (closer > (urgent ? 1 : 0)) continue;
      const s = hyp(e, p) - (urgent ? 20 : 0);
      if (s < bs) { bs = s; best = v; }
    }
    return best;
  }

  fleeTarget(e, g, m) {
    const dm = Math.max(hyp(e, m), 0.1);
    let best = null, bs = -1e9;
    const cands = [...g.map.shortcuts];
    for (let i = 0; i < 28; i++) cands.push(g.map.randomPoint());
    for (const p of cands) {
      const d = hyp(p, e);
      if (d < 3 || d > 18) continue;
      const away = ((p.x - e.x) * (e.x - m.x) + (p.z - e.z) * (e.z - m.z)) / (d * dm);
      const s = hyp(p, m) - d * 0.3 + away * 7 + (g.map.antOnlyAt(p.x, p.z) ? 8 : 0);
      if (s > bs) { bs = s; best = p; }
    }
    return best || g.map.randomPoint();
  }
}

export class MonsterBot {
  constructor() {
    this.pf = new PathFollower();
    this.repath = 0;
    this.target = null;
    this.lastKnown = null;
    this.patrol = null;
    this.lastEggT = -1;
    this.stuck = new Stuck();
    this.ignore = new Map();
    this.mode = '';
  }

  update(m, g, dt) {
    const inp = emptyInput();
    const def = m.def;
    this.repath -= dt;
    if (this.stuck.check(m, dt)) {
      this.repath = 0;
      this.patrol = null;
    }

    // carregando: levar ao buraco livre mais próximo e enterrar
    if (m.carrying) {
      const s = g.nearestFreeSpot(m);
      if (!s) return inp;
      if (hyp(s, m) < 1.5) { inp.interact = true; return inp; }
      if (this.mode !== 'carry' || this.repath <= 0) {
        this.mode = 'carry';
        this.repath = 1.5;
        this.pf.set(g, m, s.x, s.z);
      }
      if (!this.pf.follow(m, inp, dt)) steer(m, inp, s.x, s.z, dt);
      return inp;
    }
    // formiga caída por perto e ninguém de pé encostado: pegar
    let down = null, dd = 30;
    for (const a of g.ants) if (a.state === 'down' && hyp(a, m) < dd && !g.map.antOnlyAt(a.x, a.z)) { dd = hyp(a, m); down = a; }
    const threat = g.ants.some((a) => a.alive && hyp(a, m) < 3 && g.now > a.safeUntil);
    if (down && !threat) {
      if (dd < 1.4) {
        inp.dyaw = angDiff(m.yaw, yawTo(down.x - m.x, down.z - m.z)) * Math.min(1, dt * 8);
        inp.interact = true;
        return inp;
      }
      if (this.mode !== 'pick' || this.repath <= 0) {
        this.mode = 'pick';
        this.repath = 0.8;
        this.pf.set(g, m, down.x, down.z);
      }
      if (!this.pf.follow(m, inp, dt)) steer(m, inp, down.x, down.z, dt);
      return inp;
    }
    this.mode = '';

    // percepção: vê, sente corrida/teia, ou ouve um ovo sendo roubado
    let best = null, bd = 1e9;
    for (const a of g.ants) {
      if (!a.alive) continue;
      const d = hyp(a, m);
      // no escuro só enxerga perto; formiga correndo/presa/roubando ovo é sentida de longe
      const vis = (d < 10 && g.map.los(m.x, m.z, a.x, a.z)) || (g.now < a.revealUntil && d < 18) || d < 2.5;
      if (g.now < a.safeUntil - 1) continue; // depois de acertar, dá um respiro para a presa
      if (g.map.antOnlyAt(a.x, a.z) && d > 2.5) continue; // entrou numa passagem estreita: perde de vista
      if ((this.ignore.get(a) || 0) > g.now) continue;
      // prefere continuar na mesma presa
      const dd = a === this.target ? d - 3 : d;
      if (vis && dd < bd) { bd = dd; best = a; }
    }
    this.target = best;
    if (best) this.lastKnown = { x: best.x, z: best.z };
    if (g.eggEvent && g.eggEvent.t > this.lastEggT) {
      this.lastEggT = g.eggEvent.t;
      if (!best) this.lastKnown = { x: g.eggEvent.x, z: g.eggEvent.z };
    }

    if (best) {
      const d = hyp(best, m);
      const clear = g.map.clear(m, best);
      if (d < 6 && clear) steer(m, inp, best.x, best.z, dt, 6);
      else {
        if (this.repath <= 0) {
          this.repath = 0.35;
          this.pf.set(g, m, best.x, best.z);
          if (this.pf.failed) this.ignore.set(best, g.now + 4);
        }
        this.pf.follow(m, inp, dt, 6);
      }
      const fa = Math.abs(angDiff(m.yaw, yawTo(best.x - m.x, best.z - m.z)));
      if (d < def.range + best.radius - 0.15 && fa < 0.5) inp.attack = true;
      const los = d < 10 && g.map.los(m.x, m.z, best.x, best.z);
      if (m.type === 'sapo' && los && d > 3 && d < 8.5 && fa < 0.1) inp.ability = true;
      if (m.type === 'grilo' && clear && d > 4.5 && d < 9.5 && fa < 0.15) inp.ability = true;
      if (m.type === 'louva' && m.camo && d < 2.6) inp.attack = true;
    } else {
      if (this.lastKnown) {
        if (hyp(this.lastKnown, m) < 1.5) this.lastKnown = null;
        else {
          if (this.repath <= 0) {
            this.repath = 1;
            this.pf.set(g, m, this.lastKnown.x, this.lastKnown.z);
          }
          if (!this.pf.follow(m, inp, dt)) this.lastKnown = null;
        }
      } else {
        if (!this.patrol || hyp(this.patrol, m) < 1.5 || this.repath < -12) {
          this.patrol = g.patrolPoint();
          this.pf.set(g, m, this.patrol.x, this.patrol.z);
          this.repath = 0;
        }
        if (!this.pf.follow(m, inp, dt)) this.patrol = null;
        inp.mz *= 0.85;
      }
      if (m.type === 'louva' && !m.camo) inp.ability = true;
      if (m.type === 'aranha' && g.map.sdfAt(m.x, m.z) < 2.2 && Math.random() < dt * 0.25) inp.ability = true;
    }
    return inp;
  }
}
