// Fungos piscando (pacote de tensão, ideia 5A do dono): de tempos em
// tempos um trecho de fungos apaga por alguns segundos e volta suave.
// Não é sinal do monstro — é o formigueiro respirando, e a dúvida é o
// terror. Regras de justiça: um trecho por vez (nunca o mapa inteiro),
// nunca onde uma formiga caída/ferida está se curando, fade suave nas
// duas pontas (nada de flash) e piso de brilho (não vira breu total).
export const FUNGUS_BLINK = {
  firstMin: 12,  // primeiro apagão não cai na abertura da partida
  firstMax: 35,
  minGap: 25,    // entre apagões do mesmo trecho
  maxGap: 45,
  minDark: 2,    // duração do apagão
  maxDark: 4,
  fade: 0.6,     // apaga/acende suave
  floor: 0.12,   // brilho mínimo (silhueta, não breu)
  retry: 5,      // adiado (protegido ou outro trecho apagado): tenta de novo
};

const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

export class FungusBlink {
  constructor(count, rand = Math.random) {
    this.rand = rand;
    this.clusters = Array.from({ length: count }, () => ({
      nextAt: FUNGUS_BLINK.firstMin + rand() * (FUNGUS_BLINK.firstMax - FUNGUS_BLINK.firstMin),
      darkStart: null,
      darkUntil: null,
    }));
  }
  gap() { return FUNGUS_BLINK.minGap + this.rand() * (FUNGUS_BLINK.maxGap - FUNGUS_BLINK.minGap); }
  // protectedFlags[i]: formiga caída/ferida se curando naquele trecho.
  // Retorna o nível de brilho (floor..1) de cada trecho.
  update(now, protectedFlags = []) {
    const B = FUNGUS_BLINK;
    let anyDark = this.clusters.some((c) => c.darkUntil !== null && now < c.darkUntil);
    return this.clusters.map((c, i) => {
      if (protectedFlags[i]) {
        if (c.darkUntil !== null) { c.darkStart = c.darkUntil = null; c.nextAt = now + B.retry + this.rand() * B.retry; }
        else if (now >= c.nextAt) c.nextAt = now + B.retry;
        return 1;
      }
      if (c.darkUntil === null && now >= c.nextAt) {
        if (anyDark) { c.nextAt = now + B.retry; return 1; } // um trecho por vez
        c.darkStart = now;
        c.darkUntil = now + B.minDark + this.rand() * (B.maxDark - B.minDark);
        anyDark = true;
      }
      if (c.darkUntil === null) return 1;
      if (now >= c.darkUntil) {
        c.darkStart = c.darkUntil = null;
        c.nextAt = now + this.gap();
        return 1;
      }
      const down = smooth((now - c.darkStart) / B.fade);
      const up = smooth((c.darkUntil - now) / B.fade);
      return B.floor + (1 - B.floor) * (1 - Math.min(down, up));
    });
  }
}
