// Bots: produzem o mesmo "input" que um jogador humano. Para o online, basta
// trocar um bot por um controlador que recebe o input pela rede.
import { angDiff, yawTo } from './util.js';
import { emptyInput } from './controls.js';

const hyp = (a, b) => Math.hypot(a.x - b.x, (a.y || 0) - (b.y || 0), a.z - b.z);
const hyp2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const pt = (p) => ({ x: p.x, y: p.y, z: p.z });

function steer(e, inp, tx, tz, dt, turn = 7) {
  const want = yawTo(tx - e.x, tz - e.z);
  const d = angDiff(e.yaw, want);
  inp.dyaw = d * Math.min(1, dt * turn);
  inp.mz = Math.abs(d) < 1.1 ? 1 : 0.2;
}

function face(e, inp, p, dt) {
  inp.dyaw = angDiff(e.yaw, yawTo(p.x - e.x, p.z - e.z)) * Math.min(1, dt * 8);
}

class PathFollower {
  constructor() { this.path = null; }
  set(g, e, p) {
    // travado há pouco: segue os nós um a um em vez de cortar caminho
    this.path = g.map.findPath(e, p, e.kind === 'ant', g.now < (this.rawUntil || 0));
    this.failed = !this.path;
    if (!this.path) this.path = [pt(p)];
    // não voltar para um ponto que já ficou para trás
    const P = this.path;
    if (g.now < (this.rawUntil || 0)) {
      // travada entre nós: primeiro volta para um nó que dá para alcançar em linha reta
      const ant = e.kind === 'ant';
      if (!g.map.clear(e, P[0], ant, 0.82)) {
        let best = null, bd = 2.5;
        for (const n of g.map.nodes) {
          if (ant ? !n.ant : !n.mon) continue;
          const d = Math.hypot(n.x - e.x, n.z - e.z);
          if (d < bd && Math.abs(n.y - e.y) < 1 && g.map.clear(e, n, ant, 0.82)) { bd = d; best = n; }
        }
        if (best) P.unshift({ x: best.x, y: best.y, z: best.z });
      }
      return;
    }
    while (P.length > 1 && hyp(e, P[1]) < hyp(P[0], P[1]) && Math.abs(P[0].y - e.y) < 1) P.shift();
  }
  follow(e, inp, dt, turn) {
    if (!this.path || !this.path.length) return false;
    let p = this.path[0];
    if (Math.hypot(p.x - e.x, p.z - e.z) < 0.55 && Math.abs(p.y - e.y) < 1.5) {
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
    this.last = pt(e);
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
    this.stuckN = 0;
  }

  go(e, g, p, mode, every, inp, dt) {
    if (this.mode !== mode || this.repath <= 0) {
      this.mode = mode;
      this.repath = every;
      this.pf.set(g, e, p);
    }
    if (!this.pf.follow(e, inp, dt)) steer(e, inp, p.x, p.z, dt);
  }

  update(e, g, dt) {
    const inp = emptyInput();
    const m = g.monster;
    this.repath -= dt;
    // carregada: se debate apertando sem parar; enterrada: espera
    if (e.state === 'carried') return inp;
    if (e.state === 'buried') return inp;
    // escondida: espera o monstro se afastar
    if (e.hidden) {
      this.hideT -= dt;
      const dmh = hyp(e, g.monster);
      const urgent = g.ants.some((a) => a.state === 'buried' && a.buryT < 16);
      if ((this.hideT <= 0 || urgent) && dmh > 9) { inp.presses = 1; this.flee = 0; this.hideGoal = null; }
      return inp;
    }
    if (e.state === 'down') {
      // rasteja na direção da colega de pé mais próxima
      let mate = null, md = 1e9;
      for (const a of g.ants) if (a !== e && a.alive && hyp(a, e) < md) { md = hyp(a, e); mate = a; }
      if (mate && md > 1) this.go(e, g, mate, 'crawl', 1.5, inp, dt);
      return inp;
    }
    const dm = hyp(e, m);
    const sees = dm < (m.camo ? 2.5 : 14) && g.map.sees(e, m);
    // ouvem o monstro chegando (como o coração acelerando para o jogador)
    const hears = dm < (m.camo ? 2.5 : m.type === 'louva' ? 3.5 : 6) && Math.abs(m.y - e.y) < 2;
    this.seenT = sees || hears ? this.seenT + dt : 0;
    // acabou de levar um golpe: corre sem pensar
    if (g.now < e.boostUntil && dm < 12) this.seenT = Math.max(this.seenT, this.react + 0.01);

    // itens
    if (e.item === 'mel' && (e.state === 'hurt' || e.exhausted) && dm > 6) inp.use = true;
    if (e.item === 'esporo' && dm < 4 && Math.abs(m.y - e.y) < 1.5 && (m.carrying || (this.flee > 0 && dm < 3)) && g.now >= m.stunUntil) {
      face(e, inp, m, dt);
      if (Math.abs(angDiff(e.yaw, yawTo(m.x - e.x, m.z - e.z))) < 0.35) inp.use = true;
      return inp;
    }
    if (e.item === 'seiva' && this.flee > 0 && dm < 6) inp.use = true;
    if (e.item === 'pedra' && this.flee > 0 && dm < 10 && Math.random() < dt * 0.6) inp.use = true;

    // graveto ao lado: derruba em cima do monstro (atordoa) ou atrás de si fugindo
    const tw = g.twigNear(e);
    if (tw && g.now >= m.stunUntil && Math.abs(m.y - e.y) < 2 && (hyp(tw, m) < 1.7 || (this.flee > 0 && dm < 6))) {
      inp.presses = 1;
      inp.target = { kind: 'twig', target: tw };
      return inp;
    }

    // monstro carregando uma colega: as duas mais próximas vão morder
    if (m.carrying && m.carrying !== e && dm < 12 && this.brave > 0.15) {
      const closer = g.ants.filter((a) => a !== e && a.alive && hyp(a, m) < dm).length;
      if (closer < 2) {
        if (dm < m.radius + 1.2) {
          face(e, inp, m, dt);
          inp.mz = 0.3;
          inp.presses = Math.random() < dt * 4 ? 1 : 0;
        } else this.go(e, g, m, 'bite', 0.4, inp, dt);
        inp.sprint = e.stamina > 1;
        return inp;
      }
    }

    if (this.seenT > this.react) {
      if (this.flee <= 0) {
        this.repath = 0;
        // às vezes foge para um esconderijo em vez de correr
        this.hideGoal = null;
        if (Math.random() < 0.55 - this.brave * 0.25 && dm > 4) {
          let bd = 16;
          for (const h of g.hides) {
            const d = hyp(h, e);
            if (!h.ant && d < bd && Math.abs(h.y - e.y) < 1.6 && hyp(h, m) > d + 1) { bd = d; this.hideGoal = h; }
          }
          this.hideUntil = g.now + 9;
        }
      }
      this.flee = 3 + this.brave;
    }
    if (this.hideGoal && g.now < this.hideUntil) {
      const h = this.hideGoal;
      if (h.ant) this.hideGoal = null;
      else if (hyp(h, e) < 1.4) {
        inp.presses = 1;
        inp.target = { kind: 'hide', target: h };
        this.hideT = 6 + Math.random() * 9;
        this.hideGoal = null;
        return inp;
      } else {
        this.go(e, g, h.stand, 'hide', 1, inp, dt);
        inp.sprint = true;
        return inp;
      }
    }
    if (this.stuck.check(e, dt) && !e.collecting && !e.action) {
      this.repath = 0;
      this.pf.rawUntil = g.now + 5;
      // travou várias vezes indo para o mesmo ovo: tenta outro
      if (++this.stuckN >= 3 && this.egg) { this.egg.avoid = g.now + 25; this.egg.claim = null; this.egg = null; this.stuckN = 0; }
    } else if (this.stuck.t === 0) {
      this.stuckN = 0;
      e.yaw += Math.PI * (Math.random() - 0.5);
    }

    if (this.flee > 0) {
      this.flee -= dt;
      if (this.mode !== 'flee' || this.repath <= 0) {
        this.mode = 'flee';
        this.repath = 0.9;
        this.pf.set(g, e, this.fleeTarget(e, g, m));
      }
      if (!this.pf.follow(e, inp, dt, 9)) this.repath = 0;
      inp.sprint = dm < 9 || e.state === 'hurt';
      // monstro colado e armando o golpe: desliza
      if (dm < 2.6 && Math.abs(m.y - e.y) < 1.2 && (m.atkT >= 0 || m.lungeT > 0) && Math.random() < 0.5) inp.slide = true;
      return inp;
    }

    // resgate: levantar caída / desenterrar / curar
    const victim = this.pickVictim(e, g);
    if (victim) {
      const p = victim.state === 'buried' ? victim.spot : victim;
      if (hyp(e, p) < 1.4) {
        face(e, inp, p, dt);
        inp.interact = true;
        inp.target = victim;
        return inp;
      }
      this.go(e, g, victim.state === 'buried' ? victim.spot.stand : victim, 'rescue', 1.5, inp, dt);
      inp.sprint = victim.state === 'buried' && victim.buryT < 15 && e.stamina > 1;
      return inp;
    }

    // ferida e longe do monstro: cura nos fungos se houver perto
    if (e.state === 'hurt' && dm > 14) {
      const f = (g.map.fungusSpots || []).find((s) => hyp(s, e) < 14);
      if (f) {
        if (hyp(f, e) < 1.8) { inp.interact = true; inp.target = e; return inp; }
        this.go(e, g, f, 'fungus', 2, inp, dt);
        return inp;
      }
    }

    // fim de jogo: saída aberta / escotilha / cavar uma saída
    const goal = this.endGoal(e, g);
    if (goal) {
      if (goal.kind === 'exit' && !goal.open && hyp2(e, goal) < 1.5 && Math.abs(goal.y - e.y) < 1.2) {
        face(e, inp, goal, dt);
        inp.interact = true;
        inp.target = { kind: 'exitdig', target: goal };
        return inp;
      }
      this.go(e, g, goal, 'end', 2, inp, dt);
      inp.sprint = (goal.open || goal.kind === 'hatch') && e.stamina > 1.5;
      return inp;
    }

    // item por perto e mão vazia: pega
    if (!e.item) {
      const it = g.items.find((i) => !i.gone && hyp(i, e) < 7 && Math.abs(i.y - e.y) < 1.2);
      if (it) {
        if (hyp(it, e) < 1.1) { inp.presses = 1; inp.target = { kind: 'pick', target: it }; return inp; }
        this.go(e, g, it, 'item', 1.5, inp, dt);
        return inp;
      }
    }

    // ovo dourado ou geleia real por perto: vale a corrida
    for (const p of [g.events.gold, g.events.jelly]) {
      if (p && p.on && !e.egg && hyp(p, e) < 30 && hyp(p, m) > 8) {
        this.go(e, g, p, 'bonus', 1.5, inp, dt);
        return inp;
      }
    }

    // com ovo na mão: leva para a Câmara da Rainha
    if (e.egg) {
      const h = g.map.hall;
      this.go(e, g, { x: h.x, y: h.f, z: h.z }, 'queen', 1.5, inp, dt);
      return inp;
    }
    if (!this.egg || this.egg.taken) {
      this.egg = g.pickEggFor(e);
      this.repath = 0;
    }
    const egg = this.egg;
    if (!egg) return inp;
    if (hyp2(e, egg) < 1.2 && Math.abs(egg.floor - e.y) < 0.8) {
      face(e, inp, egg, dt);
      inp.interact = true;
      inp.target = egg;
      return inp;
    }
    this.go(e, g, { x: egg.x, y: egg.floor, z: egg.z }, 'egg', 3, inp, dt);
    return inp;
  }

  endGoal(e, g) {
    let best = null, bs = 1e9;
    const score = (p) => hyp(p, e) + Math.abs(p.y - e.y) * 2;
    for (const ex of g.exits) {
      if (!ex.open && !g.exitsPowered) continue;
      const s = score(ex) - (ex.open ? 15 : 0) - ex.dig * 10;
      if (s < bs) { bs = s; best = ex; }
    }
    if (g.hatch.open && score(g.hatch) - 5 < bs) best = g.hatch;
    return best;
  }

  pickVictim(e, g) {
    let best = null, bs = 1e9;
    for (const v of g.ants) {
      if (v === e) continue;
      const heal = v.state === 'hurt';
      if (v.state !== 'down' && v.state !== 'buried' && !heal) continue;
      const p = v.state === 'buried' ? v.spot : v;
      const d = hyp(e, p);
      if (heal && (d > 5 || hyp(p, g.monster) < 14 || e.state === 'hurt')) continue; // só cura se estiver perto e calmo
      const dm = hyp(p, g.monster);
      const urgent = v.state === 'buried' && v.buryT < 14;
      if (dm < 7 && !urgent) continue; // monstro vigiando de perto
      // só a colega de pé mais próxima vai (ou mais uma se for urgente)
      const closer = g.ants.filter((a) => a !== e && a.alive && hyp(a, p) < d).length;
      if (closer > (urgent ? 1 : 0)) continue;
      const s = d - (urgent ? 20 : 0) + (heal ? 6 : 0);
      if (s < bs) { bs = s; best = v; }
    }
    return best;
  }

  fleeTarget(e, g, m) {
    const dm = Math.max(hyp(e, m), 0.1);
    let best = null, bs = -1e9;
    const cands = [];
    for (const s of g.map.shortcuts.filter((s) => s.crack || (g.monster.def.size || 2) > 1))
      for (const q of [s.pts[0], s.pts[s.pts.length - 1]]) cands.push({ x: q.x, y: q.f, z: q.z, narrow: true });
    for (let i = 0; i < 28; i++) cands.push(g.map.randomPoint());
    for (const p of cands) {
      const d = hyp(p, e);
      if (d < 3 || d > 18) continue;
      const away = ((p.x - e.x) * (e.x - m.x) + (p.z - e.z) * (e.z - m.z)) / (d * dm);
      const s = hyp(p, m) - d * 0.3 + away * 7 + (p.narrow ? 7 : 0);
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

  go(m, g, p, mode, every, inp, dt, turn) {
    if (this.mode !== mode || this.repath <= 0) {
      this.mode = mode;
      this.repath = every;
      this.pf.set(g, m, p);
    }
    if (!this.pf.follow(m, inp, dt, turn)) steer(m, inp, p.x, p.z, dt);
  }

  update(m, g, dt) {
    const inp = emptyInput();
    const def = m.def;
    this.repath -= dt;
    if (this.stuck.check(m, dt) && !m.carrying) {
      this.repath = 0;
      this.pf.rawUntil = g.now + 5;
      this.patrol = null;
    }

    // barreira (porta de folha / graveto derrubado) no caminho: quebrar clicando
    const blk = g.blockers.find((b) => g.blocking(b) && Math.abs(b.y - m.y) < 2 && hyp2(b, m) < 2.3);
    if (blk) {
      face(m, inp, blk, dt);
      inp.mz = 0.4;
      inp.attack = true;
      return inp;
    }

    // carregando: levar à parede marcada mais próxima e enterrar
    if (m.carrying) {
      // muitas mordidas: larga e bate em quem está mordendo
      if (m.type === 'escorpiao' && m.bites > 0 && g.now >= m.ability2Ready) inp.ability2 = true;
      if (m.bites >= 11 && g.ants.some((a) => a.alive && hyp(a, m) < 2.2)) { inp.attack = true; return inp; }
      // lugar que não dá para alcançar: desiste dele e tenta outro
      this.badSpots = this.badSpots || new Set();
      const s = g.nearestFreeSpot(m, Infinity, this.badSpots);
      if (!s) { this.badSpots.clear(); return inp; }
      if (hyp(s, m) < 2) { face(m, inp, s, dt); inp.interact = true; return inp; }
      if (this.carrySpot !== s) { this.carrySpot = s; this.carryBest = hyp(s, m); this.carryT = 0; }
      const dS = hyp(s, m);
      if (dS < this.carryBest - 1) { this.carryBest = dS; this.carryT = 0; }
      else if ((this.carryT += dt) > 7) { this.badSpots.add(s); this.carrySpot = null; }
      this.go(m, g, s.stand, 'carry', 1.5, inp, dt);
      return inp;
    }
    // formiga caída por perto e ninguém de pé encostado: pegar
    let down = null, dd = 30;
    for (const a of g.ants) if (a.state === 'down' && hyp(a, m) < dd && !g.map.antOnlyAt(a.x, a.y, a.z)) { dd = hyp(a, m); down = a; }
    const threat = g.ants.some((a) => a.alive && !a.hidden && hyp(a, m) < 3 && g.now > a.safeUntil);
    if (down && !threat) {
      if (dd < 1.4) {
        face(m, inp, down, dt);
        inp.interact = true;
        return inp;
      }
      this.go(m, g, down, 'pick', 0.8, inp, dt);
      return inp;
    }
    if (this.mode === 'carry' || this.mode === 'pick') this.mode = '';

    // percepção: vê, sente corrida/teia, ou ouve um ovo sendo roubado
    let best = null, bd = 1e9;
    const prev = this.target;
    for (const a of g.ants) {
      if (!a.alive || a.hidden) continue;
      const d = hyp(a, m);
      // no escuro só enxerga perto; formiga correndo/presa/roubando ovo é sentida de longe
      const vis = (d < 10 && g.map.sees(m, a)) || (g.now < a.revealUntil && d < 18) || (g.now < a.pingUntil && d < 20) || d < 2.5 || g.senses(m, a);
      if (g.now < a.safeUntil - 1) continue; // depois de acertar, dá um respiro para a presa
      if (g.map.antOnlyAt(a.x, a.y, a.z) && d > 2.5) continue; // entrou numa passagem estreita: perde de vista
      if ((this.ignore.get(a) || 0) > g.now) continue;
      const dd2 = a === this.target ? d - 3 : d;
      if (vis && dd2 < bd) { bd = dd2; best = a; }
    }
    this.target = best;
    // viu a presa sumir num monte de folhas
    if (!best && prev && prev.hidden && hyp(prev, m) < 12) this.searchGoal = prev.hidden;
    if (best) { this.lastKnown = pt(best); this.lkT = g.now; }
    if (g.eggEvent && g.eggEvent.t > this.lastEggT) {
      this.lastEggT = g.eggEvent.t;
      if (!best) { this.lastKnown = pt(g.eggEvent); this.lkT = g.now; }
    }

    if (best) {
      const d = hyp(best, m);
      const clear = Math.abs(best.y - m.y) < 0.8 && g.map.clear(m, best);
      if (d < 6 && clear) steer(m, inp, best.x, best.z, dt, 6);
      else {
        if (this.mode !== 'chase' || this.repath <= 0) {
          this.mode = 'chase';
          this.repath = 0.35;
          this.pf.set(g, m, best);
          if (this.pf.failed) this.ignore.set(best, g.now + 4);
        }
        this.pf.follow(m, inp, dt, 6);
      }
      const fa = Math.abs(angDiff(m.yaw, yawTo(best.x - m.x, best.z - m.z)));
      if (d < def.range + best.radius - 0.15 && fa < 0.5) inp.attack = true;
      const los = d < 10 && Math.abs(best.y - m.y) < 1.2 && g.map.sees(m, best);
      if (m.type === 'sapo' && los && d > 3 && d < 8.5 && fa < 0.1) inp.ability = true;
      if (m.type === 'grilo' && clear && d > 4.5 && d < 9.5 && fa < 0.15) inp.ability = true;
      if (m.type === 'louva' && m.camo && d < 2.6) inp.attack = true;
      if (g.now >= m.abilityReady) {
        if (m.type === 'lacraia' && clear && d > 3 && d < 10 && fa < 0.12) inp.ability = true;
        if (m.type === 'vespa' && los && d > 2.4 && d < 6.8 && fa < 0.1) inp.ability = true;
        if (m.type === 'escorpiao' && d < 2.7 && fa < 0.25) { inp.ability = true; inp.attack = false; }
      }
      // segunda habilidade
      if (g.now >= m.ability2Ready) {
        if (m.type === 'louva' && clear && d > 2.6 && d < 5 && fa < 0.15) inp.ability2 = true;
        if (m.type === 'sapo' && d < 8 && Math.abs(best.y - m.y) < 2) inp.ability2 = true;
        if (m.type === 'grilo' && d > 5) inp.ability2 = true;
        if (m.type === 'lacraia' && d < 6) inp.ability2 = true;
        if (m.type === 'vespa' && d < 12) inp.ability2 = true;
      }
    } else {
      if (this.searchGoal) {
        const h = this.searchGoal;
        if (hyp(h, m) < 1.9) { face(m, inp, h, dt); inp.interact = true; if (g.now >= m.actReady) this.searchGoal = null; return inp; }
        this.go(m, g, h.stand, 'search', 1, inp, dt);
        if (this.pf.failed) this.searchGoal = null;
      } else if (g.hatch.open) {
        // fecha a escotilha antes que a última fuja
        if (hyp(g.hatch, m) < 1.8) { face(m, inp, g.hatch, dt); inp.interact = true; return inp; }
        this.go(m, g, g.hatch, 'hatch', 1.5, inp, dt);
      } else if (this.lastKnown) {
        // chegou, ou desistiu depois de um tempo procurando
        if (hyp(this.lastKnown, m) < 1.5) {
          // chegou e não achou ninguém: às vezes vasculha o esconderijo mais perto
          const h = g.hides.filter((h) => hyp(h, m) < 5).sort((a, b) => hyp(a, m) - hyp(b, m))[0];
          if (h && Math.random() < 0.6) this.searchGoal = h;
          this.lastKnown = null;
        } else if (g.now - (this.lkT || 0) > 14) this.lastKnown = null;
        else {
          if (this.mode !== 'hunt' || this.repath <= 0) {
            this.mode = 'hunt';
            this.repath = 1;
            this.pf.set(g, m, this.lastKnown);
            if (this.pf.failed) this.lastKnown = null;
          }
          if (!this.pf.follow(m, inp, dt)) this.lastKnown = null;
        }
      } else {
        if (!this.patrol || hyp(this.patrol, m) < 1.5 || this.repath < -12) {
          this.patrol = g.patrolPoint();
          this.mode = 'patrol';
          this.pf.set(g, m, this.patrol);
          if (this.pf.failed) this.patrol = this.pf.path = null;
          this.repath = 0;
        }
        if (!this.pf.follow(m, inp, dt)) this.patrol = null;
        inp.mz *= 0.85;
      }
      if (m.type === 'louva' && !m.camo) inp.ability = true;
      if (m.type === 'aranha' && g.now >= m.ability2Ready && Math.random() < dt * 0.15) inp.ability2 = true;
      if (m.type === 'aranha' && g.map.field(m.x, m.y + 1, m.z) < 1.6 && Math.random() < dt * 0.25) inp.ability = true;
    }
    return inp;
  }
}
