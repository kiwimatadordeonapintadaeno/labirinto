// Formiga-leão: funil prende, martelar sai rápido, segurar sai devagar, areia deixa tonta.
// Rodar: node --loader ./tests/loader.mjs tests/v190_antlion.mjs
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

const { ANTLION } = await import("../src/antlion.js");
const STEP = 1 / 60;

function trapTime(mode) {
  const g = mk('ant', 'leao');
  const L = g.local, m = g.monster;
  m.x += 400; m.ctrl = null;
  g.ants.forEach((a) => (a.ctrl = a === L ? null : a.ctrl));
  // cava o funil em cima da formiga
  const fake = { x: L.x, z: L.z, y: L.y, yaw: 0 };
  g.antlion.dig(fake);
  const p = g.antlion.pits[0];
  p.x = L.x; p.z = L.z; p.y = L.y;
  let t = 0, next = 0, caught = false;
  while (t < 15) {
    const inp = { ...emptyInput(), presses: 0, interact: mode === 'hold' };
    if (mode === 'mash' && t >= next) { inp.presses = 1; next += 0.2; }
    g.sim(STEP, inp); t += STEP;
    if (L.pit) caught = true;
    if (caught && !L.pit) break;
  }
  assert.ok(caught, 'caiu no funil');
  assert.equal(g.antlion.pits.length, 0, 'funil desmorona quando ela sai');
  return t;
}
const tm = trapTime('mash'), th = trapTime('hold');
console.log('  sair do funil: martelando', tm.toFixed(1) + 's', '· segurando', th.toFixed(1) + 's');
assert.ok(tm < 3, 'martelar sai em menos de 3 s');
assert.ok(th > tm * 3, 'segurar é bem pior que martelar');

// areia: leque à frente deixa tonta e lenta
{
  const g = mk('monster', 'leao');
  const m = g.local, a = g.ants[0];
  g.ants.forEach((x) => (x.ctrl = null));
  // coloca a formiga 3 m à frente
  const { fwdX, fwdZ } = await import('../src/util.js');
  a.y = m.y; a.x = m.x + fwdX(m.yaw) * 3; a.z = m.z + fwdZ(m.yaw) * 3;
  const sees = g.map.sees(m, a);
  g.antlion.spray(m);
  if (sees) assert.ok(a.dazeUntil > g.now && a.slowUntil > g.now, 'areia acertou');
  console.log('  areia: linha de visão', sees, 'tonta', a.dazeUntil > g.now);
}

// partidas inteiras com a formiga-leão (bot e jogador) não quebram
for (const role of ['ant', 'monster']) {
  const g = mk(role, 'leao');
  for (let i = 0; i < 60 * 120 && !g.over; i++) g.update(STEP);
  console.log(' ', role, 'leao 120s: funis', g.antlion.pits.length, 'estados', g.ants.map((a) => a.state).join(','), 'ovos', g.eggsTaken);
}
console.log('v190_antlion OK');
