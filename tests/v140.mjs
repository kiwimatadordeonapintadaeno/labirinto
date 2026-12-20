// v1.4.0: combo rápido, monstro invisível longe, todas caídas = fim,
// caída levanta nos cogumelos + trilha de migalhas com densidade crescente.
// Rodar: node --loader ./tests/loader.mjs tests/v140.mjs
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

const { Game, monsterDarkAlpha, crumbPoints } = await import('../src/game.js');
const { emptyInput } = await import('../src/controls.js');
const { HIT_CD, MISS_CD, ATK_ANIM, HIT_SAFE, DARK_START, DARK_FULL, DARK_ALPHA, FUNGUS_REVIVE_TIME } = await import('../src/config.js');
const anyProxy = () => new Proxy(function(){}, { get:(t,p)=> p===Symbol.toPrimitive?()=>0: anyProxy(), apply:()=>anyProxy(), set:()=>true });
const renderer = { domElement: el(), setSize(){}, setPixelRatio(){}, render(){}, setRenderTarget(){}, getSize:(v)=>v, getDrawingBufferSize:(v)=>{v.x=1280;v.y=720;return v}, getPixelRatio:()=>1, capabilities:{} };
const ui = { setupHud(){}, updateHud(){}, toast(){}, place(){}, caption(){}, dangerDir(){}, scare(){}, flash(){}, flashWhite(){}, hitFrom(){}, hitMark(){}, showJoy(){}, moveJoy(){}, hideJoy(){}, setSprint(){} };
const controls = { read:()=>emptyInput(), reset(){}, enabled:true };
const mk = (role='ant', type='escorpiao') => new Game({ renderer, ui, sfx: anyProxy(), controls, role, monsterType: type, seed: 42, onEnd: () => {}, coarse: false });

// --- números do combo ---
assert.ok(HIT_CD <= 0.45 && MISS_CD <= 0.36, `intervalo curto hit=${HIT_CD} miss=${MISS_CD}`);
assert.ok(ATK_ANIM <= 0.3, 'animação do golpe rápida');
assert.ok(HIT_SAFE < 1 && HIT_SAFE >= 0.4, 'proteção pós-golpe sem stunlock');
console.log(`combo: hit ${HIT_CD}s miss ${MISS_CD}s anim ${ATK_ANIM}s safe ${HIT_SAFE}s`);

// --- escuridão por distância ---
assert.equal(monsterDarkAlpha(3), 1, 'perto: corpo inteiro');
assert.equal(monsterDarkAlpha(DARK_START), 1);
assert.equal(monsterDarkAlpha(DARK_FULL), DARK_ALPHA, 'longe: só olhos');
assert.equal(monsterDarkAlpha(40), DARK_ALPHA);
let prev = 1;
for (let d = DARK_START; d <= DARK_FULL; d += 0.5) {
  const a = monsterDarkAlpha(d);
  assert.ok(a <= prev + 1e-9 && a >= DARK_ALPHA, `transição suave em ${d}m`);
  prev = a;
}
console.log(`escuridão: 1 até ${DARK_START}m -> ${DARK_ALPHA} em ${DARK_FULL}m`);

// --- migalhas: densidade crescente ---
{
  const path = [{ x: 0, y: 0, z: 0 }, { x: 40, y: 0, z: 0 }];
  const pts = crumbPoints(path);
  assert.ok(pts.length > 20 && pts.length <= 240, `migalhas ${pts.length}`);
  const gaps = [];
  for (let i = 1; i < pts.length; i++) gaps.push(Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const start = avg(gaps.slice(0, 5)), end = avg(gaps.slice(-5));
  assert.ok(end < start * 0.45, `densidade cresce: início ${start.toFixed(2)}m fim ${end.toFixed(2)}m`);
  console.log(`migalhas reta 40m: ${pts.length} pts, espaçamento início ${start.toFixed(2)}m -> fim ${end.toFixed(2)}m`);
}

// --- todas caídas = fim imediato; uma de pé = não encerra; misturas ---
{
  const g = mk();
  for (const a of g.ants) { a.state = 'down'; a.ctrl = null; }
  assert.ok(g.allAntsDown(), 'todas caídas detectado');
  g.update(1 / 60);
  assert.ok(g.over, 'todas caídas encerra na hora');
  console.log('todas caídas -> fim imediato OK');
}
{
  const g = mk();
  g.ants.forEach((a, i) => { a.state = i === 0 ? 'ok' : 'down'; a.ctrl = null; });
  assert.ok(!g.allAntsDown(), 'uma de pé: não é todas caídas');
  for (let i = 0; i < 30; i++) g.update(1 / 60);
  assert.ok(!g.over, 'uma de pé pode resgatar: partida continua');
  console.log('uma de pé -> não encerra OK');
}
{
  const g = mk();
  const states = ['escaped', 'escaped', 'caught', 'down', 'down'];
  g.ants.forEach((a, i) => { a.state = states[i]; a.ctrl = null; });
  assert.ok(g.allAntsDown(), 'escapadas/capturadas fora da conta, restantes caídas');
  g.update(1 / 60);
  assert.ok(g.over, 'mistura com restantes caídas encerra');
  const g2 = mk();
  const st2 = ['escaped', 'caught', 'caught', 'carried', 'buried'];
  g2.ants.forEach((a, i) => { a.state = st2[i]; a.ctrl = null; if (a.state === 'buried') { a.buryT = 30; a.spot = g2.spots[0]; } });
  assert.ok(g2.allAntsDown(), 'carregada+enterrada sem ninguém de pé também encerra');
  console.log('misturas caídas+capturadas+escapadas OK');
}

// --- caída levanta nos cogumelos segurando + trilha conecta ---
{
  const g = mk();
  const L = g.local;
  assert.ok(g.map.fungusSpots.length >= 3, `tufos de cogumelo: ${g.map.fungusSpots.length}`);
  // trilha a partir do spawn: caminho transitável até um tufo
  const target = g.fungusTarget(L);
  assert.ok(target && target.path.length > 1, 'caminho spawn -> cogumelo existe');
  const pts = crumbPoints(target.path);
  assert.ok(pts.length > 3, `migalhas no caminho real: ${pts.length}`);
  for (const pt of pts) {
    let best = 1e9;
    for (let i = 0; i < target.path.length - 1; i++) {
      const a = target.path[i], b = target.path[i + 1];
      const vx = b.x - a.x, vz = b.z - a.z, L2 = vx * vx + vz * vz || 1;
      const u = Math.max(0, Math.min(1, ((pt.x - a.x) * vx + (pt.z - a.z) * vz) / L2));
      best = Math.min(best, Math.hypot(pt.x - (a.x + vx * u), pt.z - (a.z + vz * u)));
    }
    assert.ok(best < 0.05, 'migalha sobre o caminho transitável (não atravessa parede)');
  }
  console.log(`trilha: ${pts.length} migalhas sobre caminho de ${target.path.length} nós até o cogumelo`);

  const spot = g.map.fungusSpots[0];
  g.place(L, spot.x, spot.y, spot.z);
  L.state = 'down'; L.hp = 0; L.fungusProg = 0; L.poisonUntil = 0;
  for (const a of g.ants) if (a !== L) { a.state = 'ok'; a.ctrl = null; }
  const inp = emptyInput(); inp.interact = true;
  const dt = 1 / 60;
  for (let t = 0; t < FUNGUS_REVIVE_TIME + 1 && L.state === 'down'; t += dt) { g.now += dt; g.step(L, inp, dt); }
  assert.equal(L.state, 'hurt', 'levantou nos cogumelos (ferida)');
  assert.equal(L.hp, 2, 'levanta com metade da vida (2 de 4 golpes)');
  assert.ok(L.stamina >= 6, 'fôlego cheio ao levantar');
  assert.ok(L.shieldUntil > g.now, 'escudo pós-resgate aplicado');
  assert.ok(spot.cooldownUntil > g.now, 'tufo entra em descanso');
  assert.ok(!g.fungusSpotNear(L) || g.fungusSpotNear(L) !== spot, 'tufo em descanso não reutiliza na hora');
  console.log(`cogumelo: caída levantou em ~${FUNGUS_REVIVE_TIME}s segurando, escudo+fôlego OK`);
}

// --- combo segurando: vários golpes, lados alternando, knockback ---
{
  const g = mk('monster', 'louva'); // v2.0.5: ritmo por monstro; combo rapido e do louva (0,4 s), escorpiao virou 1,4 s
  const m = g.local;
  m.sleepUntil = 0;
  for (const a of g.ants) a.ctrl = null;
  const prey = g.ants[0];
  prey.state = 'ok'; prey.hp = 99; prey.hidden = false;
  // presa parada bem na frente do monstro
  const fx = -Math.sin(m.yaw), fz = -Math.cos(m.yaw);
  g.place(prey, m.x + fx * 1.4, m.y, m.z + fz * 1.4);
  let swings = 0; const sides = [];
  const orig = g.swingAnim.bind(g);
  g.swingAnim = (mm) => { orig(mm); swings++; sides.push(mm.atkSide); };
  const inp = emptyInput(); inp.attack = true; // segurar = repetir
  const dt = 1 / 60;
  for (let t = 0; t < 1.7; t += dt) { g.now += dt; g.step(m, inp, dt); }
  assert.ok(swings >= 4, `segurando atacou ${swings}x em 1,7s (antes: ~1)`);
  assert.ok(sides.includes(-1) && sides.includes(1), `lados alternam: ${sides.join(',')}`);
  assert.ok(prey.hp < 99, 'golpes acertaram');
  console.log(`combo segurado: ${swings} golpes em 1,7s, lados ${sides.join(',')}, hp da presa ${prey.hp}`);
}

console.log('v140 OK');
