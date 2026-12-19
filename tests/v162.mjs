// Regressão v1.6.2: bot monstro CARREGANDO uma formiga ficava indo e
// voltando sem enterrar (pista do Mateus: "quase sempre acontece quando o
// monstro tá carregando alguma formiga"), mesmo com o jogador na frente.
// Causa: o ponto de enterro era o mais perto em linha reta, reavaliado a
// cada tick — costumava estar em outro andar/atrás de parede (rota real de
// 68-198 m); ao andar, outro ponto virava o "mais perto" e a rota invertia
// (25-28 trocas de destino, 17-21 reversões, nunca enterrava). Agora ele
// escolhe pela rota real mais curta e se compromete até enterrar.
// Rodar: node --loader ./tests/loader.mjs tests/v162.mjs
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

const { Game } = await import('../src/game.js');
const { emptyInput } = await import('../src/controls.js');
const { MonsterBot } = await import('../src/ai.js');
const anyProxy = () => new Proxy(function () {}, { get: (t, p) => p === Symbol.toPrimitive ? () => 0 : anyProxy(), apply: () => anyProxy(), set: () => true });
const renderer = { domElement: el(), setSize() {}, setPixelRatio() {}, render() {}, setRenderTarget() {}, getSize: (v) => v, getDrawingBufferSize: (v) => { v.x = 1280; v.y = 720; return v; }, getPixelRatio: () => 1, capabilities: {} };
const ui = { setupHud() {}, updateHud() {}, toast() {}, place() {}, caption() {}, dangerDir() {}, scare() {}, flash() {}, flashWhite() {}, hitFrom() {}, hitMark() {}, showJoy() {}, moveJoy() {}, hideJoy() {}, setSprint() {}, lastAnt() {} };
const controls = { stopSprint() {}, read: () => emptyInput(), reset() {}, enabled: true };

// monstro já carregando a vítima num nó alcançável; jogador parado visível
// na frente dele (ou longe, se visible=false). Mede reversões de direção,
// trocas de destino de enterro e se conclui o enterro.
function scenario(seed, type, frac, visible = true, secs = 45) {
  const g = new Game({ renderer, ui, sfx: anyProxy(), controls, role: 'ant', monsterType: type, seed, onEnd: () => {}, coarse: false });
  const m = g.monster, local = g.local, victim = g.ants[1];
  const nodes = g.map.nodes.filter((n) => n.mon && !n.narrow && (!g.map.reach || g.map.reach[n.i]));
  const start = nodes[Math.floor(frac * (nodes.length - 1))];
  for (const s of g.spots) s.ant = null;
  for (const a of g.ants) { a.state = 'down'; a.ctrl = { update: () => emptyInput() }; a.hidden = null; a.egg = null; }
  Object.assign(local, { state: 'ok', hp: 2, x: g.map.spawnRoom.x, y: g.map.spawnRoom.f, z: g.map.spawnRoom.z });
  Object.assign(victim, { state: 'carried', hp: 1, x: start.x, y: start.y, z: start.z, burials: 0 });
  Object.assign(m, { x: start.x, y: start.y, z: start.z, yaw: 0, carrying: victim, bites: 0, actReady: 0, recoverUntil: 0, stunUntil: -1e9 });
  m.ctrl = new MonsterBot(() => 0.5);
  if (visible) {
    let placed = false;
    for (let d = 6; d >= 3 && !placed; d -= 0.5)
      for (let k = 0; k < 16 && !placed; k++) {
        const ang = (k * Math.PI) / 8, x = m.x + Math.cos(ang) * d, z = m.z + Math.sin(ang) * d;
        const f = g.map.floorNear(x, z, m.y);
        if (f === null || Math.abs(f - m.y) > 0.8) continue;
        const p = { x, y: f, z };
        if (g.map.sees({ ...m, eye: m.eye }, { ...p, eye: 0.4 })) {
          Object.assign(local, p);
          m.yaw = Math.atan2(-(p.x - m.x), -(p.z - m.z));
          placed = true;
        }
      }
    assert.ok(placed, `${type} seed ${seed}: sem lugar visível para o jogador`);
  }
  let prev = { x: m.x, z: m.z }, prevDir = null, reversals = 0, travel = 0;
  let lastSpot = null, spotSwitches = 0, buryAt = null;
  for (let i = 0; i < secs * 60 && !g.over; i++) {
    g.update(1 / 60);
    if (victim.state === 'buried') { buryAt = g.now; break; }
    if (i % 15 === 0) {
      const cs = m.ctrl.carrySpot || null;
      if (lastSpot && cs && cs !== lastSpot) spotSwitches++;
      if (cs) lastSpot = cs;
      const vx = m.x - prev.x, vz = m.z - prev.z, sp = Math.hypot(vx, vz);
      travel += sp;
      if (sp > 0.12) {
        const dir = { x: vx / sp, z: vz / sp };
        if (prevDir && dir.x * prevDir.x + dir.z * prevDir.z < -0.5) reversals++;
        prevDir = dir;
      }
      prev = { x: m.x, z: m.z };
    }
  }
  return { buryAt, reversals, travel, spotSwitches, state: victim.state };
}

// cenários que reproduziam o vai-e-vem carregando (antes: nunca enterravam,
// 17-21 reversões, 25-28 trocas de destino em 45 s)
for (const [seed, type, frac, visible] of [
  [2, 'sapo', 0.18, true], [2, 'sapo', 0.18, false],
  [3, 'escorpiao', 0.36, true], [3, 'sapo', 0.54, true],
  [2, 'escorpiao', 0.18, true], [5, 'sapo', 0.9, true],
  [1, 'sapo', 0.36, true], [3, 'sapo', 0.54, false],
]) {
  const r = scenario(seed, type, frac, visible);
  console.log(`${type} seed${seed} frac${frac} vis=${visible}: enterrou em ${r.buryAt?.toFixed(1)}s, reversões ${r.reversals}, trocas de destino ${r.spotSwitches}, andou ${r.travel.toFixed(0)}m`);
  assert.ok(r.buryAt !== null && r.buryAt < 30, `${type} seed ${seed}: não enterrou carregando (state=${r.state})`);
  assert.ok(r.reversals <= 3, `${type} seed ${seed}: vai-e-vem carregando (${r.reversals} reversões)`);
  assert.ok(r.spotSwitches <= 2, `${type} seed ${seed}: destino de enterro alternando (${r.spotSwitches} trocas)`);
}

console.log('v162 OK');
