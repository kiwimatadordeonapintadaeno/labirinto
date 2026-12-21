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
// tempo (s) pra curar uma colega ferida com um padrão de toques por segundo (0 = segurando).
// Era coleta de ovo, mas ovo virou um toque só (jogador v2.0.8, bot v2.3.2);
// curar (HEAL_TIME 6 s) ainda canaliza pelo mesmo botFactor/mash.
function healTime(tapsPerSec, hold) {
  const g = mk();
  g.monster.x += 400; g.monster.ctrl = null; // monstro longe e parado
  const L = g.local, b = g.ants[1];
  b.state = 'hurt'; b.heal = 0; b.x = L.x + 0.6; b.z = L.z; b.y = L.y;
  g.ants.forEach((a) => { if (a !== L) a.ctrl = null; });
  let t = 0, nextTap = 0;
  while (b.state === 'hurt' && t < 30) {
    const inp = { ...emptyInput(), target: { kind: 'heal', target: b }, interact: !!hold, presses: 0 };
    if (tapsPerSec && t >= nextTap) { inp.presses = 1; nextTap += 1 / tapsPerSec; }
    g.sim(STEP, inp); t += STEP;
  }
  assert.ok(b.state === 'ok', `colega curada (${tapsPerSec}/s hold=${hold})`);
  return t;
}
const hold = healTime(0, true);
const tap5 = healTime(5, false);
const tap8 = healTime(8, false);
const tap3 = healTime(3, false);
const macro = healTime(15, false);
console.log(`segurando ${hold.toFixed(2)}s · 3/s ${tap3.toFixed(2)}s · 5/s ${tap5.toFixed(2)}s · 8/s ${tap8.toFixed(2)}s · macro 15/s ${macro.toFixed(2)}s`);
assert.ok(Math.abs(hold - 6) < 0.3, 'segurando ~HEAL_TIME (6 s)');
assert.ok(tap5 < hold / 1.4, 'martelando 5/s chega perto de 1,6×');
assert.ok(Math.abs(tap8 - tap5) < 0.5, 'teto: 8/s não ganha de 5/s');
assert.ok(tap3 < hold && tap3 > tap5, '3/s fica no meio');
assert.ok(macro > hold - 0.5, 'macro 15/s não acelera');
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
