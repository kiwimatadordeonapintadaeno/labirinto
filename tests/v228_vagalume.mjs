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

const STEP = 1 / 60;
// v2.2.8 (#4): vagalume aceso nao some fingindo nem nas folhas.
// Fingindo: bot sente no raio cheio (14 m). Escondida: brilho vaza <7 m.
// Sem vagalume, fingir/folha continuam protegendo como antes.
const setup = (dist) => {
  const g = mk('ant', 'aranha');
  const L = g.local, m = g.monster;
  g.ants.forEach((a) => { if (a !== L) { a.x += 300; a.z += 300; } });
  m.x = L.x + dist; m.z = L.z; m.y = L.y; m.stunUntil = 1e9;
  L.safeUntil = 0; L.revealUntil = 0; L.running = false; L.collecting = null; L.heavyEgg = false;
  return { g, L, m };
};
const targetAfter = (g, m) => { for (let i = 0; i < 30; i++) g.sim(STEP, emptyInput()); return m.ctrl.target; };

// 1) fingindo com vagalume a 10 m: fools nao engana e bot mira nela
{
  const { g, L, m } = setup(10);
  L.item = 'vagalume'; L.feigning = { t: 0, state: L.state, taps: 0 };
  assert.equal(g.feign.fools(m, L, false), false, 'fingindo com vagalume: nao engana');
  assert.equal(targetAfter(g, m), L, 'bot percebe portadora fingindo a 10 m');
}
// 2) fingindo sem vagalume a 10 m: continua enganando
{
  const { g, L, m } = setup(10);
  L.item = null; L.feigning = { t: 0, state: L.state, taps: 0 };
  assert.equal(g.feign.fools(m, L, false), true, 'fingindo sem vagalume: engana');
  assert.notEqual(targetAfter(g, m), L, 'bot nao mira em quem finge sem luz');
}
// 3) escondida nas folhas com vagalume a 5 m: brilho vaza, bot mira
{
  const { g, L, m } = setup(5);
  L.item = 'vagalume'; L.hidden = { x: L.x, z: L.z };
  assert.equal(targetAfter(g, m), L, 'escondida com vagalume a 5 m: sentida');
}
// 4) escondida com vagalume a 10 m: folha abafa, nao sentida
{
  const { g, L, m } = setup(10);
  L.item = 'vagalume'; L.hidden = { x: L.x, z: L.z };
  assert.notEqual(targetAfter(g, m), L, 'escondida com vagalume a 10 m: nao sentida');
}
// 5) escondida sem vagalume a 5 m: folha continua escondendo
{
  const { g, L, m } = setup(5);
  L.item = null; L.hidden = { x: L.x, z: L.z };
  assert.notEqual(targetAfter(g, m), L, 'escondida sem vagalume a 5 m: nao sentida');
}
console.log('v228_vagalume OK');
