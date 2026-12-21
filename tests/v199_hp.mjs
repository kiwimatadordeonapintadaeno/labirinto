// 4 golpes pra cair (pedido do dono). Ferrão do escorpião ainda derruba saudável.
// Rodar: node --loader ./tests/loader.mjs tests/v199_hp.mjs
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

const { ANT } = await import("../src/config.js");
assert.equal(ANT.hp, 4);
{
  const g = mk('ant', 'aranha');
  const a = g.ants[1], m = g.monster; m.ctrl = null;
  m.x = a.x + 1; m.z = a.z; m.y = a.y;
  // v2.0.5: dano por golpe = ANT.hp/hits (aranha derruba em 3)
  for (let i = 1; i <= 2; i++) { a.safeUntil = 0; a.shieldUntil = 0; g.damage(a, m); assert.equal(a.state, 'hurt', `golpe ${i}: ferida`); assert.ok(Math.abs(a.hp - (4 - i * 4 / 3)) < 1e-9, `hp após golpe ${i}`); }
  a.safeUntil = 0; a.shieldUntil = 0; g.damage(a, m);
  assert.equal(a.state, 'carried', '3º golpe da aranha: agarrada');
  m.carrying = null; a.state = 'down'; g.standUp(a, null);
  assert.equal(a.hp, 2, 'levantada com metade');
  g.heal(a, null); assert.equal(a.hp, 4, 'cura enche');
}
{
  const g = mk('ant', 'escorpiao');
  const a = g.ants[1], m = g.monster; m.ctrl = null;
  m.x = a.x; m.z = a.z + 1.5; m.y = a.y; m.yaw = Math.atan2(m.x - a.x, m.z - a.z);
  a.shieldUntil = 0; a.safeUntil = 0; m.abilityReady = 0;
  g.ability(m);
  g.now += 0.5; g.updateSting(m); // v2.2: ferrão tem preparo antes de cravar
  assert.ok(a.state === 'carried' || a.state === 'down', 'ferrão derruba saudável, estado ' + a.state + ' hp ' + a.hp);
}

// v1.10: cada monstro corre diferente
{
  const { MONSTERS, monRun } = await import("../src/config.js");
  const sprint = (k) => MONSTERS[k].speed * monRun(MONSTERS[k]).mult;
  const keys = Object.keys(MONSTERS);
  for (const k of keys) { assert.ok(MONSTERS[k].trait, k + ' tem traço'); assert.ok(sprint(k) < ANT.sprint, k + ' correndo não passa a formiga correndo'); }
  const st = keys.map((k) => monRun(MONSTERS[k]).stamina);
  // v2.3.0 (ordem do Mateus): andando, nenhum monstro passa a formiga (3,4);
  // correndo pode, mas folego de corrida no maximo 2,5 s
  for (const k of keys) assert.ok(MONSTERS[k].speed <= 3.4, k + ' andando nao passa a formiga');
  assert.ok(Math.max(...st) <= 2.5, 'folego de corrida <= 2,5 s');
  assert.ok(MONSTERS.vespa.speed > MONSTERS.escorpiao.speed + 0.5, 'vespa bem mais rápida que escorpião');
  const g = mk('monster', 'lacraia');
  assert.equal(g.monster.stamina, 2.5, 'lacraia nasce com fôlego dela (teto 2,5)');
  console.log('  corrida:', keys.map((k) => `${k} ${sprint(k).toFixed(2)}/${monRun(MONSTERS[k]).stamina}s`).join(' · '));
}
// v2.0.6: escudo gasta a emboscada do louva (camoStrike nao fica guardado)
{
  const g = mk('ant', 'louva');
  const a = g.ants[1], m = g.monster; m.ctrl = null;
  m.x = a.x + 1; m.z = a.z; m.y = a.y;
  a.safeUntil = 0; a.shieldUntil = g.now + 4; m.camoStrike = true;
  g.damage(a, m);
  assert.equal(m.camoStrike, false, 'escudo consome camoStrike');
  assert.equal(a.hp, ANT.hp, 'escudo segurou sem dano');
  a.safeUntil = 0; a.shieldUntil = 0;
  g.damage(a, m);
  assert.ok(Math.abs(a.hp - (ANT.hp - ANT.hp / 6)) < 1e-9, 'golpe seguinte e comum (1 de 6), nao derruba direto');
}
console.log('v199_hp OK');
