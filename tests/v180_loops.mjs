// v1.8.0 (Pacote 1, metade Muse): loops de fuga por bioma, torrão no
// teto (paleta) e parede de terra, bots usando, sem beco mantido.
// Rodar: node --loader ./tests/loader.mjs tests/v180.mjs
import assert from 'node:assert';
const ctx = new Proxy({}, { get: (t, p) => p === 'measureText' ? () => ({ width: 10 }) : p === 'canvas' ? {} : (typeof p === 'string' ? (() => ctx) : undefined), set: () => true });
function el() {
  return new Proxy({
    style: { setProperty() {} }, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, children: [], width: 300, height: 150,
    appendChild(c) { this.children.push(c); return c; }, append(...c) { this.children.push(...c); }, addEventListener() {}, getContext: () => ctx,
    querySelector: () => el(), querySelectorAll: () => [], setAttribute() {}, focus() {}, click() {}, remove() {},
  }, { get(t, p) { if (p in t) return t[p]; if (typeof p === 'symbol') return undefined; return ''; }, set(t, p, v) { t[p] = v; return true; } });
}
globalThis.document = { createElement: () => el(), getElementById: () => el(), querySelector: () => el(), querySelectorAll: () => [], body: el(), documentElement: el(), addEventListener() {}, hidden: false };
globalThis.window = globalThis;
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.localStorage = { _m: {}, getItem(k) { return this._m[k] ?? null; }, setItem(k, v) { this._m[k] = v; } };
globalThis.innerWidth = 1280; globalThis.innerHeight = 720; globalThis.devicePixelRatio = 1;
globalThis.requestAnimationFrame = () => 0; globalThis.addEventListener = () => {};
globalThis.location = { search: '', href: 'http://localhost/' };

const { AntMap } = await import('../src/map.js');
const { Game, V180 } = await import('../src/game.js');
const { emptyInput } = await import('../src/controls.js');

// ---- mapa: 2 loops por bioma, torrão por loop, zero beco ----
for (const seed of [42, 7, 99, 123, 31337]) {
  const t0 = performance.now();
  const m = new AntMap(seed);
  const genMs = performance.now() - t0;
  const per = [0, 0, 0, 0, 0];
  for (const l of m.loops) per[l.biome]++;
  assert.deepEqual(per, [2, 2, 2, 2, 2], `seed ${seed}: 2 loops por bioma (${per})`);
  assert.equal(m.clods.length, m.loops.length, `seed ${seed}: 1 torrão por loop`);
  assert.ok(m.wallSpots.length >= 8, `seed ${seed}: pontos de parede (${m.wallSpots.length})`);
  const dead = m.deadEndReport();
  assert.equal(dead.rooms.length + dead.ant.length + dead.monster.length, 0, `seed ${seed}: zero beco`);
  // anel do loop transitável para formiga e monstro grande (contornável)
  for (const l of m.loops) {
    let antOk = 0, monOk = 0;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const x = l.x + Math.cos(a) * 2.3, z = l.z + Math.sin(a) * 2.3;
      if (m.walkable(x, l.y, z, 0.28, false)) antOk++;
      if (m.walkable(x, l.y, z, 0.5, true, 1, 3)) monOk++;
    }
    assert.ok(antOk >= 5, `seed ${seed}: anel do loop p/ formiga (${antOk}/8)`);
    assert.ok(monOk >= 3, `seed ${seed}: monstro grande contorna (${monOk}/8)`);
  }
  console.log(`seed ${seed}: loops ${per.join('/')} paredes ${m.wallSpots.length} becos 0 geração ${Math.round(genMs)}ms`);
}

// ---- partida: torrão atordoa 2 s, volta em 90 s, monstro quebra em 2 ----
const anyProxy = () => new Proxy(function () {}, { get: (t, p) => p === Symbol.toPrimitive ? () => 0 : anyProxy(), apply: () => anyProxy(), set: () => true });
const renderer = { domElement: el(), setSize() {}, setPixelRatio() {}, render() {}, setRenderTarget() {}, getSize: (v) => v, getDrawingBufferSize: (v) => { v.x = 1280; v.y = 720; return v; }, getPixelRatio: () => 1, capabilities: {} };
const ui = { setupHud() {}, updateHud() {}, toast() {}, place() {}, caption() {}, dangerDir() {}, scare() {}, flash() {}, flashWhite() {}, hitFrom() {}, hitMark() {}, showJoy() {}, moveJoy() {}, hideJoy() {}, setSprint() {} };
const controls = { read: () => emptyInput(), reset() {}, enabled: true, stopSprint() {} };
const g = new Game({ renderer, ui, sfx: anyProxy(), controls, role: 'ant', monsterType: 'sapo', seed: 42, onEnd: () => {}, coarse: false });
const events = [];
g.onV180 = (ev) => events.push(ev.type);
const ant = g.ants[1], m = g.monster;
const clod = g.clods[0];
ant.x = clod.x; ant.y = clod.y; ant.z = clod.z;
m.x = clod.x; m.y = clod.y; m.z = clod.z; m.stunUntil = 0; m.armorUntil = 0;
assert.equal(g.v180Target(ant)?.kind, 'clod', 'helpTarget oferece o torrão');
g.v180Action(ant, 'clod', clod, 0.3, 1);
assert.ok(clod.fallAt > g.now, 'torrão agendado para cair');
g.now = clod.fallAt + 0.01;
g.updateV180(0.016);
assert.ok(Math.abs(m.stunUntil - g.now - V180.clodStun) < 0.05, `atordoa ${V180.clodStun}s`);
assert.ok(Math.abs(clod.readyAt - g.now - V180.clodCooldown) < 0.05, 'volta em 90 s');
assert.ok(events.includes('clodDrop') && events.includes('clodStun'), 'eventos p/ Claude');
// monstro quebra outro torrão com 2 golpes
const clod2 = g.clods[1];
m.x = clod2.x - 1; m.y = clod2.y; m.z = clod2.z; m.yaw = Math.atan2(-(clod2.x - m.x), -(clod2.z - m.z));
m.atkReady = 0; m.stunUntil = 0;
assert.ok(g.clodAhead(m), 'torrão à frente do monstro');
g.hitClod(m, clod2);
assert.equal(clod2.hp, 1, '1º golpe racha');
g.now += 1; m.atkReady = 0;
g.hitClod(m, clod2);
assert.ok(clod2.readyAt > g.now + 80 && !clod2.group.visible, '2º golpe quebra (cooldown 90 s)');
assert.ok(events.includes('clodBreak'), 'evento clodBreak');

// ---- parede: 1,5 s p/ levantar, 1 por formiga, monstro quebra em 3 ----
const spot = g.wallSpots[0];
ant.x = spot.x; ant.y = spot.y; ant.z = spot.z;
g.v180Action(ant, 'wallbuild', spot, 1.6, 1);
assert.ok(spot.wall && spot.wall.kind === 'dirtwall', 'parede levantada');
assert.ok(g.blocking(spot.wall), 'parede bloqueia o monstro');
assert.equal(g.blockedAt(spot.x, spot.y, spot.z, 0.28, true), null, 'formiga passa');
const spot2 = g.wallSpots[1];
g.v180Action(ant, 'wallbuild', spot2, 1.6, 1);
assert.equal(g.blockers.filter((b) => b.kind === 'dirtwall' && b.owner === ant && !b.broken).length, 1, 'máx. 1 parede por formiga');
const wall = spot2.wall;
for (let i = 0; i < 3; i++) { wall.nextHit = 0; g.hitBlocker(m, wall); }
assert.ok(wall.broken && !spot2.wall, 'monstro quebra a parede em 3 golpes');
assert.ok(events.includes('wallBuild') && events.includes('wallBreak'), 'eventos de parede');

// ---- bots usam: formiga bot derruba torrão, monstro bot quebra torrão ----
const g2 = new Game({ renderer, ui, sfx: anyProxy(), controls, role: 'ant', monsterType: 'aranha', seed: 7, onEnd: () => {}, coarse: false });
const botAnt = g2.ants.find((a) => a.ctrl);
const c3 = g2.clods[0];
botAnt.x = c3.x; botAnt.y = c3.y; botAnt.z = c3.z;
g2.monster.x = c3.x; g2.monster.y = c3.y; g2.monster.z = c3.z; g2.monster.stunUntil = 0;
const inpA = botAnt.ctrl.update(botAnt, g2, 1 / 60);
assert.equal(inpA.target?.kind, 'clod', 'formiga bot derruba o torrão no monstro');
const mb = g2.monster.ctrl;
g2.ants.forEach((a) => { a.x = 2; a.y = 1.5; a.z = 2; });
const c4 = g2.clods[1];
g2.monster.x = c4.x - 1; g2.monster.y = c4.y; g2.monster.z = c4.z;
g2.monster.yaw = Math.atan2(-(c4.x - g2.monster.x), -(c4.z - g2.monster.z));
const inpM = mb.update(g2.monster, g2, 1 / 60);
assert.ok(inpM.attack, 'monstro bot quebra o torrão sem presa perto');

// ---- sim curta: ninguém trava, bots não completam sozinhos ----
for (let i = 0; i < 90 * 60 && !g2.over; i++) g2.update(1 / 60);
assert.ok(g2.eggsTaken < 7, `bots não completam sozinhos (${g2.eggsTaken} ovos)`);
console.log(`sim 90s: ovos ${g2.eggsTaken} estados ${g2.ants.map((a) => a.state).join(',')} eventos v180 ${g2.v180Events.length}`);
console.log('v180 OK');
