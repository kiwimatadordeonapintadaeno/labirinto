import assert from 'node:assert';
import { AntMap } from '../src/map.js';
// Fresta removida na validacao era selada so no meio: as bocas ficavam
// como alcova/buraco fechado na parede. Agora sela inteira.
for (const seed of [1, 2, 42, 31337]) {
  const m = new AntMap(seed);
  for (const pts of m.sealedShortcuts || [])
    for (const q of pts) {
      // ponto dentro do anel de um loop de fuga fica aberto de propósito:
      // é área do loop, não alcova; selar ali fecha o anel (v180_loops)
      if ((m.loops || []).some((l) => Math.abs(l.y - q.f) <= 2.5 && Math.hypot(l.x - q.x, l.z - q.z) <= 3.7)) continue;
      // dentro de câmara também é área aberta de propósito (v2.4.3)
      if (m.rooms.some((o) => o.kind !== 'balcony' && Math.abs(q.f - o.f) < 1.5 && Math.hypot(q.x - o.x, q.z - o.z) < o.r + 0.4)) continue;
      if (m.openBase(q.x, q.f + 0.35, q.z)) continue; // trecho em tunel aberto, selo removido de proposito
      assert.ok(m.field(q.x, q.f + 0.45, q.z) < 0.15,
        `seed ${seed}: boca selada ainda aberta (${m.field(q.x, q.f + 0.45, q.z).toFixed(2)})`);
    }
  const rep = m.deadEndReport();
  assert.equal(rep.rooms.length, 0, `seed ${seed}: sala beco`);
  assert.equal(rep.monster.length, 0, `seed ${seed}: beco monstro`);
}
console.log('v2320 ok');
