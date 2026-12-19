// #8 fingir de morta: só perto do monstro, imóvel, 3 toques pra levantar, bot de longe acredita.
// Rodar: node --loader ./tests/loader.mjs tests/v197_feign.mjs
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

const { FEIGN } = await import("../src/feign.js");
const { AntBot, MonsterBot } = await import("../src/ai.js");
const STEP = 1 / 60;
const press = (n = 1) => ({ ...emptyInput(), presses: n, interact: false });

// 1) longe do monstro não dá pra fingir (E sem alvo não faz nada)
{
  const g = mk('ant', 'aranha');
  const L = g.local; g.monster.x = L.x + 40; g.monster.z = L.z; g.monster.ctrl = null;
  assert.equal(g.feign.canStart(L), false, 'monstro longe: sem fingir');
  g.sim(STEP, press()); assert.ok(!L.feigning);
}
// 2) perto: aperta E, finge; não anda; 3 toques levanta e fica lenta
{
  const g = mk('ant', 'aranha');
  const L = g.local, m = g.monster; m.ctrl = null; m.x = L.x + 8; m.z = L.z; m.y = L.y; m.stunUntil = 1e9;
  g.ants.forEach((a) => { if (a !== L) a.x += 300; });
  assert.ok(g.feign.canStart(L), 'monstro a 8 m: pode fingir');
  g.sim(STEP, press());
  assert.ok(L.feigning, 'fingindo');
  const x0 = L.x, z0 = L.z;
  for (let i = 0; i < 60; i++) g.sim(STEP, { ...emptyInput(), mz: -1, mx: 0.3, sprint: true });
  assert.ok(Math.hypot(L.x - x0, L.z - z0) < 0.05, 'fingindo não anda');
  g.sim(STEP, press()); g.sim(STEP, press());
  assert.ok(L.feigning, '2 toques ainda fingindo');
  g.sim(STEP, press());
  assert.ok(!L.feigning, '3º toque levanta');
  assert.ok(L.slowUntil > g.now, 'levanta lenta');
  assert.equal(g.feign.canStart(L), false, 'recarga antes de fingir de novo');
}
// 3) bot monstro: de longe acredita, se já era o alvo não acredita
{
  const g = mk('ant', 'louva');
  const L = g.local, m = g.monster;
  L.feigning = { t: 0, state: L.state, taps: 0 };
  m.x = L.x + 5; m.z = L.z; m.y = L.y;
  assert.equal(g.feign.fools(m, L, false), true, 'a 5 m, sem ter visto: acredita');
  assert.equal(g.feign.fools(m, L, true), false, 'era o alvo: não acredita');
  m.x = L.x + 2;
  assert.equal(g.feign.fools(m, L, false), false, 'a 2 m: não acredita');
  const g2 = mk('ant', 'grilo'); const L2 = g2.local, m2 = g2.monster;
  L2.feigning = { t: 0, state: L2.state, taps: 0 }; m2.x = L2.x + 4; m2.z = L2.z; m2.y = L2.y;
  assert.equal(g2.feign.fools(m2, L2, false), false, 'grilo sente pelas antenas');
}
// 4) tomou dano fingindo: o teatro acaba
{
  const g = mk('ant', 'aranha');
  const L = g.local, m = g.monster; m.ctrl = null; m.x = L.x + 6; m.z = L.z; m.y = L.y;
  g.sim(STEP, press()); assert.ok(L.feigning);
  g.damage(L, m);
  g.sim(STEP, emptyInput());
  assert.ok(!L.feigning, 'dano encerra o fingimento');
}
// 5) partida inteira não quebra
{
  const g = mk('ant', 'aranha');
  for (let i = 0; i < 60 * 60 && !g.over; i++) g.update(STEP);
  console.log('  partida 60 s OK, estados', g.ants.map((a) => a.state).join(','));
}
console.log('v197_feign OK');
