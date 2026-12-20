// v2.2.1: som de captura so pra caida, casulo animado, mais casulos
// Rodar: node --loader ./tests/loader.mjs tests/v221_casulo.mjs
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
const { BURIAL_SPOTS, BURY_ANIM } = await import("../src/config.js");
const STEP = 1 / 60;

// mais lugares pro monstro prender
for (const seed of [42, 7, 1234]) {
  const g = new Game({ renderer, ui, sfx: anyProxy(), controls, role: 'ant', monsterType: 'aranha', seed, onEnd: () => {}, coarse: false });
  assert.ok(BURIAL_SPOTS >= 18 && g.spots.length >= 14, `seed ${seed}: ${g.spots.length} casulos`);
  console.log(`seed ${seed}: ${g.spots.length} casulos`);
}

// som de captura: só pra formiga local, só quando ela cai
{
  const calls = [];
  const sfx = new Proxy({}, { get: (t, p) => (...a) => { if (p === 'capture') calls.push(a); } });
  const g = new Game({ renderer, ui, sfx, controls, role: 'ant', monsterType: 'aranha', seed: 42, onEnd: () => {}, coarse: false });
  const me = g.local, other = g.ants.find((x) => x !== me), m = g.monster; m.ctrl = null;
  g.knockDown(other, m); // outra formiga agarrada direto: nada pra mim
  assert.equal(calls.length, 0, 'captura de outra não toca pra mim');
  m.carrying = null; other.state = 'ok';
  g.knockDown(me, m); // eu caio direto nas garras: toca
  assert.equal(calls.length, 1, 'toca quando eu caio');
  g.dropCarried(m); // larga (fico caída)
  assert.equal(me.state, 'down');
  g.grabAnt(me, m, false); // pega de novo a caída: silêncio
  assert.equal(calls.length, 1, 'pegar de novo caída não toca');
  m.carrying = null; me.state = 'ok';
  const busy = g.ants.find((x) => x !== me && x !== other); m.carrying = busy; busy.state = 'carried';
  g.knockDown(me, m); // monstro ocupado: fico caída no chão -> toca
  assert.equal(me.state, 'down'); assert.equal(calls.length, 2, 'toca ao cair no chão');
  console.log('som de captura OK');
}

// botar no casulo leva BURY_ANIM e a formiga desliza até a parede
{
  const g = mk('ant', 'aranha');
  const a = g.ants[1], m = g.monster; m.ctrl = null;
  const s0 = g.spots[0];
  m.x = s0.stand.x; m.y = s0.stand.y; m.z = s0.stand.z;
  g.grabAnt(a, m, true);
  m.actReady = 0;
  g.monsterAct(m);
  assert.ok(m.burying && a.state === 'carried', 'começou a botar, ainda carregada');
  const s = m.burying.s;
  const t0 = g.now; let seenMid = false;
  g.updateBurying(m); const d0 = Math.hypot(a.x - (s.x + s.nx * 0.35), a.z - (s.z + s.nz * 0.35));
  while (g.now - t0 < BURY_ANIM - 0.1) { g.now += STEP; g.updateBurying(m); if (g.now - t0 > 0.7 && !seenMid) { seenMid = true; const tx = s.x + s.nx * 0.35, tz = s.z + s.nz * 0.35; const d = Math.hypot(a.x - tx, a.z - tz); assert.ok(d > 0.02 && d < d0, 'formiga a caminho da parede ' + d.toFixed(2) + ' de ' + d0.toFixed(2)); } }
  assert.equal(a.state, 'carried', 'não teleporta antes da animação');
  for (let i = 0; i < 20; i++) { g.now += STEP; g.updateBurying(m); }
  assert.equal(a.state, 'buried'); assert.equal(s.ant, a); assert.ok(!m.carrying && !m.burying);
  console.log('casulo animado OK');
}

// soltaram no meio: desfaz
{
  const g = mk('ant', 'aranha');
  const a = g.ants[1], m = g.monster; m.ctrl = null;
  const s0 = g.spots[0];
  m.x = s0.stand.x; m.y = s0.stand.y; m.z = s0.stand.z;
  g.grabAnt(a, m, true); m.actReady = 0; g.monsterAct(m); const s = m.burying.s;
  g.now += 0.5; g.updateBurying(m);
  g.dropFree(a);
  g.now += STEP; g.updateBurying(m);
  assert.ok(!m.burying && !s.ant && s.pit.visible && !s.mound.visible, 'casulo desfeito');
  console.log('soltura no meio OK');
}
console.log('v221 OK');
