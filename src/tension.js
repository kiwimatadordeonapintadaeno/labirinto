// Tensão barata (v1.8.3): "o predador está te observando".
// Ideia certa do dono no pacote de tensão: o aviso só vem quando o monstro
// sustenta o olhar na formiga de longe e em silêncio — não é radar.
// Correndo, investindo, carregando, camuflado ou atordoado: sem aviso
// (a perseguição já se anuncia sozinha). Perto demais também não: aí quem
// fala é o coração. Um aviso por episódio; só rearma depois que o olhar
// quebra por resetAfter segundos, e nunca antes do cooldown.
export const WATCHED = {
  minDist: 6,     // abaixo disso o coração/passo já entregam
  maxDist: 20,    // além disso olhar não é ameaça legível
  cone: 0.6,      // rad (~34°) do eixo do olhar do monstro
  hold: 1.2,      // olhar sustentado antes de avisar
  cooldown: 25,   // mínimo entre avisos
  resetAfter: 3,  // olhar quebrado por isso rearma o episódio
};

export function watchedGaze({ dist, angle, los, camo = false, running = false,
  carrying = false, lunging = false, stunned = false, hidden = false } = {}) {
  if (!Number.isFinite(dist) || !Number.isFinite(angle) || !los) return false;
  if (camo || running || carrying || lunging || stunned || hidden) return false;
  return dist >= WATCHED.minDist && dist <= WATCHED.maxDist && Math.abs(angle) <= WATCHED.cone;
}

export class WatchedTracker {
  constructor() {
    this.since = null;      // quando o olhar atual começou
    this.lastGazeAt = -1e9;
    this.cooldownUntil = -1e9;
    this.armed = true;
    this.wasGaze = false;
  }
  // Retorna true só no instante em que o aviso deve aparecer.
  update(now, gaze) {
    if (!gaze) {
      this.wasGaze = false;
      if (now - this.lastGazeAt >= WATCHED.resetAfter) { this.since = null; this.armed = true; }
      return false;
    }
    // olhar que volta depois de quebrar por resetAfter = episódio novo;
    // olhar contínuo (mesmo com checagens espaçadas) não rearma sozinho
    if (!this.wasGaze && now - this.lastGazeAt >= WATCHED.resetAfter) { this.since = null; this.armed = true; }
    this.wasGaze = true;
    this.lastGazeAt = now;
    if (this.since === null) this.since = now;
    if (this.armed && now >= this.cooldownUntil && now - this.since >= WATCHED.hold) {
      this.armed = false;
      this.cooldownUntil = now + WATCHED.cooldown;
      return true;
    }
    return false;
  }
}
