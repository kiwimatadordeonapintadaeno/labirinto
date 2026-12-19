// "O predador está te observando" (v1.8.3): olhar sustentado de longe,
// sem virar radar. Rodar: node --loader ./tests/loader.mjs tests/watched.mjs
import assert from 'node:assert';
const { watchedGaze, WatchedTracker, WATCHED } = await import('../src/tension.js');

const base = { dist: 12, angle: 0.2, los: true };
assert.equal(watchedGaze(base), true);
assert.equal(watchedGaze({ ...base, dist: 5.9 }), false, 'perto demais: coração fala');
assert.equal(watchedGaze({ ...base, dist: 20.1 }), false, 'longe demais');
assert.equal(watchedGaze({ ...base, angle: 0.61 }), false, 'fora do cone');
assert.equal(watchedGaze({ ...base, los: false }), false, 'parede no meio');
for (const k of ['camo', 'running', 'carrying', 'lunging', 'stunned', 'hidden'])
  assert.equal(watchedGaze({ ...base, [k]: true }), false, k);
assert.equal(watchedGaze({ dist: NaN, angle: 0, los: true }), false);

// olhar curto não avisa; sustentado avisa uma vez só por episódio
const t = new WatchedTracker();
assert.equal(t.update(0, true), false);
assert.equal(t.update(1.0, true), false);
assert.equal(t.update(1.2, true), true, 'hold cumprido');
assert.equal(t.update(5, true), false, 'mesmo episódio não repete');
assert.equal(t.update(6, false), false);
// quebra curta não rearma; quebra longa rearma, mas cooldown segura
assert.equal(t.update(7, true), false);
t.update(8, false);
assert.equal(t.update(11.5, true), false, 'cooldown de 25 s');
assert.equal(t.update(26.2, true), true, 'cooldown expirou com olhar ainda sustentado: segundo episódio avisa');
console.log('watched OK');
