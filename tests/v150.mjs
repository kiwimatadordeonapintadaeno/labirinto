// v1.5.0: ataque sempre corpo a corpo (sem antecipação), investida-pulo
// imediata a cada 8 s, folha/galho tremendo e desgastando com fragmentos.
// Rodar: node --loader ./tests/loader.mjs tests/v150.mjs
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

const { Game, blockerWearStage } = await import('../src/game.js');
const { emptyInput } = await import('../src/controls.js');
const { LUNGE_CD, LUNGE_SPEED, LUNGE_TIME, LUNGE_RECOVER, MONSTERS, LEAF_HP } = await import('../src/config.js');
const anyProxy = () => new Proxy(function(){}, { get:(t,p)=> p===Symbol.toPrimitive?()=>0: anyProxy(), apply:()=>anyProxy(), set:()=>true });
const renderer = { domElement: el(), setSize(){}, setPixelRatio(){}, render(){}, setRenderTarget(){}, getSize:(v)=>v, getDrawingBufferSize:(v)=>{v.x=1280;v.y=720;return v}, getPixelRatio:()=>1, capabilities:{} };
const ui = { setupHud(){}, updateHud(){}, toast(){}, place(){}, caption(){}, dangerDir(){}, scare(){}, flash(){}, flashWhite(){}, hitFrom(){}, hitMark(){}, showJoy(){}, moveJoy(){}, hideJoy(){}, setSprint(){} };
const controls = { read:()=>emptyInput(), reset(){}, enabled:true };
const mk = (type='escorpiao') => new Game({ renderer, ui, sfx: anyProxy(), controls, role: 'monster', monsterType: type, seed: 42, onEnd: () => {}, coarse: false });
const fwd = (e) => ({ x: -Math.sin(e.yaw), z: -Math.cos(e.yaw) });
const yawFor = (fx, fz) => Math.atan2(-fx, -fz);
const dt = 1 / 60;
function step(g, e, inp, frames = 1) { for (let i = 0; i < frames; i++) { g.now += dt; g.step(e, inp, dt); } }

assert.equal(LUNGE_CD, 8, 'recarga da investida = 8 s');
assert.ok(LUNGE_SPEED >= 11 && LUNGE_TIME <= 0.45 && LUNGE_RECOVER <= 0.4, 'pulo rápido, pouso curto');
console.log(`investida: cd ${LUNGE_CD}s velocidade ${LUNGE_SPEED} voo ${LUNGE_TIME}s (~${(LUNGE_SPEED * LUNGE_TIME).toFixed(2)}m) recuperação ${LUNGE_RECOVER}s`);

// --- atacar de meio longe: golpe sai na hora, sem antecipação parada ---
{
  const g = mk(); const m = g.local; m.sleepUntil = 0;
  for (const a of g.ants) { a.ctrl = null; a.hidden = true; }
  const prey = g.ants[0]; prey.hidden = false; prey.state = 'ok'; prey.hp = 2;
  const f = fwd(m);
  g.place(prey, m.x + f.x * 3.6, m.y, m.z + f.z * 3.6); // fora do alcance corpo a corpo
  let swings = 0; const orig = g.swingAnim.bind(g);
  g.swingAnim = (mm) => { orig(mm); swings++; };
  const inp = emptyInput(); inp.attack = true;
  step(g, m, inp, 1);
  assert.equal(swings, 1, 'golpe saiu no primeiro frame');
  assert.equal(m.lungeT, 0, 'atacar não vira investida');
  assert.ok(!('windupT' in m) || !m.windupT, 'sem estado de antecipação');
  assert.ok(Math.abs((m.atkReady - g.now) - MONSTERS.escorpiao.atkCd * 0.8) < 0.05, `cooldown de golpe no vazio (${(m.atkReady - g.now).toFixed(2)}s), sem trava de bote`);
  assert.equal(prey.hp, 2, 'de longe não acerta: é corpo a corpo');
  console.log('ataque de longe: golpe imediato no vazio, sem antecipação OK');
}

// --- investida: impulso imediato, arco, recarga, pouso combando ---
{
  const g = mk('aranha'); const m = g.local; m.sleepUntil = 0; // escorpiao derruba saudavel em 1 hit (v2.0.5); aqui e o golpe normal
  for (const a of g.ants) { a.ctrl = null; a.hidden = true; }
  const prey = g.ants[0]; prey.hidden = false; prey.state = 'ok'; prey.hp = 4;
  // direção mais aberta a partir do spawn (não pular de cara na parede)
  let bestYaw = m.yaw, bestClear = -1;
  for (let k = 0; k < 24; k++) {
    const yaw = (k / 24) * Math.PI * 2, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    let clear = 0;
    for (let d = 0.5; d <= 6; d += 0.5) {
      const x = m.x + fx * d, z = m.z + fz * d;
      const fl = g.map.floorNear(x, z, m.y, 0.85, 1.15);
      if (fl === null || !g.map.walkable(x, fl, z, 0.46, true)) break;
      clear = d;
    }
    if (clear > bestClear) { bestClear = clear; bestYaw = yaw; }
  }
  m.yaw = bestYaw;
  const f = fwd(m);
  g.place(prey, m.x + f.x * Math.min(5.6, bestClear), m.y, m.z + f.z * Math.min(5.6, bestClear));
  const x0 = m.x, z0 = m.z;
  const inp = emptyInput(); inp.lunge = true;
  step(g, m, inp, 1);
  assert.ok(m.lungeT > 0, 'investida começou no mesmo frame');
  assert.ok(m.speedNow > 8, `velocidade alta já no 1º frame (${m.speedNow.toFixed(1)} m/s), sem frames parados`);
  assert.ok(Math.abs((m.lungeReady - g.now) - LUNGE_CD) < 0.1, 'recarga de 8 s armada');
  let maxLift = 0;
  for (let i = 0; i < 90 && m.lungeT > 0; i++) { step(g, m, emptyInput(), 1); maxLift = Math.max(maxLift, m.lift || 0); }
  assert.equal(m.lungeT, 0, 'investida terminou');
  assert.ok(maxLift > 0.3, `arco de salto legível (lift máx ${maxLift.toFixed(2)}m)`);
  const traveled = Math.hypot(m.x - x0, m.z - z0);
  assert.ok(traveled > 1.4, `voou ${traveled.toFixed(2)}m`);
  assert.ok(prey.hp >= 1, 'no máximo 1 golpe normal (não derruba saudável na hora)');
  // recarga respeitada
  step(g, m, inp, 1);
  assert.equal(m.lungeT, 0, 'sem segunda investida antes dos 8 s');
  // pouso: já pode combar (ataque sai mesmo no freio curto)
  m.atkReady = 0;
  let swings = 0; const orig = g.swingAnim.bind(g);
  g.swingAnim = (mm) => { orig(mm); swings++; };
  const atk = emptyInput(); atk.attack = true;
  step(g, m, atk, 1);
  assert.equal(swings, 1, 'comba logo depois do pouso');
  // depois de 8 s, investida de novo
  g.now = m.lungeReady + 0.01; m.atkReady = 0;
  step(g, m, inp, 1);
  assert.ok(m.lungeT > 0 || m.lungeReady > g.now + 7, 'investida volta após a recarga (pode bater na parede e acabar no frame)');
  console.log(`investida: voo ${traveled.toFixed(2)}m, lift ${maxLift.toFixed(2)}m, hp da presa ${prey.hp}, recarga OK`);
}

// --- investida não atravessa parede nem fresta de formiga ---
{
  const g = mk(); const m = g.local; m.sleepUntil = 0;
  for (const a of g.ants) { a.ctrl = null; a.hidden = true; }
  const sc = g.map.shortcuts.find((s) => s.crack);
  assert.ok(sc, 'mapa tem fresta');
  g.place(m, sc.a.x, sc.a.y, sc.a.z);
  const t = sc.pts?.[1] || sc.b;
  m.yaw = yawFor(t.x - m.x, t.z - m.z);
  const inp = emptyInput(); inp.lunge = true;
  step(g, m, inp, 1);
  for (let i = 0; i < 120 && m.lungeT > 0; i++) step(g, m, emptyInput(), 1);
  const mid = sc.pts[Math.floor(sc.pts.length / 2)];
  assert.ok(Math.hypot(m.x - mid.x, m.z - mid.z) > 1.0, 'monstro não chegou ao meio da fresta pulando');
  assert.ok(Math.hypot(m.x - sc.b.x, m.z - sc.b.z) > 1.5, 'monstro não atravessou a fresta');
  console.log('investida x fresta: barrada OK');
}

// --- folha: fragmentos, tremida, desgaste por estágio, sem esticar, quebra abre ---
{
  assert.equal(blockerWearStage({ kind: 'leaf', hp: 4, maxHp: 4 }), 0);
  assert.equal(blockerWearStage({ kind: 'leaf', hp: 3, maxHp: 4 }), 1);
  assert.equal(blockerWearStage({ kind: 'leaf', hp: 2, maxHp: 4 }), 2);
  assert.equal(blockerWearStage({ kind: 'leaf', hp: 1, maxHp: 4 }), 3);
  const g = mk(); const m = g.local; m.sleepUntil = 0;
  const leaf = g.blockers.find((b) => b.kind === 'leaf');
  assert.ok(leaf, 'mapa tem porta de folha');
  g.place(m, leaf.x - leaf.dx * 1.2, leaf.y, leaf.z - leaf.dz * 1.2);
  m.yaw = yawFor(leaf.dx, leaf.dz);
  const stages = [leaf.wearStage || 0];
  let guard = 0;
  while (!leaf.broken && guard++ < 8) {
    leaf.nextHit = 0;
    const before = g.debris.aliveCount();
    g.hitBlocker(m, leaf);
    assert.ok(g.debris.aliveCount() > before, 'golpe soltou fragmentos de folha');
    assert.ok(g.debris.aliveCount() <= 120, 'pool de partículas dentro do teto');
    assert.equal(leaf.mesh.scale.x, 1); assert.equal(leaf.mesh.scale.y, 1); assert.equal(leaf.mesh.scale.z, 1);
    assert.ok(leaf.shakeT > 0, 'folha treme ao apanhar');
    stages.push(leaf.wearStage);
    g.debris.update(2); // limpa p/ medir o próximo golpe
  }
  assert.ok(leaf.broken, 'folha quebrou');
  assert.ok(stages.includes(1) && stages.includes(2) && stages.includes(3), `estágios de desgaste ${stages.join('->')}`);
  assert.equal(leaf.group.visible, false, 'passagem aberta (folha some)');
  assert.ok(!g.blockedAt(leaf.x, leaf.y, leaf.z, 0.4), 'passagem livre depois de quebrar');
  console.log(`folha: desgaste ${stages.join('->')}, fragmentos por golpe, sem stretch, quebrou e abriu OK`);
}

// --- galho: lascas + rachaduras por estágio ---
{
  const g = mk(); const m = g.local; m.sleepUntil = 0;
  const twig = g.blockers.find((b) => b.kind === 'twig');
  assert.ok(twig, 'mapa tem graveto');
  twig.up = false; g.poseTwig(twig);
  g.place(m, twig.x - twig.dx * 1.2, twig.y, twig.z - twig.dz * 1.2);
  m.yaw = yawFor(twig.dx, twig.dz);
  twig.nextHit = 0;
  g.hitBlocker(m, twig);
  assert.ok(g.debris.aliveCount() > 0, 'golpe soltou lascas do galho');
  assert.ok(twig.wearStage >= 1 && twig.cracks.some((c) => c.visible), 'rachadura apareceu');
  assert.ok(twig.shakeT > 0, 'galho treme');
  console.log(`galho: estágio ${twig.wearStage}, rachaduras visíveis, lascas OK`);
}

// --- teto do pool ---
{
  const g = mk();
  g.debris.emit(0, 1, 0, 0x4d8a2a, 500, 2, 2);
  assert.ok(g.debris.aliveCount() <= 120, `teto 120 (vivas ${g.debris.aliveCount()})`);
  console.log(`pool de fragmentos: teto respeitado (${g.debris.aliveCount()} vivas)`);
}

console.log('v150 OK');
