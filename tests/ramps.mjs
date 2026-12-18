// Playtest: monstro grande (sapo) descendo TODAS as rampas, entrando fora do
// centro (±0,9 m), sem girar para encaixar — só empurrando na direção da rampa.
// Rodar: node --loader ./tests/loader.mjs tests/ramps.mjs
import assert from 'node:assert';
const ctx = new Proxy({}, { get: (t, p) => p === 'measureText' ? () => ({ width: 10 }) : p === 'canvas' ? {} : (typeof p === 'string' ? () => ctx : undefined), set: () => true });
function el() {
  return new Proxy({ style: { setProperty() {} }, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, children: [], width: 300, height: 150,
    appendChild(c) { return c; }, append() {}, addEventListener() {}, getContext: () => ctx,
    querySelector: () => el(), querySelectorAll: () => [], setAttribute() {}, focus() {}, click() {}, remove() {} },
    { get(t, p) { if (p in t) return t[p]; if (typeof p === 'symbol') return undefined; return ''; }, set(t, p, v) { t[p] = v; return true; } });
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
const anyProxy = () => new Proxy(function () {}, { get: (t, p) => p === Symbol.toPrimitive ? () => 0 : anyProxy(), apply: () => anyProxy(), set: () => true });
const renderer = { domElement: el(), setSize() {}, setPixelRatio() {}, render() {}, setRenderTarget() {}, getSize: (v) => v, getDrawingBufferSize: (v) => { v.x = 1280; v.y = 720; return v; }, getPixelRatio: () => 1, capabilities: {} };
const ui = { setupHud() {}, updateHud() {}, toast() {}, place() {}, caption() {}, dangerDir() {}, scare() {}, flash() {}, flashWhite() {}, hitFrom() {}, hitMark() {}, showJoy() {}, moveJoy() {}, hideJoy() {}, setSprint() {} };

let checked = 0;
for (const seed of [42, 1]) {
  const g = new Game({ renderer, ui, sfx: anyProxy(), controls: { read: () => emptyInput(), reset() {}, enabled: true }, role: 'monster', monsterType: 'sapo', seed, onEnd: () => {}, coarse: false });
  const m = g.monster;
  assert.ok(g.map.ramps.length >= 2, `seed ${seed}: rampas existem`);
  g.map.ramps.forEach((r, ri) => {
    for (const off of [0.9, -0.9]) {
      const pts = r.pts[0].f > r.pts[r.pts.length - 1].f ? r.pts : [...r.pts].reverse();
      const p0 = pts[2], p1 = pts[6];
      let dx = p1.x - p0.x, dz = p1.z - p0.z;
      const l = Math.hypot(dx, dz); dx /= l; dz /= l;
      m.x = p0.x - dz * off; m.z = p0.z + dx * off; m.y = p0.f;
      m.air = false; m.climb = null; m.unstickTo = null;
      let ti = 4, stuck = 0;
      for (let i = 0; i < 60 * 25 && ti < pts.length; i++) {
        const t = pts[ti];
        let vx = t.x - m.x, vz = t.z - m.z;
        const d = Math.hypot(vx, vz);
        if (d < 0.5) { ti += 2; continue; }
        vx /= d; vz /= d;
        const mv = g.move(m, vx * 3.6 / 60, vz * 3.6 / 60);
        g.gravity(m, 1 / 60);
        if (m.climb) { m.y = m.climb.y; m.x = m.climb.x; m.z = m.climb.z; m.climb = null; }
        stuck = mv < 0.001 ? stuck + 1 : 0;
        if (stuck > 180) break;
      }
      assert.ok(ti >= pts.length, `seed ${seed} rampa ${ri} off ${off}: desceu até o fim (ti=${ti}/${pts.length}, y=${m.y.toFixed(1)})`);
      checked++;
    }
  });
}
console.log(`ramps OK: ${checked} descidas de monstro grande fora do centro`);
