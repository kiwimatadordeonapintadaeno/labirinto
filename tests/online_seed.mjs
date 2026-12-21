// Online (#14): mesma seed = mesmo mapa em todos os aparelhos.
import assert from 'node:assert';
import { AntMap } from '../src/map.js';
const sig = (m) => JSON.stringify({
  theme: m.theme.id, seed: m.seed,
  shortcuts: m.shortcuts.map(s => [s.level, +s.a.x.toFixed(2), +s.a.z.toFixed(2), +s.b.x.toFixed(2), +s.b.z.toFixed(2), !!s.exotic, !!s.vertical]),
  exits: m.exits?.map(e => [+e.x.toFixed(2), +e.z.toFixed(2)]),
  queen: m.queen && [+m.queen.x.toFixed(2), +m.queen.z.toFixed(2)],
});
for (const seed of [7, 123, 2026]) {
  const a = sig(new AntMap(seed)), b = sig(new AntMap(seed));
  assert.equal(a, b, `seed ${seed}: mapas identicos`);
}
console.log('online_seed ok');
