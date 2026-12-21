// v1.3.0: colisão em quinas (deslize tangencial) + entrada de fresta fora do centro.
// Rodar: node --loader ./tests/loader.mjs tests/collision.mjs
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
const mk = (seed) => new Game({ renderer, ui, sfx: anyProxy(), controls: { read: () => emptyInput(), reset() {}, enabled: true }, role: 'ant', monsterType: 'aranha', seed, onEnd: () => {}, coarse: false });

// 1) empurrar na diagonal contra paredes/quinas: deslize tangencial não pode
// zerar o movimento na maioria dos casos (antes: travava e tinha que girar)
let trials = 0, stuckTrials = 0, frames = 0, stuckFrames = 0;
for (const seed of [42, 7]) {
  const g = mk(seed);
  const nodes = g.map.nodes.filter((n) => n.mon && !n.narrow);
  for (const e of [g.ants[0], g.monster]) {
    const speed = e.kind === 'monster' ? 3.8 : 4.6;
    for (let k = 0; k < nodes.length; k += 37) {
      const n = nodes[k];
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2 + 0.39; // diagonais
        e.x = n.x; e.y = n.y; e.z = n.z; e.air = false; e.climb = null; e.unstickTo = null;
        let moved = 0, sf = 0;
        for (let i = 0; i < 90; i++) {
          const mv = g.move(e, Math.cos(ang) * speed / 60, Math.sin(ang) * speed / 60);
          g.gravity(e, 1 / 60);
          if (e.climb) { e.x = e.climb.x; e.y = e.climb.y; e.z = e.climb.z; e.climb = null; }
          moved += mv; frames++; if (mv < speed / 60 * 0.1) { sf++; stuckFrames++; }
        }
        trials++;
        if (moved < 0.35) stuckTrials++; // 1,5 s empurrando e quase não saiu do lugar
      }
    }
  }
}
console.log(`colisão: ${trials} empurrões diagonais, travados ${stuckTrials} (${(100 * stuckTrials / trials).toFixed(1)}%), frames parados ${(100 * stuckFrames / frames).toFixed(1)}%`);
assert.ok(stuckTrials / trials < 0.22, 'empurrões travados demais em quina');
assert.ok(stuckFrames / frames < 0.3, 'frames parados demais empurrando parede');

// 2) fresta: formiga entra fora do centro e atravessa; monstro não passa
let cracks = 0, crossed = 0;
for (const seed of [42, 7, 3]) {
  const g = mk(seed);
  const a = g.ants[0], m = g.monster;
  for (const sc of g.map.shortcuts.filter((s) => s.crack)) {
    cracks++;
    const pts = sc.pts, end = pts[pts.length - 1], mid = pts[Math.floor(pts.length / 2)];
    for (const off of [0.45, -0.45]) {
      let dx = pts[2].x - pts[0].x, dz = pts[2].z - pts[0].z;
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      a.x = pts[0].x - dz * off; a.z = pts[0].z + dx * off; a.y = pts[0].f; a.air = false; a.climb = null; a.unstickTo = null;
      let ti = 2;
      for (let i = 0; i < 60 * 20 && ti < pts.length; i++) {
        const t = pts[ti];
        let vx = t.x - a.x, vz = t.z - a.z;
        const d = Math.hypot(vx, vz);
        if (d < 0.45) { ti += 2; continue; }
        g.move(a, vx / d * 4.2 / 60, vz / d * 4.2 / 60);
        g.gravity(a, 1 / 60);
        if (a.climb) { a.x = a.climb.x; a.y = a.climb.y; a.z = a.climb.z; a.climb = null; }
      }
      if (ti >= pts.length || Math.hypot(a.x - end.x, a.z - end.z) < 1.2) crossed++;
      else console.log(`  fresta seed ${seed} off ${off}: formiga não atravessou (ti=${ti}/${pts.length})`);
    }
    // monstro empurrando para o meio da fresta não chega lá
    m.x = pts[0].x; m.z = pts[0].z; m.y = pts[0].f; m.air = false; m.climb = null; m.unstickTo = null;
    for (let i = 0; i < 60 * 6; i++) {
      let vx = mid.x - m.x, vz = mid.z - m.z;
      const d = Math.hypot(vx, vz) || 1;
      g.move(m, vx / d * 3.8 / 60, vz / d * 3.8 / 60);
      g.gravity(m, 1 / 60);
      if (m.climb) { m.x = m.climb.x; m.y = m.climb.y; m.z = m.climb.z; m.climb = null; }
    }
    // entrar = chegar no meio NO MESMO andar: fresta vertical tem o meio
    // entre andares e o monstro embaixo dela (seed 3, 2,5 m abaixo) não entrou
    assert.ok(Math.hypot(m.x - mid.x, m.z - mid.z) > 1.0 || Math.abs(m.y - mid.f) > 1.5, `seed ${seed}: monstro entrou na fresta`);
  }
}
console.log(`frestas: ${cracks} encontradas, formiga atravessou ${crossed}/${cracks * 2} entradas fora do centro`);
if (cracks) assert.ok(crossed >= cracks * 2 * 0.8, 'formiga trava entrando na fresta');
console.log('collision OK');
