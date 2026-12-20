// v2.3.1: lacraia longa (22 gomos) com corpo que segue o rastro da cabeça (estilo cobrinha)
import assert from 'node:assert/strict';
import { builders } from '../src/models.js';

const m = builders.lacraia();
const segs = m.segments.filter((s) => !s.head);
assert.equal(segs.length, 22, '22 gomos');
const STEP = 1 / 60, SPD = 3;
const world = (s) => { // posição do gomo no mundo (root gira em yaw)
  const y = m.root.rotation.y, c = Math.cos(y), n = Math.sin(y), p = s.g.position;
  return { x: m.root.position.x + p.x * c + p.z * n, z: m.root.position.z - p.x * n + p.z * c, y: m.root.position.y + p.y };
};
const path = []; // caminho real da cabeça
let x = 0, z = 0, yaw = 0;
const tick = (turn = 0, dy = 0) => {
  yaw += turn * STEP; x += -Math.sin(yaw) * SPD * STEP; z += -Math.cos(yaw) * SPD * STEP;
  Object.assign(m.root.position, { x, y: m.root.position.y + dy * STEP, z }); m.root.rotation.y = yaw;
  m.animate(STEP, 0.0001, 3.5, 0.35, -1, -1, true); // velocidade ~0: sem ondulação, só o rastro
  path.push({ x, z });
};
Object.assign(m.root.position, { x: 0, y: 0, z: 0 }); m.animate(STEP, 0, 3.5, 0.35, -1, -1, true);
// nasce esticada pra trás (+Z), não enrolada
assert.ok(world(segs[21]).z > 5, 'nasce esticada: rabo ~6 m atrás');
for (let i = 0; i < 180; i++) tick(0);          // 9 m reto
for (let i = 0; i < 90; i++) tick(Math.PI / 1.5); // curva de 90°
for (let i = 0; i < 60; i++) tick(0);
// cada gomo está em cima do caminho que a cabeça fez
const distToPath = (p) => Math.min(...path.map((q) => Math.hypot(q.x - p.x, q.z - p.z)));
for (const s of segs) if (process.env.DBG) console.log(s.t.toFixed(2), distToPath(world(s)).toFixed(3), JSON.stringify(s.g.position)); for (const s of segs) assert.ok(distToPath(world(s)) < 0.06, `gomo ${s.t.toFixed(2)} fora do rastro`);
// espaçamento estável entre vizinhos (~0,27 m), mesmo dobrando a curva
for (let i = 1; i < segs.length; i++) {
  const a = world(segs[i - 1]), b = world(segs[i]), d = Math.hypot(a.x - b.x, a.z - b.z);
  assert.ok(d > 0.2 && d < 0.3, `espaço ${i}: ${d.toFixed(3)}`);
}
// o rabo ainda está no trecho reto (x≈0) enquanto a cabeça já virou: segue, não gira junto
assert.ok(Math.abs(world(segs[21]).x) > 0.5 || Math.abs(world(segs[21]).z - path[150].z) < 8, 'rabo segue o rastro');
// gomos giram pra apontar ao vizinho da frente: na curva, yaw do meio != yaw da cabeça
assert.ok(segs.some((s) => Math.abs(s.g.rotation.y) > 0.4), 'gomos dobram na curva');
// rampa: corpo acompanha a altura do rastro
for (let i = 0; i < 120; i++) tick(0, 0.5);
assert.ok(segs[21].g.position.y < -0.3, 'rabo fica mais baixo que a cabeça subindo a rampa');
// teletransporte reinicia sem esticar 50 m de corpo
Object.assign(m.root.position, { x: 50, y: 0, z: 50 }); m.animate(STEP, 0, 3.5, 0.35, -1, -1, true);
assert.ok(Math.hypot(world(segs[21]).x - 50, world(segs[21]).z - 50) < 7, 'teleporte reinicia o rastro');
console.log('ok v231 lacraia corpo');
