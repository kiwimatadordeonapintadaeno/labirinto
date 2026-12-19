// Desabamento vivo: pedras caem do teto durante o desabamento, sombra avisa,
// acertam formigas (lenta+tonta) e atordoam o monstro. Rodar: node --loader ./tests/loader.mjs tests/v181_cavein.mjs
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

const { CAVEIN } = await import("../src/cavein.js");
const STEP = 1 / 60;

// 1) nada cai antes do desabamento
{
  const g = mk();
  for (let i = 0; i < 60 * 20; i++) g.update(STEP);
  assert.equal(g.cavein.rocks.length, 0, 'sem pedras fora do desabamento');
}

// 2) durante o desabamento caem pedras, e cada vez mais rápido
{
  const g = mk();
  g.startCollapse(60, 'teste');
  let early = 0, late = 0, seen = new Set();
  for (let i = 0; i < 60 * 66 && !g.over; i++) {
    g.update(STEP);
    for (const r of g.cavein.rocks) if (!seen.has(r)) { seen.add(r); if (g.now < 8 + 25) early++; else late++; }
  }
  console.log('  pedras: início', early, 'fim', late, 'acertos', JSON.stringify(g.cavein.hits));
  assert.ok(early + late >= 25, 'caem várias pedras');
  assert.ok(late > early, 'mais pedras no fim que no começo');
}

// 3) pedra em cima da formiga: lenta e tonta; em cima do monstro: atordoado
{
  const g = mk('ant', 'escorpiao');
  const L = g.local, m = g.monster;
  g.ants.forEach((a) => (a.ctrl = null)); m.ctrl = null;
  const r = { x: L.x, y: L.y, z: L.z, born: g.now - 5, hit: false, spin: 1, fx: g.cavein.mesh() };
  g.cavein.rocks.push(r);
  g.cavein.update(STEP, 0.5);
  assert.ok(L.slowUntil > g.now && L.dazeUntil > g.now, 'formiga ficou lenta e tonta');
  m.x = L.x + 0.3; m.z = L.z; m.y = L.y;
  const r2 = { x: m.x, y: m.y, z: m.z, born: g.now - 5, hit: false, spin: 1, fx: g.cavein.mesh() };
  g.cavein.rocks.push(r2);
  g.cavein.update(STEP, 0.5);
  assert.ok(m.stunUntil > g.now + 1, 'monstro atordoado pela pedra');
  assert.equal(g.cavein.hits.monster, 1);
}

// 4) a sombra aparece antes da pedra cair
{
  const g = mk();
  g.startCollapse(60, 'teste');
  let ok = false;
  for (let i = 0; i < 60 * 20 && !ok; i++) {
    g.update(STEP);
    const r = g.cavein.rocks.find((r) => !r.hit);
    if (r && g.now - r.born < CAVEIN.WARN * 0.9) ok = r.fx.shadow.visible !== false && r.fx.rock.visible === false;
  }
  assert.ok(ok, 'sombra antes, pedra só depois');
}
console.log('v181_cavein OK');
