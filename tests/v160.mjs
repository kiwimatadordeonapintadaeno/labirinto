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

// --- assets embutidos: base64 válido, tamanho e cabeçalho MP3 ---
for (const [name, a] of Object.entries(AUDIO_ASSETS)) {
  const buf = Buffer.from(a.data.replace(/\s+/g, ''), 'base64');
  assert.equal(buf.length, a.bytes, `${name}: bytes decodificados = ${a.bytes}`);
  assert.ok(buf.length < 400_000, `${name}: leve pro celular (${buf.length} B)`);
  const mp3 = buf.subarray(0, 3).toString('latin1') === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
  assert.ok(mp3, `${name}: cabeçalho MP3`);
  console.log(`asset ${name}: ${buf.length} B, ${a.duration}s OK`);
}
assert.ok(AUDIO_ASSETS.capture.bytes <= 160_000 && AUDIO_ASSETS.proximity.bytes <= 400_000, 'alvos de tamanho');

// --- curva de volume do loop: monotônica, limites certos ---
{
  assert.equal(proximityGain(26), 0);
  assert.equal(proximityGain(60), 0);
  assert.ok(Math.abs(proximityGain(4) - 0.62) < 1e-9, 'máximo 0,62 a <=4 m');
  assert.equal(proximityGain(0), proximityGain(4));
  let prev = -1;
  for (let d = 30; d >= 0; d -= 0.5) {
    const v = proximityGain(d);
    assert.ok(v >= prev && v >= 0 && v <= 0.62, `monotônica em ${d} m (${v})`);
    prev = v;
  }
  console.log(`loop: 26m=0 17m=${proximityGain(17).toFixed(3)} 12m=${proximityGain(12).toFixed(3)} 8m=${proximityGain(8).toFixed(3)} 4m=${proximityGain(4).toFixed(2)}; monstro constante ${PROXIMITY_MONSTER_GAIN}`);
}

// --- golpe que derrubaria, mãos livres: agarra direto + jumpscare ---
{
  const { g, sfx } = mk('ant');
  const m = g.monster, me = g.local;
  g.place(m, me.x + 1, me.y, me.z);
  me.state = 'hurt'; me.hp = 1; me.safeUntil = 0; me.shieldUntil = 0; me.slideT = 0;
  g.damage(me, m);
  assert.equal(me.state, 'carried', 'direto para carregada, sem passar por caída');
  assert.equal(m.carrying, me);
  assert.equal(g.lastCapture.ant, me);
  assert.equal(g.lastCapture.direct, true);
  assert.equal(g.captureScare, true, 'jumpscare só para a formiga jogadora capturada');
  assert.ok(g.scareUntil - g.now >= 1.2 && g.scareUntil - g.now <= 1.8, `susto ${(g.scareUntil - g.now).toFixed(2)}s`);
  assert.ok(sfx.calls.some(([n, v]) => n === 'capture' && v === 1), 'som de captura em volume cheio');
  console.log('agarrão direto + jumpscare da jogadora OK');

  // colega NÃO salva carregada; ela se debate apertando tudo e solta ferida
  const mate = g.ants.find((a) => a !== me);
  mate.state = 'ok'; g.place(mate, m.x + 0.8, m.y, m.z);
  assert.notEqual(g.helpTarget(mate)?.kind, 'bite', 'sem mordida/resgate de carregada');
  me.struggle = g.struggleNeed() - 1;
  g.step(me, { ...emptyInput(), anyPresses: 3 }, 0.016);
  assert.equal(m.carrying, null, 'debate soltou');
  assert.equal(me.state, 'hurt', 'solta de pé, só ferida (não caída)');
  console.log('debate da carregada OK');
}

// --- monstro já carregando outra: vítima cai caída (exceção) ---
{
  const { g } = mk('ant');
  const m = g.monster, me = g.local, other = g.ants.find((a) => a !== me);
  other.state = 'carried'; m.carrying = other;
  g.place(m, me.x + 1, me.y, me.z);
  me.state = 'hurt'; me.hp = 1; me.safeUntil = 0; me.shieldUntil = 0; me.slideT = 0;
  g.damage(me, m);
  assert.equal(me.state, 'down', 'mãos ocupadas: cai caída (migalhas/cogumelo valem)');
  assert.equal(m.carrying, other, 'não troca de vítima');
  console.log('exceção mãos ocupadas OK');
}

// --- jogador monstro captura bot: agarrão direto, sem jumpscare de câmera ---
{
  const { g, sfx } = mk('monster');
  const m = g.local, prey = g.ants[0];
  g.place(prey, m.x + 1, m.y, m.z);
  prey.state = 'hurt'; prey.hp = 1; prey.safeUntil = 0; prey.shieldUntil = 0; prey.slideT = 0; prey.hidden = null;
  g.damage(prey, m);
  assert.equal(prey.state, 'carried');
  assert.equal(m.carrying, prey);
  assert.ok(!g.captureScare, 'sem jumpscare para o jogador monstro');
  assert.ok(!sfx.calls.some(([n]) => n === 'capture'), 'v2.2.2: som de captura só pra formiga que cai, não pro monstro');
  console.log('captura de bot pelo jogador monstro OK');
}

// --- todas caídas/carregadas/enterradas encerra; uma de pé não ---
{
  const { g } = mk('ant');
  const states = ['carried', 'down', 'buried', 'down', 'carried'];
  g.ants.forEach((a, i) => { a.state = states[i]; });
  assert.equal(g.allAntsDown(), true, 'carregadas contam: ninguém de pé encerra');
  g.ants[0].state = 'ok';
  assert.equal(g.allAntsDown(), false, 'uma de pé: partida continua');
  console.log('todas caídas/carregadas encerra OK');
}

console.log('v160 OK');
