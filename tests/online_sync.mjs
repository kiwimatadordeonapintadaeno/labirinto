// Online #14 (Claude): host + cliente ligados por uma sala de mentira (JSON, 60 ms de atraso).
// Confere: bots do host aparecem no cliente, monstro do cliente anda no host,
// ovo pego no host some no cliente, fim de partida chega no cliente.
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

const seed = 4242, type = 'aranha';
const humans = { 0: { id: 'H', nick: 'Host', look: {} }, [MONSTER_SLOT]: { id: 'C', nick: 'Cli', look: {} } };
const mk = (role, slot) => new Game({ renderer, ui, sfx: anyProxy(), controls: { read: () => emptyInput(), reset() {}, enabled: true }, role, monsterType: type, seed, onEnd: () => {}, coarse: false, net: { slot, humans } });
const host = mk('ant', 0), cli = mk('monster', MONSTER_SLOT);
cli.trails.update = () => {};
new NetSync(host, { room: H, slot: 0, humans });
new NetSync(cli, { room: C, slot: MONSTER_SLOT, humans });

// mesmo mundo dos dois lados (ovos, monstro e formigas no mesmo lugar)
assert.deepStrictEqual(cli.eggs.map((e) => [e.x, e.z]), host.eggs.map((e) => [e.x, e.z]), 'ovos iguais');
assert.deepStrictEqual(cli.ants.map((a) => [a.x, a.z]), host.ants.map((a) => [a.x, a.z]), 'formigas no mesmo lugar');
assert.ok(host.monster.netIn && !host.monster.ctrl, 'monstro do host é o jogador remoto, sem bot');
assert.ok(host.ants[1].ctrl && !cli.ants[1].ctrl, 'bot só roda no host');
assert.strictEqual(cli.ants[0].name, 'Host');

const STEP = 1 / 60;
function run(secs, cliInp = () => emptyInput()) {
  for (let t = 0; t < secs; t += STEP) {
    clock += STEP;
    host.sim(STEP, emptyInput()); host.net.frame(STEP);
    cli.sim(STEP, cliInp()); cli.net.frame(STEP);
    pump();
  }
}
run(6);
// bots andaram no host e o cliente vê eles perto (desenha 100 ms atrás)
let moved = 0, worst = 0;
for (let i = 1; i < 5; i++) {
  const a = host.ants[i], b = cli.ants[i];
  if (a.state !== 'ok') continue;
  worst = Math.max(worst, Math.hypot(a.x - b.x, a.z - b.z));
}
moved = host.ants.slice(1).filter((a, i) => Math.hypot(a.x - cli.ants[i + 1].x, 0) >= 0).length;
assert.ok(worst < 1.2, `cliente vê bots perto do host (pior ${worst.toFixed(2)} m)`);
assert.ok(Math.abs(cli.now - host.now) < 0.2, `relógio sincronizado (${cli.now.toFixed(2)} x ${host.now.toFixed(2)})`);

// monstro do cliente anda pra frente; host acompanha
const m0 = [cli.monster.x, cli.monster.z];
run(2, () => ({ ...emptyInput(), mz: 1 }));
const walked = Math.hypot(cli.monster.x - m0[0], cli.monster.z - m0[1]);
assert.ok(walked > 2, `monstro do cliente anda (${walked.toFixed(2)} m)`);
run(0.3);
const gap = Math.hypot(cli.monster.x - host.monster.x, cli.monster.z - host.monster.z);
assert.ok(gap < 0.3, `host segue o monstro do cliente (${gap.toFixed(2)} m)`);

// ovo pego no host: some no cliente e aparece na formiga certa
const ei = host.eggs.findIndex((e) => !e.taken);
host.takeEgg(host.eggs[ei], host.ants[2]);
run(0.4);
assert.ok(cli.eggs[ei].taken && cli.eggs[ei].group.visible === false, 'ovo sumiu no cliente');
assert.strictEqual(cli.ants[2].egg, cli.eggs[ei], 'formiga certa carrega o ovo no cliente');

// fim: todas escaparam no host -> cliente termina também
for (const a of host.ants) a.state = 'escaped';
run(0.5);
assert.ok(host.over, 'host terminou');
assert.ok(cli.over, 'cliente recebeu o fim');
assert.strictEqual(cli.results().antsWin, true);
// caso 2: host é o monstro, cliente é a formiga 3; host derruba ela -> cliente cai
queue.length = 0;
const H2 = fakeRoom('H', true), C2 = fakeRoom('C', false);
H2.peer = C2; C2.peer = H2;
const humans2 = { [MONSTER_SLOT]: { id: 'H', nick: 'Host', look: {} }, 3: { id: 'C', nick: 'Cli', look: {} } };
const mk2 = (role, slot) => new Game({ renderer, ui, sfx: anyProxy(), controls: { read: () => emptyInput(), reset() {}, enabled: true }, role, monsterType: 'sapo', seed: 77, onEnd: () => {}, coarse: false, net: { slot, humans: humans2 } });
const host2 = mk2('monster', MONSTER_SLOT), cli2 = mk2('ant', 3);
host2.trails.update = () => {}; // rastro do monstro: cosmético, o mock não tem geometria
new NetSync(host2, { room: H2, slot: MONSTER_SLOT, humans: humans2 });
new NetSync(cli2, { room: C2, slot: 3, humans: humans2 });
assert.strictEqual(cli2.local, cli2.ants[3]);
assert.ok(host2.ants[3].netIn, 'formiga 3 é o jogador remoto no host');
for (let t = 0; t < 1; t += STEP) { clock += STEP; host2.sim(STEP, emptyInput()); host2.net.frame(STEP); cli2.sim(STEP, { ...emptyInput(), mz: 1 }); cli2.net.frame(STEP); pump(); }
host2.knockDown(host2.ants[3], host2.monster);
for (let t = 0; t < 0.6; t += STEP) { clock += STEP; host2.sim(STEP, emptyInput()); host2.net.frame(STEP); cli2.sim(STEP, { ...emptyInput(), mz: 1 }); cli2.net.frame(STEP); pump(); }
assert.ok(cli2.local.state !== 'ok' && cli2.local.state === host2.ants[3].state, `cliente segue o estado do host (${cli2.local.state} x ${host2.ants[3].state})`);
const d2 = Math.hypot(cli2.local.x - host2.ants[3].x, cli2.local.z - host2.ants[3].z);
assert.ok(d2 < 0.6, `posição fora de controle vem do host (${d2.toFixed(2)} m)`);
console.log(`online_sync ok · pior distância bot ${worst.toFixed(2)} m · monstro andou ${walked.toFixed(2)} m · atraso ${gap.toFixed(2)} m`);
process.exit(0);
