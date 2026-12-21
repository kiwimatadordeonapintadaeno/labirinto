// v1.6.0: captura direta + jumpscare com o som do Mateus, loop de
// proximidade. Rodar: node --loader ./tests/loader.mjs tests/v160.mjs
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

const { Game } = await import('../src/game.js');
const { emptyInput } = await import('../src/controls.js');
const { proximityGain, PROXIMITY_MONSTER_GAIN } = await import('../src/audio.js');
const { AUDIO_ASSETS } = await import('../src/audio-assets.js');

const renderer = { domElement: el(), setSize(){}, setPixelRatio(){}, render(){}, setRenderTarget(){}, getSize:(v)=>v, getDrawingBufferSize:(v)=>{v.x=1280;v.y=720;return v}, getPixelRatio:()=>1, capabilities:{} };
const ui = { setupHud(){}, updateHud(){}, toast(){}, place(){}, caption(){}, dangerDir(){}, scare(){}, flash(){}, flashWhite(){}, hitFrom(){}, hitMark(){}, showJoy(){}, moveJoy(){}, hideJoy(){}, setSprint(){} };
const controls = { read:()=>emptyInput(), reset(){}, enabled:true, stopSprint(){} };
// sfx espião: registra chamadas, qualquer método vira função
function spySfx() {
  const calls = [];
  const sfx = new Proxy({ calls }, { get:(t,p)=> p in t ? t[p] : (...a)=>{ calls.push([p,...a]); } });
  return sfx;
}
const mk = (role='ant') => {
  const sfx = spySfx();
  const g = new Game({ renderer, ui, sfx, controls, role, monsterType: 'aranha', seed: 42, onEnd: () => {}, coarse: false });
  g.monster.sleepUntil = 0;
  for (const a of g.ants) a.ctrl = null;
  if (g.monster.ctrl) g.monster.ctrl = null;
  return { g, sfx };
};


const { g } = mk('ant'); const m=g.monster, me=g.local;
g.grabAnt(me,m,true);
// devagar não solta: decay come
for(let i=0;i<60;i++) g.step(me,{...emptyInput(),anyPresses:i%20===0?1:0},1/60);
assert.equal(m.carrying,me,'apertar devagar não solta');
// rápido solta ferida
for(let i=0;i<600 && m.carrying;i++) g.step(me,{...emptyInput(),anyPresses:1},1/8);
assert.equal(m.carrying,null); assert.equal(me.state,'hurt');
// bot carregada se debate sozinha
const bot=g.ants.find(a=>a!==me); bot.ctrl={}; g.grabAnt(bot,m,false); bot.struggleRate=5;
for(let i=0;i<1200 && m.carrying;i++) g.step(bot,emptyInput(),1/60);
assert.equal(m.carrying,null,'bot se soltou'); assert.equal(bot.state,'hurt');
console.log('v2322 debate OK need='+g.struggleNeed());
