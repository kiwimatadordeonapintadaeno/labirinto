// v2.1.1: pedrinha arremessada atordoa 3 s; escorpião 20% abaixo da formiga andando.
// Rodar: node --loader ./tests/loader.mjs tests/v211_stone.mjs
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

const { ANT, MONSTERS } = await import("../src/config.js");
const STEP = 1 / 60;

// escorpião: 20% abaixo da formiga andando e ainda hit-kill
assert.ok(Math.abs(MONSTERS.escorpiao.speed - ANT.walk * 0.8) < 1e-9, 'escorpião = 80% da formiga andando');
assert.equal(MONSTERS.escorpiao.hits, 1, 'escorpião segue hit-kill');

// pedrinha mirada no monstro: voa, acerta, atordoa 3 s
for (const type of ['aranha', 'sapo']) {
  const g = mk('ant', type);
  const L = g.local, m = g.monster; m.ctrl = null; g.ants.forEach((a) => { if (a !== L) a.ctrl = null; });
  // monstro 4 m na frente, na mesma altura
  L.pitch = 0;

  const p0 = g.throwPath({ ...L, pitch: 0 });
  // coloca o monstro no caminho a 2,5 m
  m.x = L.x + (p0.to.x - L.x) * Math.min(1, 2.5 / Math.max(p0.dist, 0.01)); m.z = L.z + (p0.to.z - L.z) * Math.min(1, 2.5 / Math.max(p0.dist, 0.01)); m.y = L.y;
  const p = g.throwPath(L);
  assert.equal(p.hit, m, `${type}: trajetória acerta o monstro no caminho`);
  L.item = 'pedra';
  g.useItem(L);
  assert.equal(L.item, null);
  assert.ok(g.stones.length === 1, 'pedra voando');
  const t0 = g.now;
  for (let i = 0; i < 60 && g.stones.length; i++) g.sim(STEP, emptyInput());
  assert.equal(g.stones.length, 0, 'pedra pousou');
  const left = m.stunUntil - g.now;
  assert.ok(left > 2.5 && left <= 3.01, `${type}: atordoado ~3 s (${left.toFixed(2)})`);
}
// pedrinha pra longe do monstro: não atordoa
{
  const g = mk('ant', 'aranha');
  const L = g.local, m = g.monster; m.ctrl = null; m.x = L.x + 60; m.z = L.z + 60;
  L.item = 'pedra'; g.useItem(L);
  for (let i = 0; i < 60 && g.stones.length; i++) g.sim(STEP, emptyInput());
  assert.ok(!(m.stunUntil > g.now), 'errou: sem atordoar');
}
console.log('v211_stone OK');
