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
const { AntMap } = await import("../src/map.js");
// cls=3 (sapo/louva) alcanca spawn<->monstro e todas as salas no mapa final
for (const seed of [1,2,3,4,5,6]) {
  const map = new AntMap(seed, undefined);
  const ok = n => n && (n.sz ?? 0) >= 3 && !n.narrow;
  const near = (x,y,z) => { let b=null,bd=1e9; for (const n of map.nodes) { if(!ok(n)) continue; const d=(n.x-x)**2+(n.z-z)**2+((n.y-y)*2)**2; if(d<bd){bd=d;b=n;} } return b; };
  const a = near(map.spawnRoom.x, map.spawnRoom.f, map.spawnRoom.z);
  const b = near(map.monsterRoom.x, map.monsterRoom.f, map.monsterRoom.z);
  assert.ok(a && b, 'seed '+seed+' sem no cls3');
  const seen = new Set([a.i]), st=[a.i];
  while (st.length) { const n=map.nodes[st.pop()]; for (const j of n.nb) { const m=map.nodes[j]; if(seen.has(j)||!ok(m)) continue; seen.add(j); st.push(j); } }
  assert.ok(seen.has(b.i), 'seed '+seed+' monstro grande desconectado do spawn');
  console.log('seed',seed,'cls3 ok comp',seen.size);
}
console.log('v246_cls3 ok');
