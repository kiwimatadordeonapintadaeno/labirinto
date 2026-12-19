// #6 desempenho: número de PointLights visíveis fica fixo (trocar recompila
// todos os shaders, ~1 s travado). Rodar: node --loader ./tests/loader.mjs tests/v193_perf.mjs
import assert from 'node:assert';
const { LightSlots } = await import('../src/lightslots.js');
const node = (extra = {}) => ({ visible: true, parent: null, children: [], userData: {}, ...extra,
  add(c) { c.parent = this; this.children.push(c); }, traverse(fn) { fn(this); for (const c of this.children) c.traverse(fn); } });
const scene = node();
scene.add = function (c) { if (!c.traverse) { c.children = []; c.traverse = function (fn) { fn(this); }; } c.parent = this; this.children.push(c); };
const lights = [0, 1, 2, 3, 4].map(() => { const l = node({ isPointLight: true }); scene.add(l); return l; });
const holder = node(); scene.add(holder);
const evt = node({ isPointLight: true }); holder.add(evt);
holder.visible = false; // luz de evento escondida pelo pai
const slots = new LightSlots(scene, 7);
const count = () => { let n = 0; scene.traverse((o) => { if (o.isPointLight && LightSlots.shown(o)) n++; }); return n; };
const seen = new Set();
for (let step = 0; step < 200; step++) {
  lights.forEach((l) => (l.visible = Math.random() < 0.5));
  holder.visible = Math.random() < 0.3;
  slots.balance();
  seen.add(count());
}
assert.deepEqual([...seen], [7], 'sempre 7 PointLights visíveis');
// mais luz que o alvo: sobe uma vez e estabiliza
lights.forEach((l) => (l.visible = true)); holder.visible = true;
for (let i = 0; i < 3; i++) { const l = node({ isPointLight: true }); scene.add(l); }
slots.balance(); const big = count();
lights[0].visible = false; slots.balance();
assert.equal(count(), big, 'depois de crescer, continua fixo');
console.log('  luzes visíveis fixas em 7; cresceu pra', big, 'quando precisou');
console.log('v193_perf OK');
