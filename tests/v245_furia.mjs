// Última formiga: sobrou uma só e o resto eliminado -> timer de 5:00; se o monstro não pegar, perde.
// Rodar: node --loader ./tests/loader.mjs tests/laststand.mjs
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
const g = mk('ant','aranha');
assert.equal(g.fury,false);
g.eggsTaken = g.eggs.length - 4; // faltam 4: ainda nao
const a = g.ants[0]; a.egg = g.eggs[0]; g.deliverEgg(a);
assert.equal(g.fury,true,'faltam 3 -> furia');
assert.equal(g.cdScale(),1/1.5);
// localiza todas a cada 18s
g.updateFury();
assert.ok(g.ants.every(x=>!x.inGame || x.furyPingUntil>g.now),'ping em todas');
assert.ok(Math.abs(g.furyRevealAt-(g.now+18))<0.01,'proximo ping 18s');
// dano 2x: aranha 3 golpes -> hp cai 2*(4/3)
const v=g.ants[1]; v.hp=4; v.safeUntil=0; v.slideT=0; v.shieldUntil=0;
g.damage(v,g.monster);
assert.ok(Math.abs(v.hp-(4-8/3))<1e-6,'dano 2x: '+v.hp);
console.log('v245_furia ok');
