// v1.8 martelar: segurar = 1,0×, martelar acelera até 1,6× (5 toques/s), macro (>12/s) não acelera.
// Rodar: node --loader ./tests/loader.mjs tests/v180.mjs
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
const controls = { read:()=>emptyInput(), reset(){}, enabled:true };
const mk = (role='ant', type='escorpiao') => new Game({ renderer, ui, sfx: anyProxy(), controls, role, monsterType: type, seed: 42, onEnd: () => {}, coarse: false });


const STEP = 1 / 60;
// tempo (s) pra coletar um ovo com um padrão de toques por segundo (0 = segurando)
function collectTime(tapsPerSec, hold) {
  const g = mk();
  g.monster.x += 400; g.monster.ctrl = null; // monstro longe e parado
  const L = g.local, egg = g.eggs[0];
  L.x = egg.x; L.z = egg.z + 0.6; L.y = egg.floor; L.ctrl = {}; // v2.0.8: jogador coleta ovo com 1 toque; quem canaliza/martela e o bot
  g.ants.forEach((a) => { if (a !== L) a.ctrl = null; });
  let t = 0, nextTap = 0;
  while (!egg.taken && t < 150) { // bot canaliza com BOT_PROGRESS: tempos ~9x os do jogador
    const inp = { ...emptyInput(), target: egg, interact: !!hold, presses: 0 };
    if (tapsPerSec && t >= nextTap) { inp.presses = 1; nextTap += 1 / tapsPerSec; }
    g.sim(STEP, inp); t += STEP;
  }
  assert.ok(egg.taken, `ovo coletado (${tapsPerSec}/s hold=${hold})`);
  return t;
}
const hold = collectTime(0, true);
const tap5 = collectTime(5, false);
const tap8 = collectTime(8, false);
const tap3 = collectTime(3, false);
const macro = collectTime(15, false);
console.log(`segurando ${hold.toFixed(2)}s · 3/s ${tap3.toFixed(2)}s · 5/s ${tap5.toFixed(2)}s · 8/s ${tap8.toFixed(2)}s · macro 15/s ${macro.toFixed(2)}s`);
assert.ok(Math.abs(hold - 5.5 / 0.11) < 3, 'segurando ~5,5 s / BOT_PROGRESS');
assert.ok(tap5 < hold / 1.45, 'martelando 5/s chega perto de 1,6×');
assert.ok(Math.abs(tap8 - tap5) < 3.5, 'teto: 8/s não ganha de 5/s');
assert.ok(tap3 < hold && tap3 > tap5, '3/s fica no meio');
assert.ok(macro > hold - 4, 'macro 15/s não acelera');
// momento de herói: desenterrar com < 5 s marca clutch; com folga não marca
{
  const g = mk(); const [a, b] = g.ants;
  const bury = (secs) => { const sp = g.spots.find((x) => !x.ant); a.state = 'buried'; a.spot = sp; sp.ant = a; a.buryT = secs; };
  bury(20); g.unbury(a, b); assert.ok(!b.clutch, 'com folga não é herói');
  bury(3); g.unbury(a, b); assert.equal(b.clutch, 1, 'no último segundo vira herói');
  assert.equal(g.results().ants[1].clutch, 1, 'aparece no resultado');
  console.log('herói OK');
}
console.log('v180 OK');
