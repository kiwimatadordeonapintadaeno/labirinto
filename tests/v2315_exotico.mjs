import assert from 'node:assert';
import { AntMap } from '../src/map.js';
for (const seed of [42,7,99,123,31337]) {
  const m = new AntMap(seed);
  const lens = m.shortcuts.map(s=>Math.hypot(s.a.x-s.b.x,s.a.z-s.b.z));
  assert.ok(Math.max(...lens) >= 18, `seed ${seed}: exotico >=18 (veio ${Math.max(...lens).toFixed(1)})`);
  assert.ok(m.shortcuts.filter(s=>s.vertical).length>=3, 'verticais');
  for (const sc of m.shortcuts) assert.ok(m.validateShortcut(sc), `seed ${seed}: boca sem saida`);
}
console.log('v2315 ok');
