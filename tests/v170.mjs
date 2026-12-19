// v1.7.0: câmera carregada vendo o rosto do monstro (7 espécies), muito
// mais caminhos entre andares (rampas + verticais só-de-formiga) e regra
// "sem espaços sem saída" (só câmara de ovo pode ser beco).
// Rodar: node --loader ./tests/loader.mjs tests/v170.mjs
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

const { AntMap, LEVELS } = await import('../src/map.js');
const { carriedCameraPose, CARRIED_FACE } = await import('../src/game.js');
const { fwdX, fwdZ } = await import('../src/util.js');

// ---- câmera carregada: rosto enquadrado nas 7 espécies, sem clipping ----
for (const type of Object.keys(CARRIED_FACE)) {
  for (const yaw of [0, 1.3, -2.7]) {
    const m = { type, x: 32, y: 7, z: 32, yaw };
    const pose = carriedCameraPose(m, 1.7, false);
    const d = Math.hypot(pose.face.x - pose.cam.x, pose.face.y - pose.cam.y, pose.face.z - pose.cam.z);
    assert.ok(d > 0.55 && d < 1.15, `${type}: distância câmera→rosto ${d.toFixed(2)} (enquadra sem atravessar a cabeça)`);
    // câmera à frente do monstro, olhando para trás e para cima (rosto)
    const fx = fwdX(yaw), fz = fwdZ(yaw);
    assert.ok((pose.cam.x - m.x) * fx + (pose.cam.z - m.z) * fz > 0.9, `${type}: câmera nas garras, à frente`);
    assert.ok(pose.cam.y < pose.face.y, `${type}: câmera abaixo do rosto, olhando para cima`);
    const vx = pose.face.x - pose.cam.x, vz = pose.face.z - pose.cam.z;
    const vl = Math.hypot(vx, vz);
    assert.ok((vx / vl) * fx + (vz / vl) * fz < -0.85, `${type}: olhar de volta para o rosto`);
    // jumpscare (advance) converge para a pose de transporte: sem corte
    const far = carriedCameraPose(m, 1.7, false, 0.55);
    const step = Math.hypot(far.cam.x - pose.cam.x, far.cam.y - pose.cam.y, far.cam.z - pose.cam.z);
    assert.ok(step > 0.4 && step < 0.75, `${type}: avanço do jumpscare contínuo (${step.toFixed(2)} m)`);
    // reduzir efeitos corta o balanço
    const still = carriedCameraPose(m, 1.7, true);
    assert.equal(still.roll, 0, `${type}: reduzir efeitos sem balanço`);
  }
}
console.log('câmera carregada: 7 espécies enquadrando o rosto OK');

// ---- mapa: conexões verticais, distância até trocar de andar, sem beco ----
const pathLen = (p) => { let s = 0; for (let i = 1; i < p.length; i++) s += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y, p[i].z - p[i - 1].z); return s; };
for (const seed of [42, 7, 99, 123, 31337]) {
  const t0 = performance.now();
  const m = new AntMap(seed);
  const genMs = performance.now() - t0;
  const ramps = [0, 0];
  for (const r of m.ramps) ramps[Math.min(r.a.level, r.b.level)]++;
  const verts = [0, 1].map((L) => m.shortcuts.filter((s) => s.vertical && s.level === L).length);
  for (let L = 0; L < 2; L++) {
    assert.ok(ramps[L] >= 1, `seed ${seed}: rampas ${L}↔${L + 1} >= 1 (veio ${ramps[L]})`);
    assert.ok(verts[L] >= 2, `seed ${seed}: verticais só-formiga ${L}↔${L + 1} >= 2 (veio ${verts[L]})`);
    assert.ok(ramps[L] + verts[L] >= 4, `seed ${seed}: conexões ${L}↔${L + 1} >= 4 (veio ${ramps[L] + verts[L]})`);
  }
  // distância média até uma boca de troca de andar (antes: ~22–31 m)
  const ants = m.nodes.filter((n) => n.ant && !n.chain);
  const ds = [];
  for (let i = 0; i < ants.length; i += Math.max(1, Math.floor(ants.length / 60))) {
    const n = ants[i], L = m.levelOf(n.y);
    if (Math.abs(n.y - LEVELS[L]) > 1) continue;
    const mouths = [];
    for (const r of m.ramps) for (const e of [r.a, r.b]) if (e.level === L) mouths.push({ x: e.x, y: e.f, z: e.z });
    for (const s of m.shortcuts) if (s.vertical) for (const e of s.ends) if (m.levelOf(e.y) === L) mouths.push(e);
    let best = 1e9;
    for (const e of mouths) { const p = m.findPath(n, e, true); if (p) best = Math.min(best, pathLen([n, ...p])); }
    if (best < 1e8) ds.push(best);
  }
  const avg = ds.reduce((a, b) => a + b, 0) / ds.length;
  assert.ok(avg < 16, `seed ${seed}: distância média até trocar de andar ${avg.toFixed(1)} m < 16`);
  // sem beco: áreas e ramos alcançáveis, formiga e monstro grande
  const rep = m.deadEndReport();
  assert.equal(rep.rooms.length, 0, `seed ${seed}: áreas sem saída fora de ovo: ${rep.rooms.map((o) => o.kind + o.level)}`);
  assert.equal(rep.ant.length, 0, `seed ${seed}: becos de formiga: ${rep.ant.map((c) => c.length)}`);
  assert.equal(rep.monster.length, 0, `seed ${seed}: becos de monstro grande: ${rep.monster.map((c) => c.length)}`);
  // câmaras de ovo existem (2/andar) e são acessíveis
  assert.equal(m.eggRooms.length, 6, `seed ${seed}: 6 câmaras de ovo`);
  for (const o of m.eggRooms) {
    const p = m.findPath({ x: m.spawnRoom.x, y: m.spawnRoom.f, z: m.spawnRoom.z }, { x: o.x, y: o.f, z: o.z }, true);
    assert.ok(p && p.length, `seed ${seed}: câmara de ovo acessível (andar ${o.level})`);
  }
  console.log(`seed ${seed}: rampas ${ramps.join('/')} verticais ${verts.join('/')} dist.média ${avg.toFixed(1)}m becos 0 geração ${genMs.toFixed(0)}ms`);
}

// ---- travessias: formiga usa a vertical nos dois sentidos; monstro não ----
{
  const m = new AntMap(42);
  const verts = m.shortcuts.filter((s) => s.vertical);
  assert.ok(verts.length >= 2, 'verticais para testar travessia');
  for (const sc of verts) {
    assert.ok(m.validateShortcut(sc), `vertical valida (why=${sc._why})`);
    for (const [a, b] of [[sc.a, sc.b], [sc.b, sc.a]]) {
      const p = m.findPath(a, b, true);
      assert.ok(p && p.length, 'formiga atravessa a vertical');
      const nearMid = Math.min(...p.map((n) => Math.hypot(n.x - sc.x, n.y - sc.y, n.z - sc.z)));
      assert.ok(nearMid < 1.6, `caminho da formiga usa a vertical (dist. ao meio ${nearMid.toFixed(2)})`);
    }
    // monstro grande: rota entre as bocas nunca passa pela vertical
    m.setMonsterSize(3);
    const mp = m.findPath(sc.a, sc.b, false);
    if (mp) assert.ok(!mp.some((n) => n.vertical || n.narrow), 'monstro grande barrado na vertical');
    const mid = sc.pts[sc.pts.length >> 1];
    const f = m.floorNear(mid.x, mid.z, mid.f + 0.35, 0.7, 1.0) ?? mid.f;
    assert.ok(!m.walkable(mid.x, f, mid.z, 0.5, true, 1, 3), 'corpo do monstro grande não cabe no meio da vertical');
  }
  // monstro grande sobe/desce pelas rampas (rota de navegação entre pontas)
  m.setMonsterSize(3);
  for (const r of m.ramps) {
    const p = m.findPath({ x: r.a.x, y: r.a.f, z: r.a.z }, { x: r.b.x, y: r.b.f, z: r.b.z }, false);
    assert.ok(p && p.length, `monstro grande tem rota pela rampa ${r.a.level}↔${r.b.level}`);
  }
  console.log(`travessias: ${verts.length} verticais só-formiga + ${m.ramps.length} rampas do monstro grande OK`);
}

console.log('v170 OK');
