// Simulação headless (stubs de DOM/three): partida de formiga com jogador parado
// por 150 s (bots NÃO podem completar o objetivo sozinhos) e de monstro por 60 s.
// Rodar: node --loader ./tests/loader.mjs tests/sim.mjs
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
const anyProxy = () => new Proxy(function(){}, { get:(t,p)=> p===Symbol.toPrimitive?()=>0: anyProxy(), apply:()=>anyProxy(), set:()=>true });
const renderer = { domElement: el(), setSize(){}, setPixelRatio(){}, render(){}, setRenderTarget(){}, getSize:(v)=>v, getDrawingBufferSize:(v)=>{v.x=1280;v.y=720;return v}, getPixelRatio:()=>1, capabilities:{} };
const ui = { setupHud(){}, updateHud(){}, toast(){}, place(){}, caption(){}, dangerDir(){}, scare(){}, flash(){}, flashWhite(){}, hitFrom(){}, hitMark(){}, showJoy(){}, moveJoy(){}, hideJoy(){}, setSprint(){} };
const sfx = anyProxy();
const controls = { read:()=>emptyInput(), reset(){}, enabled:true };

for (const [role,type,secs] of [['ant','aranha',150],['monster','sapo',60]]) {
  const g = new Game({ renderer, ui, sfx, controls, role, monsterType:type, seed:42, onEnd:(r)=>console.log('  onEnd', JSON.stringify(r)), coarse:false });
  console.log(role, 'ants', g.ants.length, 'eggs', g.eggs.length, 'monsterDist', Math.hypot(g.monster.x-g.local.x, g.monster.z-g.local.z).toFixed(1));
  const t0 = Date.now();
  for (let i=0;i<secs*60 && !g.over;i++) g.update(1/60);
  console.log(role, 'sim', g.now.toFixed(0)+'s', 'eggsTaken', g.eggsTaken, 'states', g.ants.map(a=>a.state).join(','), 'over', g.over, 'wall', ((Date.now()-t0)/1000).toFixed(1)+'s');
  if (role==='ant' && g.eggsTaken>=7) { console.log('FAIL: bots completaram objetivo sozinhos'); process.exit(1); }
}
console.log('sim OK');
