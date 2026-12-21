import assert from 'node:assert';
import { AntMap } from '../src/map.js';
// Bifurcação Y: ramo do meio do túnel exótico até uma terceira boca.
// A formiga atravessa a junção (cadeias ligadas), o monstro pequeno é
// barrado no meio do ramo (validateShortcut inclui a porteira).
for (const seed of [7, 99, 31337, 1]) {
  const m = new AntMap(seed);
  const exo = m.shortcuts.find((s) => s.exotic);
  const br = m.shortcuts.find((s) => s.branch);
  assert.ok(exo, `seed ${seed}: exótico presente`);
  assert.ok(br, `seed ${seed}: ramo Y presente`);
  assert.ok(Math.hypot(br.a.x - br.b.x, br.a.z - br.b.z) >= 7, `seed ${seed}: ramo tem comprimento`);
  // terceira boca longe das duas bocas do exótico
  assert.ok(Math.hypot(br.b.x - exo.a.x, br.b.z - exo.a.z) > 6, `seed ${seed}: boca Y distinta (a)`);
  assert.ok(Math.hypot(br.b.x - exo.b.x, br.b.z - exo.b.z) > 6, `seed ${seed}: boca Y distinta (b)`);
  assert.ok(m.validateShortcut(br), `seed ${seed}: ramo válido (porteira barra monstro)`);
  assert.ok(m.validateShortcut(exo), `seed ${seed}: exótico segue válido`);
  assert.equal(br.mouths.length, 1, `seed ${seed}: só a boca nova ganha arco`);
  // atravessa a junção: BFS na rede da formiga da boca do exótico até a boca Y
  const start = exo.chain[0], goal = br.chain[br.chain.length - 1];
  const seen = new Set([start]), queue = [start];
  while (queue.length) {
    const i = queue.shift();
    if (i === goal) break;
    for (const j of m.nodes[i].nb) if (!seen.has(j) && m.nodes[j].ant) { seen.add(j); queue.push(j); }
  }
  assert.ok(seen.has(goal), `seed ${seed}: formiga vai do exótico à boca Y pela junção`);
}
console.log('v2318 ok');
