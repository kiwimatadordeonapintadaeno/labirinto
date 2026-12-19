// Fuga (pedido do Mateus): encostou na saída liberada, fugiu — sem cavar.
// Animação: câmera fica pra trás, formiga anda até o centro, pula e escala
// até a luz, some, e aparece "ESCAPOU!".
export const ESCAPE_ANIM = { walk: 0.7, climb: 1.5, hold: 0.45 };
export const ESCAPE_TOTAL = ESCAPE_ANIM.walk + ESCAPE_ANIM.climb + ESCAPE_ANIM.hold;
// t: segundos desde encostar. Devolve fase e progresso 0..1 de cada trecho.
export function escapePhase(t) {
  if (t < ESCAPE_ANIM.walk) return { phase: 'walk', k: t / ESCAPE_ANIM.walk };
  if (t < ESCAPE_ANIM.walk + ESCAPE_ANIM.climb) return { phase: 'climb', k: (t - ESCAPE_ANIM.walk) / ESCAPE_ANIM.climb };
  if (t < ESCAPE_TOTAL) return { phase: 'gone', k: (t - ESCAPE_ANIM.walk - ESCAPE_ANIM.climb) / ESCAPE_ANIM.hold };
  return { phase: 'done', k: 1 };
}
export const easeOut = (k) => 1 - (1 - Math.min(Math.max(k, 0), 1)) ** 3;
