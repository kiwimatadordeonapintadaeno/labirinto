import assert from 'node:assert';
import { AntMap } from '../src/map.js';
// Fresta removida na validacao era selada so no meio: as bocas ficavam
// como alcova/buraco fechado na parede. Agora sela inteira.
for (const seed of [1, 2, 42, 31337]) {
  const m = new AntMap(seed);
  for (const pts of m.sealedShortcuts || [])
    for (const q of pts)
      assert.ok(m.field(q.x, q.f + 0.45, q.z) < 0.05,
        `seed ${seed}: boca selada ainda aberta (${m.field(q.x, q.f + 0.45, q.z).toFixed(2)})`);
  const rep = m.deadEndReport();
  assert.equal(rep.rooms.length, 0, `seed ${seed}: sala beco`);
  assert.equal(rep.monster.length, 0, `seed ${seed}: beco monstro`);
}
console.log('v2320 ok');
