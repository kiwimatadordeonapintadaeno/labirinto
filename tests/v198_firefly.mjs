// #9 vagalume (v1.9.8): um por partida, luz orçada desde o nascimento,
// usar solta sem consumir, bot formiga não coleta, bot monstro percebe a
// portadora a <14 m sem linha de vista.
// Rodar: node --loader ./tests/loader.mjs tests/v198_firefly.mjs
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
const mk = (role='ant', type='aranha') => new Game({ renderer, ui, sfx: anyProxy(), controls, role, monsterType: type, seed: 42, onEnd: () => {}, coarse: false });

const { ITEMS, ITEM_COUNT } = await import("../src/config.js");
const { FIREFLY } = await import("../src/firefly.js");
const { settings } = await import("../src/settings.js");
const STEP = 1 / 60;
const vagalumes = (g) => g.items.filter((i) => i.type === 'vagalume' && !i.gone);

// 1) um vagalume garantido por partida, weight 0, total de itens mantido
{
  assert.equal(ITEMS.vagalume.weight, 0, 'vagalume fora do sorteio (weight 0)');
  const g = mk();
  assert.equal(vagalumes(g).length, 1, 'exatamente um vagalume no mapa');
  assert.equal(g.items.filter((i) => i.type === 'pa').length, 2, '2 pás garantidas continuam');
  assert.equal(g.items.length, ITEM_COUNT + 2, 'total de itens mantido');
}
// 2) luz criada visível no nascimento, na posição do item, alvo do LightSlots com +1
{
  const g = mk();
  const it = vagalumes(g)[0];
  const light = g.firefly.light;
  assert.ok(light, 'luz do vagalume existe desde o nascimento');
  assert.equal(light.visible, true, 'luz nasce visível (nunca liga no meio da partida)');
  assert.equal(light.args ? light.args[2] : light.distance, FIREFLY.RANGE, 'alcance da luz ~6 m');
  assert.ok(g.scene.children.includes(light), 'luz está na cena');
  assert.equal(g.firefly.x, it.x); assert.equal(g.firefly.z, it.z);
  assert.ok(Math.abs(g.firefly.y - (it.y + 0.35)) < 1e-9, 'luz na posição do item');
  const cap = settings.quality === 'low' ? 2 : settings.quality === 'high' ? 6 : 3;
  assert.equal(g.lightSlots.target, 1 + cap + 3 + 1, 'alvo do LightSlots com +1 pro vagalume');
}
// 3) pegar: a luz segue a portadora; usar solta no chão sem consumir (mesma luz)
{
  const g = mk();
  const L = g.local, light = g.firefly.light;
  g.pickItem(L, vagalumes(g)[0]);
  assert.equal(L.item, 'vagalume');
  assert.equal(g.firefly.x, L.x); assert.equal(g.firefly.z, L.z);
  L.x += 3; L.z -= 2;
  g.firefly.update();
  assert.equal(g.firefly.x, L.x, 'luz segue quem carrega');
  assert.equal(g.firefly.z, L.z);
  g.useItem(L);
  assert.equal(L.item, null, 'usar tira da mão');
  const dropped = vagalumes(g);
  assert.equal(dropped.length, 1, 'usar solta no chão, sem consumir');
  assert.equal(dropped[0].x, L.x); assert.equal(dropped[0].z, L.z);
  assert.equal(g.firefly.light, light, 'é a mesma luz (nenhuma nasce/morre no meio)');
  assert.equal(light.visible, true, 'luz continua visível depois de soltar');
  assert.equal(g.firefly.x, L.x, 'luz fica onde soltou');
  // pegar de novo e trocar por outro item: vagalume volta pro chão, luz acompanha
  g.pickItem(L, dropped[0]);
  const other = g.items.find((i) => !i.gone && i.type !== 'vagalume');
  g.pickItem(L, other);
  assert.equal(L.item, other.type);
  assert.equal(vagalumes(g).length, 1, 'troca devolve o vagalume pro chão');
  assert.equal(g.firefly.light, light);
}
// 4) bot formiga não coleta o vagalume (mas coleta item comum no mesmo lugar)
{
  const g = mk();
  const bot = g.ants[1];
  g.monster.x = bot.x + 60; g.monster.z = bot.z;
  const it = vagalumes(g)[0];
  it.x = bot.x + 2; it.y = bot.y; it.z = bot.z;
  g.items = [it];
  bot.item = null;
  const inp = bot.ctrl.update(bot, g, STEP);
  assert.notEqual(inp.target?.kind, 'pick', 'bot não mira pegar o vagalume');
  assert.notEqual(bot.ctrl.mode, 'item', 'bot não vai atrás do vagalume');
  it.type = 'mel'; // controle: mesmo cenário, item comum ela pega
  const inp2 = bot.ctrl.update(bot, g, STEP);
  assert.ok(inp2.target?.kind === 'pick' || bot.ctrl.mode === 'item', 'controle: bot coleta item comum');
}
// 5) bot monstro percebe a portadora a <14 m sem linha de vista; sem vagalume, não
{
  const g = mk('ant', 'aranha');
  const L = g.local, m = g.monster;
  g.ants.forEach((a) => { if (a !== L) a.x += 300; });
  L.running = false; L.hidden = null; L.revealUntil = -1e9; L.safeUntil = 0;
  m.x = L.x + 12; m.z = L.z; m.y = L.y;
  L.item = 'vagalume';
  m.ctrl.target = null;
  m.ctrl.update(m, g, STEP);
  assert.equal(m.ctrl.target, L, 'a 12 m carregando o vagalume: percebida sem linha de vista');
  L.item = null; // controle: sem a luz, a 12 m ela some pra ele
  m.ctrl.target = null;
  m.ctrl.update(m, g, STEP);
  assert.notEqual(m.ctrl.target, L, 'controle: sem vagalume, não percebe a 12 m');
  L.item = 'vagalume'; // longe demais: a luz não denuncia
  m.x = L.x + 16;
  m.ctrl.target = null;
  m.ctrl.update(m, g, STEP);
  assert.notEqual(m.ctrl.target, L, 'a 16 m o vagalume não denuncia');
}
// 6) partida inteira não quebra e a luz sobrevive visível
{
  const g = mk();
  const light = g.firefly.light;
  for (let i = 0; i < 60 * 60 && !g.over; i++) g.update(STEP);
  assert.equal(g.firefly.light, light, 'mesma luz a partida inteira');
  assert.equal(light.visible, true);
  console.log('  partida 60 s OK, estados', g.ants.map((a) => a.state).join(','));
}
console.log('v198_firefly OK');
