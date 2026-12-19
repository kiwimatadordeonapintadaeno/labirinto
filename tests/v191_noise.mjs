// #2 correr faz barulho: anel só pro monstro jogador, só de quem corre, até 12 m.
// Rodar: node --loader ./tests/loader.mjs tests/v191_noise.mjs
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

const { NOISE } = await import("../src/noise.js");
const STEP = 1 / 60;
const run = (g, secs, f) => { for (let i = 0; i < secs * 60; i++) { f && f(); g.noiseRings.update(STEP); g.now += STEP; } };

// monstro jogador: formiga correndo perto solta anéis, andando não
{
  const g = mk('monster', 'aranha');
  const m = g.local, a = g.ants[0];
  g.ants.forEach((x, i) => { if (i) x.x += 500; });
  Object.assign(a, { x: m.x + 5, z: m.z, y: m.y, running: true, speedNow: 4 });
  run(g, 3);
  const n = g.noiseRings.count;
  assert.ok(n >= 4 && n <= 6, `correndo 3 s: ~5 anéis (${n})`);
  a.running = false; a.speedNow = 1.5;
  run(g, 3);
  assert.equal(g.noiseRings.count, n, 'andando não faz anel');
  a.running = true; a.speedNow = 4; a.x = m.x + NOISE.RANGE + 2;
  run(g, 3);
  assert.equal(g.noiseRings.count, n, 'longe demais não faz anel');
  a.x = m.x + 4; a.hidden = true;
  run(g, 3);
  assert.equal(g.noiseRings.count, n, 'escondida não faz anel');
  a.hidden = false;
  run(g, 3);
  assert.ok(g.noiseRings.count > n, 'voltou a correr perto: anel');
  assert.ok(g.noiseRings.rings.length <= NOISE.MAX, 'teto de anéis');
  console.log('  anéis', g.noiseRings.count, 'vivos', g.noiseRings.rings.length);
}

// formiga jogadora: nunca vê anel
{
  const g = mk('ant', 'aranha');
  const a = g.ants[1];
  Object.assign(a, { x: g.monster.x + 3, z: g.monster.z, y: g.monster.y, running: true, speedNow: 4 });
  run(g, 3);
  assert.equal(g.noiseRings.count, 0, 'formiga jogadora não vê anel');
}

// partida inteira de monstro não quebra e solta anéis
{
  const g = mk('monster', 'sapo');
  // monstro chega a ~6 m de uma formiga a cada 5 s: ela foge correndo
  for (let i = 0; i < 60 * 60 && !g.over; i++) {
    if (i % 300 === 0) { const a = g.ants.find((x) => x.inGame && x.alive); if (a) { g.local.x = a.x + 6; g.local.z = a.z; g.local.y = a.y; } }
    g.update(STEP);
  }
  console.log('  partida de monstro 60 s: anéis', g.noiseRings.count);
  assert.ok(g.noiseRings.count > 0, 'bots fugindo correndo fazem anel');
}
console.log('v191_noise OK');
