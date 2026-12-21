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

const set = (g, st) => g.ants.forEach((a, i) => { a.state = st[i]; a.ctrl = null; });
const step = (g, n = 1) => { for (let i = 0; i < n; i++) g.update(1 / 60); };
// 3 capturadas e 2 de pé: não acaba mais (antes a maioria capturada encerrava)
{ const g = mk(); set(g, ['caught', 'caught', 'caught', 'ok', 'ok']); step(g, 5);
  assert.ok(!g.over && !g.lastStand, '3 capturadas + 2 de pé continua sem timer'); }
// só uma viva e o resto eliminado: timer de 5:00, partida segue
{ const g = mk(); set(g, ['caught', 'caught', 'caught', 'caught', 'ok']); step(g, 5);
  assert.ok(!g.over, 'última viva: jogo não acaba');
  assert.ok(g.lastStand && Math.abs(g.lastStand.end - g.now - 300) < 1, 'timer de 5:00');
  g.now = g.lastStand.end + 0.01; step(g);
  assert.ok(g.over && g.results().antsWin && g.results().lastStand, 'sobreviveu: monstro perde');
  console.log('timer acabou -> monstro perde OK'); }
// monstro pega a última antes do tempo: monstro vence
{ const g = mk(); set(g, ['caught', 'caught', 'escaped', 'caught', 'ok']); step(g, 5);
  assert.ok(g.lastStand, 'timer com escapadas+capturadas');
  g.ants[4].state = 'caught'; step(g);
  assert.ok(g.over && !g.results().antsWin, 'pegou a última: monstro vence');
  console.log('pegou a última -> monstro vence OK'); }
// última escapa pela escotilha durante o timer: monstro perde
{ const g = mk(); set(g, ['caught', 'caught', 'caught', 'caught', 'ok']); step(g, 5);
  g.ants[4].state = 'escaped'; step(g);
  assert.ok(g.over && g.results().antsWin, 'escapou: monstro perde');
  console.log('última escapou -> monstro perde OK'); }
// bug do Mateus: última de pé escapa com o resto caída/enterrada (lastStand nunca armou)
// -> formigas vencem, nunca 'O PREDADOR VENCEU'
{ const g = mk(); set(g, ['down', 'buried', 'caught', 'carried', 'escaping']);
  const a = g.ants[4]; a.escapeT = 99; a.escapeFrom = { x: a.x, y: a.y, z: a.z }; a.escapeTo = { x: a.x, y: a.y, z: a.z };
  step(g, 3);
  assert.ok(g.over && g.results().antsWin && g.results().lastEscape, 'última de pé escapou: formigas vencem');
  console.log('última de pé escapou (resto caída) -> formigas vencem OK'); }
// escapou cedo com colegas de pé e depois todas caem: predador vence (sem flag)
{ const g = mk(); set(g, ['escaped', 'caught', 'caught', 'caught', 'caught']); step(g);
  assert.ok(g.over && !g.results().antsWin, '1 escapou cedo, resto capturada: predador vence');
  console.log('escapou cedo + resto capturada -> predador OK'); }
console.log('laststand OK');
