// v2.3.9: invariantes do mapa apos areas abertas maiores (v2.3.0 quebrou
// collision/v140/v150/v170): verticais so-formiga em todo par de andares,
// sem beco, meio da fresta barrado pro monstro pequeno.
// Rodar: node --loader ./tests/loader.mjs tests/v239_mapa.mjs
import assert from 'node:assert';
const { AntMap } = await import('../src/map.js');

for (const seed of [42, 7, 99, 17]) {
  const m = new AntMap(seed);
  for (const L of [0, 1]) {
    const verts = m.shortcuts.filter((s) => s.vertical && s.level === L).length;
    assert.ok(verts >= 2, `seed ${seed}: verticais ${L}<->${L + 1} >= 2 (veio ${verts})`);
  }
  const cracks = m.shortcuts.filter((s) => s.crack && !s.vertical);
  assert.ok(cracks.length >= 13, `seed ${seed}: frestas >= 13 (veio ${cracks.length})`);
  for (const sc of cracks) {
    const p = sc.pts[Math.floor(sc.pts.length / 2)];
    const f = m.floorNear(p.x, p.z, p.f + 0.35, 0.7, 1.0) ?? p.f;
    assert.ok(!m.walkable(p.x, f, p.z, 0.5, true, 1, 1), `seed ${seed}: meio da fresta barrado pro monstro`);
  }
  const rep = m.deadEndReport();
  assert.equal(rep.ant.length, 0, `seed ${seed}: becos de formiga`);
  assert.equal(rep.monster.length, 0, `seed ${seed}: becos de monstro grande`);
  console.log(`seed ${seed}: verticais ok, ${cracks.length} frestas, becos 0`);
}
console.log('v239_mapa OK');
