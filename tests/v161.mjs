// Regressão v1.6.1: bot monstro não pode ficar indo e voltando na frente da
// formiga (bug relatado no sapo e no escorpião). Cenários que reproduziam:
// - formiga parada visível a 7-8 m: o bot chegava a ~0,5 m e ficava parado
//   virado para o lado (caminho esgotado, clear() falso perto de parede),
//   sem atacar nem encarar, por 25 s+ (sapo seed1/2/3/4/6, escorpião 2/6/7).
// - rota com desvio para trás: a distância passava de 9 m, a percepção
//   cortava o alvo, a memória expirava em 5 s e ele voltava a patrulhar
//   (escorpião seed3: 7 reversões, nunca capturou).
// Rodar: node --loader ./tests/loader.mjs tests/v161.mjs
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
const anyProxy = () => new Proxy(function () {}, { get: (t, p) => p === Symbol.toPrimitive ? () => 0 : anyProxy(), apply: () => anyProxy(), set: () => true });
const renderer = { domElement: el(), setSize() {}, setPixelRatio() {}, render() {}, setRenderTarget() {}, getSize: (v) => v, getDrawingBufferSize: (v) => { v.x = 1280; v.y = 720; return v; }, getPixelRatio: () => 1, capabilities: {} };
const ui = { setupHud() {}, updateHud() {}, toast() {}, place() {}, caption() {}, dangerDir() {}, scare() {}, flash() {}, flashWhite() {}, hitFrom() {}, hitMark() {}, showJoy() {}, moveJoy() {}, hideJoy() {}, setSprint() {} };
const controls = { stopSprint() {}, read: () => emptyInput(), reset() {}, enabled: true };
const hyp = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// monstro num nó alcançável, formiga do jogador parada a `dist` com linha de
// vista (ou dentro de fresta, se mode='fresta'); mede reversões de direção
// em relação à formiga e se ele alcança/ataca.
function scenario(seed, type, dist, pick, mode = 'los', secs = 25) {
  const g = new Game({ renderer, ui, sfx: anyProxy(), controls, role: 'ant', monsterType: type, seed, onEnd: () => {}, coarse: false });
  const m = g.monster, a = g.local;
  for (const o of g.ants) if (o !== a) { o.state = 'captured'; o.x = 0; o.y = 0; o.z = 0; }
  const nodes = g.map.nodes.filter((n) => n.mon && !n.narrow);
  const cands = [];
  if (mode === 'fresta') {
    for (const sc of g.map.shortcuts.filter((s) => s.crack)) {
      const q = sc.pts[Math.floor(sc.pts.length / 2)];
      const p = { x: q.x, y: q.f, z: q.z };
      if (!g.map.antOnlyAt(p.x, p.y, p.z)) continue;
      let best = null, bd = 1e9;
      for (const n of nodes) {
        const d = Math.hypot(n.x - p.x, n.z - p.z);
        if (Math.abs(d - dist) < bd && Math.abs(n.y - p.y) < 1 && g.map.sees({ ...n, eye: m.eye }, { ...p, eye: 0.4 })) { bd = Math.abs(d - dist); best = n; }
      }
      if (best) cands.push({ n: best, p });
    }
  } else {
    for (let i = 0; i < nodes.length; i += 7) {
      const n = nodes[i];
      for (let k = 0; k < 8; k++) {
        const ang = (k * Math.PI) / 4, x = n.x + Math.cos(ang) * dist, z = n.z + Math.sin(ang) * dist;
        const f = g.map.floorNear(x, z, n.y);
        if (f === null || Math.abs(f - n.y) > 0.8) continue;
        const p = { x, y: f, z };
        if (!g.map.sees({ ...n, eye: m.eye }, { ...p, eye: 0.4 })) continue;
        cands.push({ n, p });
        break;
      }
    }
  }
  assert.ok(cands.length, `${type} seed ${seed}: sem candidato de cenário`);
  const c = cands[pick % cands.length];
  m.x = c.n.x; m.y = c.n.y; m.z = c.n.z;
  a.x = c.p.x; a.y = c.p.y; a.z = c.p.z;
  m.yaw = Math.atan2(-(a.x - m.x), -(a.z - m.z));
  a.hp = 2; a.state = 'ok';
  let prev = { x: m.x, z: m.z }, prevSign = 0, reversals = 0, minD = 1e9, caughtAt = null, travel = 0;
  for (let i = 0; i < secs * 60 && !g.over; i++) {
    g.update(1 / 60);
    minD = Math.min(minD, hyp(m, a));
    if (caughtAt === null && ['carried', 'down', 'hurt', 'buried'].includes(a.state)) caughtAt = g.now;
    if (i % 15 === 0) {
      const vx = m.x - prev.x, vz = m.z - prev.z, sp = Math.hypot(vx, vz);
      travel += sp;
      if (sp > 0.15) {
        const tx = a.x - m.x, tz = a.z - m.z, tl = Math.hypot(tx, tz) || 1;
        const dot = (vx * tx + vz * tz) / (sp * tl);
        const sign = dot > 0.35 ? 1 : dot < -0.35 ? -1 : 0;
        if (sign && prevSign && sign !== prevSign) reversals++;
        if (sign) prevSign = sign;
      }
      prev = { x: m.x, z: m.z };
    }
    if (caughtAt !== null && g.now > caughtAt + 2) break;
  }
  return { caughtAt, minD, reversals, travel, state: a.state };
}

// casos que reproduziam o bug: tem que perseguir e pegar, sem vai-e-vem
for (const [seed, type, dist, pick] of [
  [1, 'sapo', 7, 20], [2, 'sapo', 8, 0], [4, 'sapo', 8, 8], [6, 'sapo', 8, 24],
  [3, 'escorpiao', 8, 16], [2, 'escorpiao', 8, 0], [7, 'escorpiao', 8, 0],
  [42, 'sapo', 8, 0], [42, 'escorpiao', 8, 0], [99, 'aranha', 8, 0],
]) {
  const r = scenario(seed, type, dist, pick);
  console.log(`${type} seed${seed} d${dist} pick${pick}: pegou em ${r.caughtAt?.toFixed(1)}s, reversões ${r.reversals}, minD ${r.minD.toFixed(1)}`);
  assert.ok(r.caughtAt !== null && r.caughtAt < 12, `${type} seed ${seed}: não perseguiu/pegou a formiga parada na frente (state=${r.state}, minD=${r.minD.toFixed(1)})`);
  assert.ok(r.reversals <= 3, `${type} seed ${seed}: vai-e-vem (${r.reversals} reversões)`);
}

// formiga dentro da fresta (inalcançável): espera estável perto, sem oscilar
// nem sair patrulhando para longe e voltar
{
  const r = scenario(7, 'sapo', 5, 2, 'fresta');
  console.log(`fresta sapo seed7: reversões ${r.reversals}, andou ${r.travel.toFixed(0)}m, minD ${r.minD.toFixed(1)}`);
  assert.ok(r.reversals <= 4, `fresta: oscilou (${r.reversals} reversões)`);
  assert.ok(r.travel < 30, `fresta: saiu andando em vez de esperar (${r.travel.toFixed(0)}m)`);
}

console.log('v161 OK');
