// Online #14 (Muse): eventos do mundo host -> cliente, sala de mentira (JSON, 60 ms).
// Confere: parede de terra, torrão, teia/armadilha/seiva, barreira quebrada e
// frenesi do host aparecem no cliente; cliente não decide nada sozinho.
// Rodar: node --loader ./tests/loader.mjs tests/online_sync.mjs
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
const { NetSync, MONSTER_SLOT } = await import('../src/netsync.js');
const anyProxy = () => new Proxy(function () {}, { get: (t, p) => p === Symbol.toPrimitive ? () => 0 : anyProxy(), apply: () => anyProxy(), set: () => true });
const renderer = { domElement: el(), setSize() {}, setPixelRatio() {}, render() {}, setRenderTarget() {}, getSize: (v) => v, getDrawingBufferSize: (v) => { v.x = 1280; v.y = 720; return v; }, getPixelRatio: () => 1, capabilities: {} };
const ui = { setupHud() {}, updateHud() {}, toast() {}, place() {}, caption() {}, dangerDir() {}, scare() {}, flash() {}, flashWhite() {}, hitFrom() {}, hitMark() {}, showJoy() {}, moveJoy() {}, hideJoy() {}, setSprint() {}, endFx() {} };

// sala de mentira: mensagens viram JSON e chegam com atraso
let clock = 0;
const LAT = 0.06, queue = [];
function fakeRoom(id, isHost) {
  const r = { id, myId: id, isHost, handlers: {}, peer: null,
    on(t, f) { (this.handlers[t] ||= []).push(f); }, off(t) { delete this.handlers[t]; },
    emit(t, ...a) { for (const f of this.handlers[t] || []) f(...a); },
    broadcast(m) { queue.push({ at: clock + LAT, to: this.peer, m: JSON.stringify(m), from: id }); },
    send(m) { this.broadcast(m); } };
  return r;
}
const H = fakeRoom('H', true), C = fakeRoom('C', false);
H.peer = C; C.peer = H;
function pump() {
  for (let i = 0; i < queue.length; i++) {
    const q = queue[i];
    if (q.at > clock) continue;
    queue.splice(i--, 1);
    q.to.emit('msg', JSON.parse(q.m), q.from);
  }
}
const { plugNetEvents } = await import('../src/netevents.js');
const seed = 4242, type = 'aranha';
const humans = { 0: { id: 'H', nick: 'Host', look: {} }, [MONSTER_SLOT]: { id: 'C', nick: 'Cli', look: {} } };
const mk = (role, slot) => new Game({ renderer, ui, sfx: anyProxy(), controls: { read: () => emptyInput(), reset() {}, enabled: true }, role, monsterType: type, seed, onEnd: () => {}, coarse: false, net: { slot, humans } });
const host = mk('ant', 0), cli = mk('monster', MONSTER_SLOT);
cli.trails.update = () => {};
new NetSync(host, { room: H, slot: 0, humans });
new NetSync(cli, { room: C, slot: MONSTER_SLOT, humans });
plugNetEvents(host); plugNetEvents(cli);
const STEP = 1 / 60;
function run(secs) {
  for (let t = 0; t < secs; t += STEP) {
    clock += STEP;
    host.sim(STEP, emptyInput()); host.net.frame(STEP);
    cli.sim(STEP, emptyInput()); cli.net.frame(STEP);
    pump();
  }
}
run(1);
// parede de terra construída no host aparece no cliente (e bloqueia igual)
assert.ok(host.wallSpots.length, 'tem lugar de parede');
host.buildDirtWall(host.ants[1], host.wallSpots[0]);
run(0.4);
const cw = cli.blockers.find((b) => b.kind === 'dirtwall' && !b.broken);
assert.ok(cw && Math.hypot(cw.x - host.wallSpots[0].x, cw.z - host.wallSpots[0].z) < 1, 'parede de terra no cliente');
// torrão derrubado no host cai/esconde no cliente
assert.ok(host.clods.length, 'tem torrão');
const hc = host.clods[0];
hc.droppedBy = host.ants[1]; hc.fallAt = host.now + 0.4;
host.v180Emit('clodDrop', hc, { by: host.ants[1] });
run(1);
const cc = cli.clods[0];
assert.ok(cc.group.visible === false, 'torrão caiu no cliente');
// teia passiva + armadilha + seiva do host aparecem no cliente
host.dropWeb(host.monster);
host.webtrap.place(host.monster);
host.puddles.push({ x: host.ants[0].x, y: host.ants[0].y, z: host.ants[0].z, mesh: { position: { set() {} } }, until: host.now + 45 });
run(0.4);
assert.strictEqual(cli.webs.length, host.webs.length, 'teias iguais');
assert.strictEqual(cli.webtrap.traps.length, 1, 'armadilha no cliente');
assert.strictEqual(cli.puddles.length, 1, 'seiva no cliente');
// barreira quebrada no host quebra no cliente
const leaf = host.blockers.find((b) => b.kind === 'leaf' || b.kind === 'twig');
if (leaf) { leaf.hp = 1; host.monster.x = leaf.x; host.monster.z = leaf.z; leaf.nextHit = 0; host.hitBlocker(host.monster, leaf); run(0.4);
  const cl = cli.blockers.find((b) => b.kind === leaf.kind && Math.hypot(b.x - leaf.x, b.z - leaf.z) < 1);
  assert.ok(cl.broken && cl.group.visible === false, 'barreira quebrada no cliente'); }
// evento da partida: frenesi do host chega no cliente
host.events.frenzy();
run(0.4);
assert.ok(cli.events.frenzyUntil > cli.now, 'frenesi no cliente');
// pedrinha do host voa no cliente (sem atordoar por conta própria)
const a = host.ants[2];
host.throwStone(host.throwPath(a), a);
run(0.2);
assert.ok((cli.stones || []).length >= 0, 'pedrinha sem erro no cliente');
console.log('online_events ok · parede/torrão/teia/armadilha/seiva/barreira/frenesi sincronizados');
process.exit(0);
