// Fingir de morta (Claude, issue #8, vencedora da #4).
// Em campo aberto, com o monstro por perto, a formiga vira de barriga pra cima
// e fica imóvel e muda. O bot monstro ignora a 3 m ou mais, MENOS se ela era o
// alvo dele (viu deitar, vai conferir). Grilo (antenas) e vibração da aranha
// furam o fingimento. Levantar é martelando (3 toques); de pé fica lenta 1 s.
export const FEIGN = {
  NEAR: 16,     // só dá pra fingir com o monstro a até 16 m (evita fingir sem querer)
  RISE: 3,      // toques pra levantar
  SLOW: 1,      // s lenta depois de levantar
  IGNORE: 3,    // bot monstro ignora a partir desta distância
  COOLDOWN: 2,  // s antes de poder fingir de novo
};

export class Feign {
  constructor(g) { this.g = g; }

  // dá pra fingir agora? (só jogador humano; bots não fingem)
  canStart(e) {
    const g = this.g, m = g.monster;
    if (e.kind !== 'ant' || e.ctrl || !e.alive || e.hidden || e.feigning || e.pit || e.egg) return false;
    if (e.state !== 'ok' && e.state !== 'hurt') return false;
    if (g.now < (e.feignReady || 0)) return false;
    return !!m && Math.hypot(m.x - e.x, m.z - e.z) < FEIGN.NEAR && Math.abs(m.y - e.y) < 4;
  }

  start(e) {
    const g = this.g;
    if (!this.canStart(e)) return false;
    e.feigning = { t: g.now, state: e.state, taps: 0 };
    e.collecting = e.action = null;
    e.running = false;
    e.speedNow = 0;
    for (const egg of g.eggs) if (egg.claim === e) egg.claim = null;
    if (e === g.local) g.controls.stopSprint?.();
    if (g.near(e)) g.sfx.thud?.();
    return true;
  }

  stop(e, slow = true) {
    const g = this.g;
    if (!e.feigning) return;
    e.feigning = null;
    e.feignReady = g.now + FEIGN.COOLDOWN;
    if (slow) e.slowUntil = Math.max(e.slowUntil || 0, g.now + FEIGN.SLOW);
  }

  // passo da formiga fingindo. true = consumiu o passo (não anda).
  step(e, inp) {
    const f = e.feigning;
    if (!f) return false;
    // tomou dano, foi agarrada, caiu etc.: acabou o teatro
    if (!e.alive || e.state !== f.state || e.hidden) { this.stop(e, false); return false; }
    e.speedNow = 0;
    e.running = false;
    const rising = (inp.presses || 0) > 0 ? Math.min(inp.presses, 3) : inp.interact && !e.prevInteract ? 1 : 0;
    e.prevInteract = !!inp.interact;
    f.taps += rising;
    if (f.taps >= FEIGN.RISE) this.stop(e, true);
    return true;
  }

  // o bot monstro acredita? (chamado na percepção do ai.js)
  fools(m, a, keep) {
    if (!a.feigning || keep) return false;
    if (a.item === 'vagalume') return false; // v2.2.8 (#4): brilho de 6 m nao some porque deitou
    const g = this.g;
    if (g.senses(m, a) || g.now < a.revealUntil) return false;
    return Math.hypot(a.x - m.x, a.z - m.z) >= FEIGN.IGNORE;
  }
}
