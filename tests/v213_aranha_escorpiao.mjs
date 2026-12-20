// v2.2 #13: aranha (teia passiva + armadilha que pendura) e escorpião (ferrão por cima, área).
// Rodar: node --loader ./tests/loader.mjs tests/v213_aranha_escorpiao.mjs
import assert from 'node:assert';
const ctx = new Proxy({}, { get:(t,p)=> p==='measureText'?()=>({width:10}): p==='canvas'?{}: (typeof p==='string'?(()=>ctx):undefined), set:()=>true });
function el(){ return new Proxy({ style:{setProperty(){}}, dataset:{}, classList:{add(){},remove(){},toggle(){},contains:()=>false}, children:[], width:300, height:150,
  appendChild(c){this.children.push(c);return c}, append(...c){this.children.push(...c)}, addEventListener(){}, getContext:()=>ctx,
  querySelector:()=>el(), querySelectorAll:()=>[], setAttribute(){}, focus(){}, click(){}, remove(){} },
  { get(t,p){ if(p in t) return t[p]; if(typeof p==='symbol') return undefined; return ''; }, set(t,p,v){t[p]=v;return true} }); }
globalThis.document = { createElement:()=>el(), getElementById:()=>el(), querySelector:()=>el(), querySelectorAll:()=>[], body:el(), documentElement:el(), addEventListener(){}, hidden:false };
globalThis.window = globalThis;
globalThis.matchMedia = ()=>({matches:false, addEventListener(){}});
globalThis.localStorage = { _m:{}, getItem(k){return this._m[k]??null}, setItem(k,v){this._m[k]=v} };
globalThis.innerWidth=1280; globalThis.innerHeight=720; globalThis.devicePixelRatio=1;
globalThis.requestAnimationFrame=()=>0; globalThis.addEventListener=()=>{};
globalThis.location={search:'',href:'http://localhost/'};

const { Game } = await import("../src/game.js");
const { emptyInput } = await import("../src/controls.js");
const anyProxy = () => new Proxy(function(){}, { get:(t,p)=> p===Symbol.toPrimitive?()=>0: anyProxy(), apply:()=>anyProxy(), set:()=>true });
const renderer = { domElement: el(), setSize(){}, setPixelRatio(){}, render(){}, setRenderTarget(){}, getSize:(v)=>v, getDrawingBufferSize:(v)=>{v.x=1280;v.y=720;return v}, getPixelRatio:()=>1, capabilities:{} };
const ui = { setupHud(){}, updateHud(){}, toast(){}, place(){}, caption(){}, dangerDir(){}, scare(){}, flash(){}, flashWhite(){}, hitFrom(){}, hitMark(){}, showJoy(){}, moveJoy(){}, hideJoy(){}, setSprint(){} };
const controls = { read:()=>emptyInput(), reset(){}, stopSprint(){}, enabled:true };
const mk = (role='ant', type='escorpiao') => new Game({ renderer, ui, sfx: anyProxy(), controls, role, monsterType: type, seed: 42, onEnd: () => {}, coarse: false });
const { WEBTRAP } = await import("../src/webtrap.js");
const STEP = 1 / 60;
const idle = () => emptyInput();
const tap = (n) => ({ ...emptyInput(), presses: n });
const freeze = (g) => { g.monster.ctrl = null; g.ants.forEach((a) => { if (a !== g.local) a.ctrl = null; }); };

// ARANHA 1) teia de chão é passiva: 8 s andando solta uma; parada não solta
{
  const g = mk('monster', 'aranha'); freeze(g);
  const m = g.monster;
  const n0 = g.webs.length;
  m.speedNow = 0;
  for (let i = 0; i < 9 * 60; i++) if (g.webtrap.walkTick(m, STEP)) g.dropWeb(m);
  assert.equal(g.webs.length, n0, 'parada: nada de teia');
  m.speedNow = 3;
  let drops = 0;
  for (let i = 0; i < 17 * 60; i++) if (g.webtrap.walkTick(m, STEP)) { g.dropWeb(m); drops++; }
  assert.equal(drops, 2, '17 s andando = 2 teias (a cada 8 s)');
}
// ARANHA 2) botão arma armadilha; formiga encosta, fica pendurada, revelada 12 s, só sai martelando
{
  const g = mk('ant', 'aranha'); freeze(g);
  const L = g.local, m = g.monster;
  m.x = L.x + 30; m.z = L.z + 30; m.abilityReady = 0;
  const t = g.webtrap.place({ ...m, x: L.x, z: L.z, y: L.y, yaw: L.yaw });
  t.x = L.x; t.z = L.z; t.y = L.y;
  g.webtrap.update();
  assert.ok(L.wrapped, 'encostou: enrolada');
  assert.ok(L.wrapRevealUntil - g.now > 11.9, 'visível 12 s');
  assert.equal(g.webtrap.traps.length, 0, 'armadilha consumida');
  const x0 = L.x, z0 = L.z;
  for (let i = 0; i < 60; i++) g.sim(STEP, { ...idle(), mz: -1 });
  assert.ok(Math.hypot(L.x - x0, L.z - z0) < 1e-6, 'enrolada não anda');
  assert.ok(L.wrapped, 'sem martelar continua presa');
  for (let i = 0; i < WEBTRAP.PRESSES - 1; i++) g.sim(STEP, tap(1));
  assert.ok(L.wrapped, 'falta 1 toque');
  g.sim(STEP, tap(1));
  assert.ok(!L.wrapped, `${WEBTRAP.PRESSES} toques: livre`);
}
// ARANHA 3) bot se solta sozinho martelando
{
  const g = mk('ant', 'aranha'); freeze(g);
  const b = g.ants.find((a) => a !== g.local);
  const { AntBot } = await import("../src/ai.js");
  const t = g.webtrap.place({ ...g.monster, x: b.x, z: b.z, y: b.y, yaw: 0 }); t.x = b.x; t.z = b.z; t.y = b.y;
  g.monster.x = b.x + 40;
  g.webtrap.update();
  assert.ok(b.wrapped);
  b.ctrl = { think: () => idle() };
  for (let i = 0; i < 6 * 60 && b.wrapped; i++) g.webtrap.step(b, idle(), STEP);
  assert.ok(!b.wrapped, 'bot martela e sai em < 6 s');
}
// ESCORPIÃO 1) ferrão: aviso, depois derruba TODAS na área à frente, inclusive com escudo
{
  const g = mk('monster', 'escorpiao'); freeze(g);
  const m = g.local;
  m.abilityReady = 0;
  const p = g.stingPoint(m);
  const [a1, a2, a3] = g.ants;
  for (const [a, dx] of [[a1, 0.5], [a2, -0.6]]) { a.x = p.x + dx; a.z = p.z; a.y = p.y; a.state = 'ok'; a.hp = 4; a.hidden = null; }
  a2.shieldUntil = g.now + 10;
  a3.x = p.x + 6; a3.z = p.z; a3.y = p.y; a3.state = 'ok'; a3.hp = 4;
  g.ability(m);
  assert.ok(m.sting, 'ferrão armando');
  assert.equal(a1.state, 'ok', 'ainda não caiu durante o aviso');
  for (let i = 0; i < 40; i++) g.updateSting(m), g.now += STEP;
  assert.ok(['down','carried'].includes(a1.state), 'a1 na área: caiu');
  assert.ok(['down','carried'].includes(a2.state), 'a2 com escudo: furou e caiu');
  assert.equal(a3.state, 'ok', 'a3 longe: nada');
  for (let i = 0; i < 40; i++) g.updateSting(m), g.now += STEP;
  assert.equal(m.sting, null, 'ferrão terminou');
}
// ESCORPIÃO 2) cauda vem por cima: arma pra trás (+) e crava na frente (-)
{
  const g = mk('monster', 'escorpiao'); freeze(g);
  const m = g.local; m.abilityReady = 0; g.ability(m);
  g.now += 0.3; assert.ok(g.stingTail(m) > 0, 'arma pra trás');
  g.now += 0.25; assert.ok(g.stingTail(m) < -1, 'crava na frente');
}
console.log('v213_aranha_escorpiao OK');
