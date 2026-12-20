// Bots: produzem o mesmo "input" que um jogador humano. Percepção limitada (vê/ouve/
// revelado), reação de 0,45-0,9 s, memória com erro que expira e personalidades.
// Seguram E como um humano; apertar repetido não existe aqui.
import { angDiff, yawTo } from './util.js';
import { emptyInput } from './controls.js';

const hyp = (a, b) => Math.hypot(a.x - b.x, (a.y || 0) - (b.y || 0), a.z - b.z);
const hyp2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const pt = (p) => ({ x: p.x, y: p.y, z: p.z });
const MELEE_BOT = 0.55; // v1.5.0: bot só ataca corpo a corpo; distância fecha com a investida

function steer(e, inp, tx, tz, dt, turn = 7) {
  const want = yawTo(tx - e.x, tz - e.z);
  const d = angDiff(e.yaw, want);
  inp.dyaw = d * Math.min(1, dt * turn);
  inp.mz = Math.abs(d) < 1.1 ? 1 : 0.2;
}

function face(e, inp, p, dt) {
  inp.dyaw = angDiff(e.yaw, yawTo(p.x - e.x, p.z - e.z)) * Math.min(1, dt * 8);
}

// sombra do desabamento (cavein.js): ponto de fuga para fora do raio de
// impacto, ou null. lead = quantos segundos antes do impacto o bot reage
// (formiga reage cedo, monstro tarde e imperfeito — pedra ainda atordoa).
// Pedra já caída (hit) ou em outro andar não assusta ninguém.
function rockDodge(e, g, lead) {
  const rocks = g.cavein?.rocks;
  if (!rocks?.length) return null;
  let best = null, bt = 1e9;
  for (const r of rocks) {
    if (r.hit || Math.abs(r.y - e.y) > 1.2) continue;
    const t = (r.land ?? 0) - g.now;
    if (t < 0.12 || t > lead || t >= bt) continue;
    if (Math.hypot(r.x - e.x, r.z - e.z) > 1.55) continue;
    best = r; bt = t;
  }
  if (!best) return null;
  let dx = e.x - best.x, dz = e.z - best.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.25) { dx = Math.cos(e.yaw || 0); dz = -Math.sin(e.yaw || 0); }
  else { dx /= d; dz /= d; }
  return { x: e.x + dx * 2.4, z: e.z + dz * 2.4 };
}

// comprimento do caminho a partir de e
function pathLen(e, P) {
  let L = 0, a = e;
  for (const b of P) { L += hyp(a, b); a = b; }
  return L;
}
// direção para onde o caminho leva (primeiro ponto a mais de 1,2 m)
function pathDir(e, P) {
  for (const p of P) {
    const dx = p.x - e.x, dz = p.z - e.z, L = Math.hypot(dx, dz);
    if (L > 1.2) return { x: dx / L, z: dz / L };
  }
  return null;
}

class PathFollower {
  constructor() { this.path = null; }
  // sticky: recalculando atrás de um alvo que se mexe. Duas rotas quase iguais (uma
  // de cada lado de um bloco, ou rampas diferentes até outro andar) se alternavam a
  // cada recálculo e o monstro ficava indo e voltando. Agora ele só dá meia-volta se
  // a rota nova for claramente mais curta.
  set(g, e, p, sticky = false) {
    // só vale contra uma rota recente da mesma perseguição
    const old = sticky && !this.failed && this.path && this.path.length && g.now - (this.at || -9) < 1 ? this.path : null;
    const raw = g.now < (this.rawUntil || 0);
    this.at = g.now;
    this.setPath(g, e, p);
    if (!old || raw || this.failed) return;
    const dn = pathDir(e, this.path), d0 = pathDir(e, old);
    if (!dn || !d0 || dn.x * d0.x + dn.z * d0.z > 0) return;
    const oldLen = pathLen(e, old) + hyp(old[old.length - 1], p);
    if (pathLen(e, this.path) > oldLen - 4) this.path = old;
  }
  setPath(g, e, p) {
    // travado há pouco: segue os nós um a um em vez de cortar caminho
    this.path = g.map.findPath(e, p, e.kind === 'ant' || e.type === 'lacraia', g.now < (this.rawUntil || 0)); // lacraia passa em todo buraco
    this.failed = !this.path;
    if (!this.path) this.path = [pt(p)];
    // não voltar para um ponto que já ficou para trás
    const P = this.path;
    if (g.now < (this.rawUntil || 0)) {
      // travada entre nós: primeiro volta para um nó que dá para alcançar em linha reta
      const ant = e.kind === 'ant' || e.type === 'lacraia';
      if (!g.map.clear(e, P[0], ant, 0.82)) {
        let best = null, bd = 2.5;
        for (const n of g.map.nodes) {
          if (ant ? !n.ant : !n.mon) continue; // lacraia: nós de formiga valem
          const d = Math.hypot(n.x - e.x, n.z - e.z);
          // v1.6.1: só volta para um nó que fica para o lado do destino —
          // voltar para trás e depois avançar de novo era o vai-e-vem
          const toward = (n.x - e.x) * (p.x - e.x) + (n.z - e.z) * (p.z - e.z) > 0;
          if (toward && d < bd && Math.abs(n.y - e.y) < 1 && g.map.clear(e, n, ant, 0.82)) { bd = d; best = n; }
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
  constructor(R = Math.random) {
    this.R = R;
    this.pf = new PathFollower();
    this.mode = '';
    this.repath = 0;
    this.flee = 0;
    this.egg = null;
    this.seenT = 0;
    this.react = 0.45 + R() * 0.45; // reação humana, não instantânea
    this.brave = R();
    this.personality = this.brave > 0.66 ? 'brave' : this.brave < 0.33 ? 'cautious' : 'helper';
    this.routeErr = { x: 0, z: 0 }; // erro de rota por personalidade
    this.wander = null;
    this.stuck = new Stuck();
    this.stuckN = 0;
  }

  go(e, g, p, mode, every, inp, dt) {
    if (this.mode !== mode || this.repath <= 0) {
      this.mode = mode;
      this.repath = every;
      // rotas não urgentes têm um desvio pequeno (não é GPS perfeito)
      const err = ['egg', 'item', 'bonus', 'wander'].includes(mode) ? (this.personality === 'cautious' ? 1.4 : 0.8) : 0;
      this.routeErr = { x: (this.R() - 0.5) * 2 * err, z: (this.R() - 0.5) * 2 * err };
      this.pf.set(g, e, { x: p.x + this.routeErr.x, y: p.y, z: p.z + this.routeErr.z });
    }
    if (!this.pf.follow(e, inp, dt)) steer(e, inp, p.x, p.z, dt);
  }

  update(e, g, dt) {
    const inp = emptyInput();
    const m = g.monster;
    this.repath -= dt;
    // carregada/enterrada: só uma colega salva (sem se soltar sozinha)
    if (e.state === 'carried') return inp;
    if (e.state === 'buried') return inp;
    // escondida: espera o monstro se afastar
    if (e.hidden) {
      this.hideT -= dt;
      const dmh = hyp(e, g.monster);
      const urgent = g.ants.some((a) => a.state === 'buried' && a.buryT < 16);
      if ((this.hideT <= 0 || urgent) && dmh > 9) { inp.interact = true; this.flee = 0; this.hideGoal = null; }
      return inp;
    }
    if (e.state === 'down') {
      // v1.4.0: rasteja p/ a colega de pé mais próxima OU p/ os cogumelos
      // (levanta sozinha segurando lá). Prioridade: o mais perto, com o
      // cogumelo valendo um pouco mais; monstro colado no tufo = colega.
      // Sem colega de pé, cogumelo é a única chance.
      let mate = null, md = 1e9;
      for (const a of g.ants) if (a !== e && a.alive && hyp(a, e) < md) { md = hyp(a, e); mate = a; }
      const spot = g.fungusSpotNear(e);
      if (spot && g.now >= e.poisonUntil) { inp.interact = true; return inp; } // canalizando
      const target = this.fungusGoal && g.now < (this.fungusGoal.cooldownUntil || 0) ? null : this.fungusGoal;
      if (!target || this.repath <= 0) {
        const ft = g.fungusTarget(e);
        this.fungusGoal = ft?.spot || null;
        this.repath = Math.max(this.repath, 2);
      }
      const fg = this.fungusGoal;
      const fd = fg ? hyp(fg, e) : 1e9;
      const monsterOnFungus = fg && hyp(fg, g.monster) < 6;
      if (fg && g.now >= e.poisonUntil && !monsterOnFungus && (!mate || fd < md * 1.15)) {
        this.go(e, g, fg, 'crawl-fungus', 1.5, inp, dt);
      } else if (mate && md > 1) this.go(e, g, mate, 'crawl', 1.5, inp, dt);
      else if (fg && g.now >= e.poisonUntil) this.go(e, g, fg, 'crawl-fungus', 1.5, inp, dt);
      return inp;
    }
    // sombra de pedra do desabamento: sai de baixo antes de pensar no resto.
    // Corajosa reage mais tarde (aproveita o tempo), medrosa sai cedo.
    const dodge = rockDodge(e, g, 0.9 - this.brave * 0.3);
    if (dodge) {
      steer(e, inp, dodge.x, dodge.z, dt, 10);
      inp.sprint = true;
      this.repath = 0; // rota velha passava pela sombra
      return inp;
    }
    const dm = hyp(e, m);
    const sees = dm < (m.camo ? 2.5 : 12) && g.map.sees(e, m);
    // ouvem o monstro chegando (como o coração acelerando para o jogador)
    const hears = dm < (m.camo ? 2.5 : m.type === 'louva' ? 3 : 5) && Math.abs(m.y - e.y) < 2;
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
    if (e.item === 'pedra' && this.flee > 0 && dm < 10 && this.R() < dt * 0.6) inp.use = true;

    // graveto ao lado: derruba em cima do monstro (atordoa) ou atrás de si fugindo
    const tw = g.twigNear(e);
    if (tw && g.now >= m.stunUntil && Math.abs(m.y - e.y) < 2 && (hyp(tw, m) < 1.7 || (this.flee > 0 && dm < 6))) {
      inp.interact = true; // segurar para derrubar (progresso no game)
      inp.target = { kind: 'twig', target: tw };
      return inp;
    }

    // v1.8.0 torrão no teto: derruba se o monstro está embaixo/perto dele
    // fugindo (personalidade: medrosa usa mais cedo, corajosa espera o alvo)
    const clod = g.clodNear ? g.clodNear(e) : null;
    if (clod && g.now >= m.stunUntil && Math.abs(m.y - e.y) < 2 &&
        (hyp(clod, m) < 1.6 + this.brave * 0.8 || (this.flee > 0 && dm < 6 && hyp(clod, m) < 3.2))) {
      inp.interact = true;
      inp.target = { kind: 'clod', target: clod };
      return inp;
    }
    // v1.8.0 tapar túnel: fugindo, com o monstro atrás e fôlego, levanta a
    // parede de terra (decisão imperfeita: nem sempre, e com cooldown)
    if (this.flee > 0 && dm > 4.5 && dm < 13 && !e.egg && g.now >= (this.wallCd || 0) && this.brave < 0.85) {
      const spot = g.wallSpotNear ? g.wallSpotNear(e) : null;
      if (spot && hyp(spot, m) > 3.5) {
        this.wallCd = g.now + 25 + this.R() * 20;
        inp.interact = true;
        inp.target = { kind: 'wallbuild', target: spot };
        return inp;
      }
    }

    // monstro carregando uma colega: as duas mais próximas vão morder
    if (m.carrying && m.carrying !== e && dm < 12 && this.brave > 0.15) {
      const closer = g.ants.filter((a) => a !== e && a.alive && hyp(a, m) < dm).length;
      if (closer < 2) {
        if (dm < m.radius + 1.1) {
          face(e, inp, m, dt);
          inp.interact = true; // segurar mordendo; cooldown no game
          inp.target = { kind: 'bite', target: m };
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
        if (this.R() < 0.55 - this.brave * 0.25 && dm > 4) {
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
        inp.interact = true;
        inp.target = { kind: 'hide', target: h };
        this.hideT = 6 + this.R() * 9;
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
      e.yaw += Math.PI * (this.R() - 0.5);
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
      if (dm < 3.6 && Math.abs(m.y - e.y) < 1.2 && m.lungeT > 0 && this.R() < 0.65) inp.slide = true; // pula vindo: desliza p/ sair da linha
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
      inp.sprint = victim.state === 'buried' && e.stamina > 0.5; // corre pro casulo sempre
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

    // fim de jogo: saída liberada / escotilha — encostou, fugiu (sem cavar)
    const goal = this.endGoal(e, g);
    if (goal && (goal.open || goal.kind === 'hatch' || g.objectiveSlot(e))) {
      this.go(e, g, goal, 'end', 2, inp, dt);
      inp.sprint = (goal.open || goal.kind === 'hatch') && e.stamina > 1.5;
      return inp;
    }

    // item por perto e mão vazia: pega
    if (!e.item) {
      // v1.9.8: bot não coleta o vagalume (a luz denuncia; é escolha do jogador)
      const it = g.items.find((i) => !i.gone && i.type !== 'vagalume' && hyp(i, e) < 7 && Math.abs(i.y - e.y) < 1.2);
      if (it) {
        if (hyp(it, e) < 1.1) { inp.interact = true; inp.target = { kind: 'pick', target: it }; return inp; }
        this.go(e, g, it, 'item', 1.5, inp, dt);
        return inp;
      }
    }

    // geleia por perto vale a corrida; ovo dourado só com vaga de objetivo
    for (const p of [g.events.gold, g.events.jelly]) {
      if (p && p.on && !e.egg && hyp(p, e) < 22 && hyp(p, m) > 8 && (p === g.events.jelly || g.objectiveSlot(e))) {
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
    // teto: no máximo 2 bots em objetivo; sem vaga, espera/vaga perto da rainha ou de fungos
    if (!g.objectiveSlot(e)) {
      if (this.egg) { if (this.egg.claim === e) this.egg.claim = null; this.egg = null; }
      if (!this.wander || hyp(this.wander, e) < 1.5 || this.repath <= -6) {
        const h = g.map.hall;
        this.wander = this.personality === 'cautious' && (g.map.fungusSpots || []).length
          ? g.map.fungusSpots[(this.R() * g.map.fungusSpots.length) | 0]
          : { x: h.x + (this.R() - 0.5) * 10, y: h.f, z: h.z + (this.R() - 0.5) * 10 };
        this.repath = 0;
      }
      this.go(e, g, this.wander, 'wander', 4, inp, dt);
      inp.mz *= 0.7;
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
    // resgate tem prioridade, mas limitada: cautious não entra na boca do monstro
    const risk = this.personality === 'cautious' ? 10 : this.personality === 'helper' ? 6 : 7;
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
      if (dm < risk && !urgent) continue; // monstro vigiando de perto
      // só a colega de pé mais próxima vai (ou mais uma se for urgente)
      const closer = g.ants.filter((a) => a !== e && a.alive && hyp(a, p) < d).length;
      if (closer > (urgent ? 1 : 0)) continue; // 1 resgatadora (2 se urgente)
      const s = d - (urgent ? 20 : 0) + (heal ? 6 : 0);
      if (s < bs) { bs = s; best = v; }
    }
    return best;
  }

  fleeTarget(e, g, m) {
    const dm = Math.max(hyp(e, m), 0.1);
    let best = null, bs = -1e9;
    const cands = [];
    // alvo um pouco para dentro da passagem: a formiga entra no refúgio,
    // não para na boca (a cadeia de nós da fresta liga as duas pontas)
    for (const s of g.map.shortcuts.filter((s) => s.crack || (g.monster.def.size || 2) > 1))
      for (const q of [s.pts[Math.min(3, s.pts.length - 1)], s.pts[Math.max(0, s.pts.length - 4)]]) cands.push({ x: q.x, y: q.f, z: q.z, narrow: true });
    // v1.8.0 loops de fuga: anel ao redor do pilar (contornar ganha tempo)
    for (const l of g.map.loops || []) {
      if (Math.abs(l.y - e.y) > 2) continue;
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + this.R() * 0.6;
        cands.push({ x: l.x + Math.cos(a) * 2.3, y: l.y, z: l.z + Math.sin(a) * 2.3, loop: true });
      }
    }
    for (let i = 0; i < 24; i++) cands.push(g.map.randomPoint(this.R));
    for (const p of cands) {
      const d = hyp(p, e);
      if (d < 3 || d > 18) continue;
      const away = ((p.x - e.x) * (e.x - m.x) + (p.z - e.z) * (e.z - m.z)) / (d * dm);
      const s = hyp(p, m) - d * 0.3 + away * 7 + (p.narrow ? 7 : 0) + (p.loop ? 4 : 0);
      if (s > bs) { bs = s; best = p; }
    }
    return best || g.map.randomPoint(this.R);
  }
}

export class MonsterBot {
  constructor(R = Math.random) {
    this.R = R;
    this.react = 0.45 + R() * 0.45;
    this.reactUntil = 0;
    this.pf = new PathFollower();
    this.repath = 0;
    this.target = null;
    this.lastKnown = null;
    this.patrol = null;
    this.lastEggT = -1;
    this.stuck = new Stuck();
    this.ignore = new Map();
    this.mode = '';
    this.carryFor = null;
    this.carrySpot = null;
    this.badSpots = new Set();
  }

  go(m, g, p, mode, every, inp, dt, turn, sticky = false) {
    if (this.mode !== mode || this.repath <= 0) {
      this.mode = mode;
      this.repath = every;
      this.pf.set(g, m, p, sticky);
    }
    if (!this.pf.follow(m, inp, dt, turn)) steer(m, inp, p.x, p.z, dt);
  }

  // v1.6.2: escolhe o ponto de enterro pela ROTA REAL mais curta (não pela
  // distância em linha reta) e se compromete com ele até enterrar. Antes ele
  // reavaliava o "mais perto" euclidiano a cada tick: o ponto escolhido
  // costumava estar em outro andar/atrás de parede (rota de 68-198 m!), ao
  // andar outro ponto virava o "mais perto" e a rota invertia — o vai-e-vem
  // carregando. A troca de destino também zerava o timer de desistência,
  // então nenhum ponto era descartado e ele nunca enterrava.
  chooseCarrySpot(m, g) {
    let best = null, bestPath = null, bestLen = Infinity;
    for (const s of g.spots) {
      if (s.ant || this.badSpots.has(s)) continue;
      const path = g.map.findPath(m, s.stand, false);
      if (!path) continue;
      const len = pathLen(m, path);
      if (len < bestLen) { best = s; bestPath = path; bestLen = len; }
    }
    if (!best && this.badSpots.size) { this.badSpots.clear(); return this.chooseCarrySpot(m, g); }
    if (!best) this.carryRetry = g.now + 2; // sem ponto alcançável: não refaz 10 A* por tick
    this.carrySpot = best;
    this.carryRouteLen = bestLen;
    // prazo generoso (mordidas/barreiras atrasam): só desiste se realmente
    // não chegou — aí descarta este ponto e escolhe outro, uma vez.
    this.carryDeadline = g.now + Math.max(20, bestLen / Math.max(1, m.def.speed * 0.45) + 15);
    if (best) {
      this.mode = 'carry';
      this.repath = 0.8;
      this.pf.path = bestPath;
      this.pf.failed = false;
      this.pf.at = g.now;
    }
    return best;
  }

  update(m, g, dt) {
    const inp = this.think(m, g, dt);
    // parado de propósito (mordendo, pegando, colado na presa) não é "travado": senão
    // entrava no modo de nó-em-nó por 5 s e podia voltar para um nó que ficou para trás
    if (inp.attack || inp.interact || (this.target && (hyp(this.target, m) < 2.5 || this.edge))) { this.stuck.t = 0; this.stuck.last = null; }
    return inp;
  }

  think(m, g, dt) {
    const inp = emptyInput();
    const def = m.def;
    this.repath -= dt;
    if (this.stuck.check(m, dt) && !m.carrying) {
      this.repath = 0;
      this.pf.rawUntil = g.now + 5;
      this.patrol = null;
    }

    // sombra de pedra: desvia tarde (0,45 s) e nunca carregando — a pedra
    // do desabamento continua sendo uma chance real de atordoar o monstro.
    if (!m.carrying) {
      const dodge = rockDodge(m, g, 0.45);
      if (dodge) { steer(m, inp, dodge.x, dodge.z, dt, 9); this.repath = 0; return inp; }
    }

    // barreira (porta de folha / graveto derrubado) no caminho: quebrar clicando.
    // Carregando, só ataca se o golpe realmente acerta a barreira: atacar sem
    // barreira no cone SOLTA a vítima (dropCarried) e ele tinha que pegar de
    // novo — ciclo solta/pega no meio do caminho de enterrar.
    const blk = g.blockers.find((b) => g.blocking(b) && Math.abs(b.y - m.y) < 2 && hyp2(b, m) < 2.3);
    if (blk) {
      face(m, inp, blk, dt);
      inp.mz = 0.4;
      inp.attack = !m.carrying || !!g.blockerAhead(m);
      return inp;
    }

    // v1.8.0 torrão no teto ao alcance e nenhuma presa perto: quebra de
    // propósito (2 golpes) em vez de deixar a ferramenta para as formigas.
    // Não oscila: só quando já está do lado e sem alvo em 7 m.
    if (!m.carrying && g.clodAhead && g.now >= (this.clodCd || 0)) {
      const clod = g.clodAhead(m);
      const preyNear = g.ants.some((a) => a.alive && !a.hidden && hyp(a, m) < 13 && Math.abs(a.y - m.y) < 2);
      if (clod && !preyNear) {
        face(m, inp, clod, dt);
        inp.attack = true;
        if (clod.hp <= 1) this.clodCd = g.now + 20;
        return inp;
      }
    }

    // carregando: compromisso único — ir enterrar pela rota real mais curta,
    // sem perseguir outra formiga no caminho (só a defesa contra mordidas).
    if (m.carrying) {
      if (this.carryFor !== m.carrying) {
        this.carryFor = m.carrying;
        this.carrySpot = null;
        this.badSpots.clear();
        this.target = null;
        this.lastKnown = null;
        this.carryStuckT = 0;
        this.carryLast = null;
        this.carryEscape = null;
        this.carryRetry = 0;
      }
      // muitas mordidas: larga e bate em quem está mordendo
      if (m.type === 'escorpiao' && m.bites > 0 && g.now >= m.ability2Ready) inp.ability2 = true;
      if (m.bites >= Math.max(3, g.bitesToDrop() - 2) && g.ants.some((a) => a.alive && hyp(a, m) < 2.2)) { inp.attack = true; return inp; }
      // passou do lado de um ponto livre: enterra ali mesmo
      const nearSpot = g.nearestFreeSpot(m, 2);
      if (nearSpot) { face(m, inp, nearSpot, dt); inp.interact = true; return inp; }
      // destino ocupado, prazo estourado ou rota quebrou: descarta e reescolhe
      // UMA vez (pela rota real), em vez de alternar a cada tick.
      if (this.carrySpot && (this.carrySpot.ant || g.now > this.carryDeadline || (this.mode === 'carry' && this.pf.failed))) {
        this.badSpots.add(this.carrySpot);
        this.carrySpot = null;
      }
      const s = this.carrySpot || (g.now >= (this.carryRetry || 0) ? this.chooseCarrySpot(m, g) : null);
      if (!s) return inp; // nenhum ponto alcançável agora; tenta de novo em 2 s
      // travado carregando (waypoint de esquina que o corpo grande não alcança):
      // o Stuck geral é desligado carregando, então detecta aqui pelo
      // deslocamento em 1 s e sai do bolso até o nó alcançável.
      this.carryStuckT = (this.carryStuckT || 0) + dt;
      if (this.carryStuckT >= 1) {
        this.carryStuckT = 0;
        if (this.carryLast && hyp2(this.carryLast, m) < 0.35 && hyp(s, m) > 2.5) {
          // O corte de esquina do caminho suavizado pode prender o corpo
          // grande num bolso: troca para a rota nó a nó (sem cortar esquina)
          // e segura o repath para ela não ser substituída no meio.
          const raw = g.map.findPath(m, s.stand, false, true);
          if (raw && raw.length) {
            // findPath(raw) omite o nó de origem; preso fora dele, o primeiro
            // waypoint pode ser a diagonal inalcançável. Volta primeiro ao
            // nó alcançável mais perto e só então segue nó a nó.
            const anchor = g.map.nearestNodes(m.x, m.y, m.z, 'mon', 6)
              .find((n) => g.map.clear(m, n, false, 0.82)) || g.map.nearestNode(m.x, m.y, m.z, 'mon', 6);
            if (anchor && hyp2(anchor, m) > 0.2) {
              // sai do bolso até o nó antes de seguir a rota (o follow
              // pularia esse ponto por estar a <0,55 m)
              this.carryEscape = pt(anchor);
              this.carryEscapeUntil = g.now + 3;
            }
            this.pf.path = raw;
            this.pf.failed = false;
            this.pf.at = g.now;
            this.repath = 5;
          } else if (this.pf.path && this.pf.path.length > 1) this.pf.path.shift();
        }
        this.carryLast = pt(m);
      }
      if (this.carryEscape) {
        if (hyp2(this.carryEscape, m) < 0.22 || g.now > this.carryEscapeUntil) {
          this.carryEscape = null;
          // já fora do bolso: rota nó a nó daqui (o caminho suavizado
          // cortaria a esquina de volta para o bolso)
          const raw = g.map.findPath(m, s.stand, false, true);
          if (raw && raw.length) { this.pf.path = raw; this.pf.failed = false; this.pf.at = g.now; }
          this.repath = 5;
        } else {
          steer(m, inp, this.carryEscape.x, this.carryEscape.z, dt);
          return inp;
        }
      }
      this.go(m, g, s.stand, 'carry', 0.8, inp, dt, undefined, true);
      return inp;
    }
    if (this.carryFor) { this.carryFor = null; this.carrySpot = null; this.badSpots.clear(); }
    // formiga caída só se viu/ouviu de perto (sem saber o mapa todo)
    let down = null, dd = 14;
    for (const a of g.ants)
      if (a.state === 'down' && hyp(a, m) < dd && !g.map.antOnlyAt(a.x, a.y, a.z) && (hyp(a, m) < 5 || g.map.sees(m, a))) { dd = hyp(a, m); down = a; }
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
      if (!a.alive) continue;
      const d = hyp(a, m);
      // v2.2.8 (#4): vagalume aceso vaza pelas folhas — escondida com ele e
      // sentida a <7 m (campo aberto segue <14 m); sem vagalume, folha esconde
      if (a.hidden && !(a.item === 'vagalume' && d < 7)) continue;
      // no escuro só enxerga perto; formiga correndo/presa/roubando ovo é sentida de longe
      const heard = (a.running && d < 8.5) || (a.collecting && d < 7) || (a.heavyEgg && d < 12);
      // v1.6.1 histerese: adquire a 9 m, mas só perde de vista a 14 m (com linha
      // de vista). Sem isso, a rota que desvia para trás empurrava a distância
      // para >9 m, o alvo caía no meio da perseguição, a memória expirava e o
      // bot voltava a patrulhar — o vai-e-vem na frente do jogador.
      const keep = a === prev && d < 14 && g.map.sees(m, a);
      if (g.feign && g.feign.fools(m, a, keep)) continue; // #8 fingindo de morta (Claude): de longe ele acredita
      const vis = (d < 9 && g.map.sees(m, a)) || keep || (g.now < a.revealUntil && d < 14) || (a.item === 'vagalume' && d < (a.hidden ? 7 : 14)) || d < 2.2 || heard || g.senses(m, a) || (d < 6 && g.map.field(a.x, a.y + 0.45, a.z) < 0.55); // v1.8.0 ouve arranhão na fresta e espera na boca; v1.9.8 a luz do vagalume denuncia a portadora a <14 m
      if (g.now < a.safeUntil - 1) continue; // depois de acertar, dá um respiro para a presa
      // entrou DE VERDADE numa passagem estreita (não só passou perto da boca):
      // perde de vista. Perto da boca, continua alvo — senão o alvo piscava.
      // presa na fresta: alvo mantido, espera na boca via inCrack
      if ((this.ignore.get(a) || 0) > g.now) continue;
      const dd2 = a === this.target ? d - 3 : d;
      if (vis && dd2 < bd) { bd = dd2; best = a; }
    }
    if (best && best !== prev) this.reactUntil = g.now + this.react; // troca de alvo tem reação
    this.target = best;
    // viu a presa sumir num monte de folhas
    if (!best && prev && prev.hidden && hyp(prev, m) < 12) this.searchGoal = prev.hidden;
    if (best) {
      // memória com erro: última posição conhecida não é verdade absoluta
      this.lastKnown = { x: best.x + (this.R() - 0.5) * 2, y: best.y, z: best.z + (this.R() - 0.5) * 2 };
      this.lkT = g.now;
    }
    if (g.eggEvent && g.eggEvent.t > this.lastEggT) {
      this.lastEggT = g.eggEvent.t;
      if (!best && hyp(g.eggEvent, m) < 26) {
        this.lastKnown = { x: g.eggEvent.x + (this.R() - 0.5) * 6, y: g.eggEvent.y, z: g.eggEvent.z + (this.R() - 0.5) * 6 };
        this.lkT = g.now;
      }
    }

    if (best) {
      const d = hyp(best, m);
      const clear = Math.abs(best.y - m.y) < 0.8 && g.map.clear(m, best);
      const losNow = Math.abs(best.y - m.y) < 1.2 && g.map.sees(m, best);
      // v1.6.1: de perto e vendo a presa, vai direto nela (o deslize de parede
      // cuida das quinas). Antes exigia clear() estrito; perto de parede ele
      // seguia o caminho até o ponto da formiga, o caminho esgotava a ~0,5 m
      // dela e ele ficava parado virado para o lado, sem atacar nem encarar.
      // presa dentro de fresta/vertical: espera na boca (ponto alcançável),
      // mesmo que o pathfinding ache um nó perto dela — ir direto na parede
      // da fresta fazia o bot oscilar indo e voltando
      const inCrack = m.type !== 'lacraia' && d > 2.5 && g.map.field(best.x, best.y + 0.45, best.z) < 0.55 && !losNow; // lacraia entra na fresta atrás dela
      if (d < 6 && !inCrack && (clear || losNow) && g.now >= (this.pf.rawUntil || 0)) steer(m, inp, best.x, best.z, dt, 6);
      else {
        if (this.mode !== 'chase' || this.repath <= 0) {
          const again = this.mode === 'chase';
          this.mode = 'chase';
          this.repath = 0.35;
          this.pf.set(g, m, best, again);
          if (this.pf.failed || inCrack) {
            // vê a formiga mas não cabe até ela: vai até o ponto alcançável mais
            // perto e fica encarando. O ponto é estável enquanto a presa não se
            // mexer muito (recalcular a cada 0,35 s podia alternar entre dois
            // pontos em lados opostos). Nunca "ignora" a presa visível: ignorar
            // por 4 s era sair andando e voltar — o vai-e-vem.
            if (!this.edge || this.edgeFor !== best || hyp(this.edgeForPos, best) > 2.5) {
              this.edge = g.map.closestReachable(m, best);
              this.edgeFor = best;
              this.edgeForPos = pt(best);
            }
            if (this.edge) this.pf.set(g, m, this.edge);
          } else this.edge = null;
        }
        if (this.edge && hyp2(this.edge, m) < 1.2) face(m, inp, best, dt);
        // presa inalcançável (fresta/vertical): espera encarando no ponto
        // alcançável; ir direto nela quando o caminho esgota fazia oscilar
        else if (!this.pf.follow(m, inp, dt, 6)) {
          if (this.edge) face(m, inp, best, dt);
          else steer(m, inp, best.x, best.z, dt, 6);
        }
      }
      const fa = Math.abs(angDiff(m.yaw, yawTo(best.x - m.x, best.z - m.z)));
      const canAct = g.now >= this.reactUntil;
      // colado na presa: encara para bater (não fica de lado esperando)
      if (d >= 0.6 && d < def.range + MELEE_BOT + 0.6 && losNow) face(m, inp, best, dt); // colado: encarar gira sem parar
      if (canAct && d < def.range + MELEE_BOT && (d < 0.6 || fa < 0.7)) inp.attack = true; // point-blank nao exige mira
      // v1.5.0 investida do bot: mesma recarga de 8 s, reação e erro de mira humanos
      if (canAct && g.now >= (m.lungeReady || 0) && !m.carrying && clear && d > 2.4 && d < 6.4 && fa < 0.3 && this.R() < 0.8) {
        inp.lunge = true;
        inp.lungeAim = (this.R() - 0.5) * 0.24; // ±~7° de erro
      }
      const los = d < 10 && Math.abs(best.y - m.y) < 1.2 && g.map.sees(m, best);
      if (canAct && m.type === 'sapo' && los && d > 3 && d < 8.5 && fa < 0.1) inp.ability = true;
      if (canAct && m.type === 'grilo' && clear && d > 4.5 && d < 9.5 && fa < 0.15) inp.ability = true;
      if (canAct && m.type === 'louva' && m.camo && d < 2.4) inp.attack = true;
      if (canAct && g.now >= m.abilityReady) {
        if (m.type === 'lacraia' && clear && d > 3 && d < 10 && fa < 0.12) inp.ability = true;
        if (m.type === 'vespa' && los && d > 2.4 && d < 6.8 && fa < 0.1) inp.ability = true;
        if (m.type === 'escorpiao' && d < 2.7 && (d < 0.6 || fa < 0.25)) { inp.ability = true; inp.attack = false; }
        if (m.type === 'leao' && d > 4 && this.R() < dt * 0.6) inp.ability = true; // funil no caminho da volta (Claude)
      }
      // segunda habilidade
      if (canAct && g.now >= m.ability2Ready) {
        if (m.type === 'louva' && clear && d > 3 && d < 8 && g.now < (m.lungeReady || 0)) inp.ability2 = true; // Emboscada recarrega o pulo
        if (m.type === 'sapo' && d < 7 && Math.abs(best.y - m.y) < 2) inp.ability2 = true;
        if (m.type === 'grilo' && d > 5) inp.ability2 = true;
        if (m.type === 'lacraia' && d < 6) inp.ability2 = true;
        if (m.type === 'vespa' && d < 9) inp.ability2 = true;
        if (m.type === 'leao' && los && d > 1.5 && d < 6.5 && fa < 0.3) inp.ability2 = true;
      }
    } else {
      this.edge = null;
      if (this.searchGoal) {
        const h = this.searchGoal;
        if (hyp(h, m) < 1.9) { face(m, inp, h, dt); inp.interact = true; if (g.now >= m.actReady) this.searchGoal = null; return inp; }
        this.go(m, g, h.stand, 'search', 1, inp, dt);
        if (this.pf.failed) this.searchGoal = null;
      } else if (g.hatch.open && hyp(g.hatch, m) < 18) {
        // fecha a escotilha se estiver por perto (ela reabre em 20 s)
        if (hyp(g.hatch, m) < 1.8) { face(m, inp, g.hatch, dt); inp.interact = true; return inp; }
        this.go(m, g, g.hatch, 'hatch', 1.5, inp, dt);
      } else if (this.lastKnown) {
        // chegou, ou desistiu depois de um tempo procurando
        if (hyp(this.lastKnown, m) < 1.5) {
          // chegou e não achou ninguém: às vezes vasculha o esconderijo mais perto
          const h = g.hides.filter((h) => hyp(h, m) < 5).sort((a, b) => hyp(a, m) - hyp(b, m))[0];
          if (h && this.R() < 0.5) this.searchGoal = h;
          this.lastKnown = null;
        } else if (g.now - (this.lkT || 0) > 10) this.lastKnown = null; // v1.6.1: tempo de chegar lá pelo desvio (5 s expirava no meio do caminho e ele desistia); quebrar a vista continua funcionando porque a posição é velha e com erro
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
      if (m.type === 'aranha' && g.now >= m.ability2Ready && this.R() < dt * 0.08) inp.ability2 = true;
      if (m.type === 'aranha' && g.map.field(m.x, m.y + 1, m.z) < 1.6 && this.R() < dt * 0.2) inp.ability = true;
      if (m.type === 'leao' && g.map.field(m.x, m.y + 1, m.z) < 1.6 && this.R() < dt * 0.2) inp.ability = true; // funil nas passagens estreitas
    }
    return inp;
  }
}
