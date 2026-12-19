// v1.9.6 desempenho 2: mergeStatic nos grupos restantes (torrões, gravetos,
// monte da parede, casulo) e na formiga por grupo animado.
// Rodar: node --loader ./tests/loader.mjs tests/v196_batch.mjs
import assert from 'node:assert';
const { mergeStatic } = await import('../src/batch.js');
const { makeAnt, makeCocoon, makeWallMound } = await import('../src/models.js');

// --- mergeStatic com malhas falsas de geometria real (o stub não tem isMesh)
const geo = () => ({
  attributes: {
    position: { array: new Float32Array(9), count: 3, itemSize: 3, getX: () => 0, getY: () => 0, getZ: () => 0 },
    normal: { getX: () => 0, getY: () => 1, getZ: () => 0 },
    uv: { getX: () => 0, getY: () => 0 },
  },
  index: { count: 3, getX: (i) => i },
});
const mesh = (material) => ({ isMesh: true, material, geometry: geo(), children: [], userData: {}, matrix: {}, updateMatrix() {} });
const group = () => ({ children: [], add(o) { this.children.push(o); }, remove(o) { this.children = this.children.filter((c) => c !== o); } });

const wood = {}, crack = {};
const stick = group();
const parts = [mesh(wood), mesh(wood), mesh(wood), mesh(crack), mesh(crack)];
parts.forEach((m) => stick.add(m));
const saved = mergeStatic(stick, { keep: (o) => o.material === crack });
assert.equal(saved, 2, 'tronco+galhos 3->1 economiza 2 chamadas');
assert.equal(stick.children.length, 3, '1 mesclada + 2 rachaduras preservadas');
assert.ok(parts.slice(3).every((c) => stick.children.includes(c)), 'keep preserva as rachaduras por estágio');

const solo = group(); solo.add(mesh(wood));
assert.equal(mergeStatic(solo), 0, 'grupo de 1 não mescla');
assert.equal(solo.children.length, 1);

// --- modelos constroem e animam com o merge ligado (no stub ele é no-op,
//     no navegador mescla; a hierarquia animada tem que sobreviver aos dois)
const ant = makeAnt(0xffcc00);
assert.equal(ant.legs.length, 6, '6 pernas');
assert.equal(ant.antennae.length, 2, '2 antenas');
assert.ok(ant.head, 'cabeça presente');
ant.animate(0.016, 2);
const ant2 = makeAnt(0x00ccff);
assert.notEqual(ant.root, ant2.root, 'formigas independentes (material não compartilhado entre elas)');
assert.ok(makeCocoon().children.length >= 1, 'casulo constrói');
assert.ok(makeWallMound(false).children.length >= 1, 'monte vazio constrói');
assert.ok(makeWallMound(true).children.length >= 1, 'monte cheio constrói');

console.log('  mergeStatic: 3->1 com keep preservando rachaduras; formiga/casulo/monte íntegros');
console.log('v196_batch OK');
