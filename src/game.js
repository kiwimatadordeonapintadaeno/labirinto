// A partida: 5 formigas x 1 monstro, 7 ovos para a rainha, todas escapam ou morrem.
// Segurar funciona e martelar acelera até 1,6× (v1.8, MASH); sem revelação global, sem x-ray de ovo,
// sem bônus escondidos. Simulação em passo fixo de 1/60 com RNG semeado.
//
// Estados da formiga:
//   ok -> hurt (1 golpe) -> carried (2º golpe: v1.6.0 agarra direto, com jumpscare)
//   down (caída) só se o monstro já estiver carregando outra -> carried ao pegar
//   -> buried (enterrada na parede, 30 s para desenterrarem) -> caught (eliminada)
//   escaped = fugiu pela saída
import * as THREE from 'three';
import { AntMap, TOP, LANDMARKS, LEVEL_NAMES, glowTexture } from './map.js';
import { getCustom, applyAccessory } from './custom.js';
import { makeAnt, makeCocoon, makeWallMound, builders, makeViewmodel, animateViewmodel, setXray, setAlpha } from './models.js';
import {
  MON_SPRINT, monRun, MISS_CD, LUNGE_CD, LUNGE_SPEED, LUNGE_TIME, LUNGE_LIFT, LUNGE_RECOVER, PLAYER_MONSTER_SPEED, TRACK_RANGE, TRACK_TIME, BREAK_CD,
  ANT, EGGS, EGG_TIME, EGG_REACH, TERROR_RADIUS, ESCAPE_RADIUS, BOT_MONSTER_SPEED, ANT_NAMES, ANT_COLORS, ANT_COUNT, MONSTERS,
  BURY_TIME, MAX_BURIALS, LIFT_TIME, DIG_TIME, RESCUE_REACH, CARRY_SPEED, BURIAL_SPOTS, BURY_ANIM, VIEW,
  STRUGGLE_PRESSES, STRUGGLE_DECAY, STRUGGLE_BOT_RATE, HEAL_TIME, SELF_HEAL_TIME, SHIELD_TIME, HIT_CD,
  ITEMS, ITEM_COUNT, SAP_SLOW, SAP_TIME, SPORE_STUN, HIDES, HIDE_REACH, SEARCH_MISS_CD, LEAF_DOORS, LEAF_HP, TWIGS, TWIG_HP, TWIG_STUN,
  EXIT_DIG_TIME, COLLAPSE_TIME, LATE_COLLAPSE_AT, LATE_COLLAPSE_TIME, LAST_STAND_TIME, MASH, HATCH_REACH,
  ATK_ANIM, ATK_BUFFER, HIT_SAFE, HIT_KNOCKBACK, DARK_START, DARK_FULL, DARK_ALPHA,
  FUNGUS_REVIVE_TIME, FUNGUS_REACH, FUNGUS_COOLDOWN,
} from './config.js';
import { AntBot, MonsterBot } from './ai.js';
import { Look, chosenStyle, identLamp } from './look.js';
import { CocoonShell } from './casulo.js';
import { MatchEvents } from './events.js';
import { Tutorial } from './tutorial.js';
import { BurialTrails } from './trails.js';
import { Ambience } from './themes.js';
import { Juice, Burst, Debris } from './juice.js';
import { Intro } from './intro.js';
import { CaveIn } from './cavein.js';
import { AntLion } from './antlion.js';
import { NoiseRings } from './noise.js';
import { Waterfall } from './waterfall.js';
import { WebTraps } from './webtrap.js';
const STING = { WIND: 0.45, AHEAD: 2.2, R: 1.6 }; // v2.2 #13 ferrão do escorpião em área
import { LightSlots } from './lightslots.js';
import { mergeStatic, MERGE } from './batch.js';
import { Feign } from './feign.js';
import { Firefly } from './firefly.js';
import { FungusBlink } from './fungusblink.js';
import { escapePhase, ESCAPE_TOTAL, easeOut } from './escape.js';
import { proximityGain, PROXIMITY_MONSTER_GAIN, monsterStepGain } from './audio.js';
import { watchedGaze, WatchedTracker } from './tension.js';

// deslizar (sem invulnerabilidade: só sai do cone), ovo na mão e ovo dourado pesado
const SLIDE = { time: 0.55, cd: 2.4, mult: 1.65, cost: 0.8 }; // v1.3.0: slide de fuga melhor (era 0.5/3/1.55/1.0)
const EGG_SLOW = 0.85;
const HEAVY_EGG_SLOW = 0.68;
const BOT_PROGRESS = 0.11; // v1.8.0: loops/torrão/parede ajudaram as formigas; bot no objetivo mais devagar (era 0.4; 0.18 = 2 ovos/150s no sim)
const BOT_OBJECTIVE_MAX = 2; // no máx. 2 bots formiga em objetivo ao mesmo tempo
const STEP = 1 / 60;
import { clamp, fwdX, fwdZ, yawTo, angDiff, rng, canvas } from './util.js';
import { emptyInput } from './controls.js';
import { settings } from './settings.js'; // contrato: objeto vivo (reduceEffects/colorblind/captions/quality)

// v1.8: falas das bots por personalidade (brave = corajosa, cautious = medrosa, helper = parceira)
const BARK_LINES = {
  flee: { cautious: ['socorro!!', 'ele tá aqui!!', 'não não não'], all: ['ele tá vindo!', 'corre!', 'monstro aqui!'] },
  rescue: { brave: ['aguenta, tô indo!', 'segura aí!'], helper: ['tô indo te ajudar!', 'calma, chego aí'], cautious: ['vou… acho que vou'] },
  hide: { cautious: ['vou me esconder…', 'shhh'], all: ['shhh'] },
  egg: { all: ['peguei um ovo!', 'ovo comigo!'] },
  deliver: { all: ['ovo na rainha!', 'mais um salvo!'] },
  grabbed: { all: ['SOCORRO!', 'ME PEGOU!', 'me ajudem!!'] },
  down: { all: ['caí! me ajuda!', 'tô no chão!'] },
  thanks: { all: ['valeu!!', 'te devo essa'] },
  saved: { all: ['levanta, vai!', 'te peguei!'] },
  out: { all: ['tô fora!', 'saí! vem logo!'] },
  r_monster: { cautious: ['ai não…', 'vou ficar longe!'], all: ['visto!', 'valeu, vou desviar'] },
  r_egg: { all: ['boa!', 'tô indo nesse'] },
  r_mine: { all: ['fechou, é teu!', 'pega que eu cubro'] },
  r_help: { cautious: ['aguenta… tô indo'], all: ['aguenta!', 'tô indo!'] },
  r_here: { all: ['ok!', 'beleza'] },
  stun: { all: ['TOMA!', 'na cabeça!', 'corre agora!'] },
};
const PING_TEXT = { monster: 'monstro aqui!', egg: 'ovo aqui!', mine: 'vou pegar esse ovo!', help: 'socorro!', here: 'aqui!' };

export const distLabel = (d) => Math.round(d * 10) + ' cm'; // distancia em cm de formiga (Mateus)

const hyp = (a, b) => Math.hypot(a.x - b.x, (a.y || 0) - (b.y || 0), a.z - b.z);
const hyp2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// v1.4.0: opacidade do corpo do monstro vista pela formiga — perto = 1,
// longe no escuro = só os olhos vermelhos. Transição suave, sem pop.
export function monsterDarkAlpha(d) {
  if (d <= DARK_START) return 1;
  if (d >= DARK_FULL) return DARK_ALPHA;
  const u = (d - DARK_START) / (DARK_FULL - DARK_START);
  return 1 - (1 - DARK_ALPHA) * (u * u * (3 - 2 * u)); // smoothstep
}

// v1.7.0: câmera da formiga carregada vendo o ROSTO do monstro.
// Antes a câmera ficava na boca e atravessava a cabeça (só se via o corpo).
// Agora ela fica nas garras, à frente e abaixo do rosto, olhando para cima
// para ele — offsets por espécie a partir da cabeça/olhos reais do modelo
// (frente do modelo = -Z; face/cam em metros à frente do centro do monstro).
export const CARRIED_FACE = {
  aranha:   { faceDist: 0.47, faceH: 0.85, camDist: 1.18, camH: 0.34 }, // presas/olhos baixos
  louva:    { faceDist: 0.50, faceH: 1.58, camDist: 1.08, camH: 0.82 }, // cabeça alta, foices
  sapo:     { faceDist: 0.78, faceH: 1.05, camDist: 1.50, camH: 0.42 }, // bocão e olhos salientes
  grilo:    { faceDist: 0.80, faceH: 0.72, camDist: 1.28, camH: 0.34 },
  lacraia:  { faceDist: 1.02, faceH: 0.40, camDist: 1.68, camH: 0.16 }, // cabeça guia à frente
  vespa:    { faceDist: 0.68, faceH: 1.30, camDist: 1.22, camH: 0.72 }, // flutua, mandíbulas
  escorpiao:{ faceDist: 0.68, faceH: 0.54, camDist: 1.58, camH: 0.26 }, // entre as pinças
};
// pose testável: posição da câmera + ponto do rosto, com balanço do
// transporte (cortado com reduzir efeitos) e olhar limitado do jogador
// aplicado depois, na rotação. Jumpscare usa a mesma pose (advance>0 =
// câmera mais longe, avançando até a pose de transporte: sem corte).
export function carriedCameraPose(m, now = 0, reduceFx = false, advance = 0) {
  const o = CARRIED_FACE[m.type] || CARRIED_FACE.aranha;
  const fx = fwdX(m.yaw), fz = fwdZ(m.yaw);
  const rx = -fz, rz = fx; // direita do monstro
  const sway = reduceFx ? 0 : Math.sin(now * 7) * 0.035;
  const bobY = reduceFx ? 0 : Math.abs(Math.sin(now * 7)) * 0.03;
  const camDist = o.camDist + advance;
  return {
    cam: {
      x: m.x + fx * camDist + rx * sway,
      y: m.y + o.camH + advance * 0.35 + bobY,
      z: m.z + fz * camDist + rz * sway,
    },
    face: { x: m.x + fx * o.faceDist, y: m.y + o.faceH, z: m.z + fz * o.faceDist },
    roll: reduceFx ? 0 : Math.sin(now * 7) * 0.045,
  };
}

// v1.5.0: estágio visual de desgaste de folha/galho/pedra pelo HP restante
// (0 = inteiro, 1 = arranhado/rachado, 2 = buracos/rachaduras, 3 = quase caindo)
export function blockerWearStage(b) {
  const max = b.maxHp || (b.kind === 'leaf' ? LEAF_HP : b.kind === 'twig' ? TWIG_HP : 3);
  const frac = Math.max(0, b.hp) / max;
  return frac > 0.75 ? 0 : frac > 0.5 ? 1 : frac > 0.25 ? 2 : 3;
}

// v1.8.0 (Pacote 1, metade Muse): loops de fuga, torrão no teto (paleta)
// e parede de terra. Interface p/ o Claude plugar feedback: game.onV180 =
// (ev) => {} recebe {type:'clodDrop'|'clodStun'|'clodBreak'|'wallBuild'|
// 'wallBreak'|'wallExpire', x,y,z, by, monster}; histórico em game.v180Events.
// Interações novas em helpTarget: kind 'clod' (ring = target.prog) e
// 'wallbuild' (ring = target.buildProg). Segurar funciona; o martelar com
// teto do Claude acelera pelo mesmo caminho de progresso.
export const V180 = { clodStun: 2, clodFall: 0.4, clodCooldown: 90, clodHp: 2, clodReach: 2.1, clodRadius: 1.7, wallTime: 1.5, wallHp: 3, wallLife: 60 };

// v1.4.0: migalhas de cogumelo ao longo de um caminho transitável (path do
// A* da formiga). Poucas no começo, cada vez mais juntas perto do cogumelo:
// espaçamento cai de ~2,2 m para ~0,35 m conforme o restante do caminho some.
export function crumbPoints(path, cap = 240) {
  if (!path || path.length < 2) return [];
  const segLen = [];
  let total = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const d = Math.hypot(path[i + 1].x - path[i].x, path[i + 1].y - path[i].y, path[i + 1].z - path[i].z);
    segLen.push(d); total += d;
  }
  if (total < 0.5) return [];
  const scale = Math.max(1, total / 90); // caminho enorme: espaça tudo, teto de instâncias
  const pts = [];
  let done = 0, next = 0.6; // primeira migalha um passo à frente da formiga
  for (let i = 0; i < segLen.length && pts.length < cap; i++) {
    const a = path[i], b = path[i + 1], d = segLen[i];
    while (next <= done + d && pts.length < cap) {
      const u = d > 0 ? (next - done) / d : 0;
      const remain = Math.max(0, total - next) / total; // 1 = longe do cogumelo, 0 = nele
      pts.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u + 0.05, z: a.z + (b.z - a.z) * u, remain });
      next += (0.35 + 1.85 * remain) * scale;
    }
    done += d;
  }
  return pts;
}

export class Game {
  constructor({ renderer, ui, sfx, controls, role, monsterType, seed, onEnd, tutorial = false, balance = 0, coarse = false, themeId = null, intro = false, net = null }) {
    Object.assign(this, { renderer, ui, sfx, controls, role, onEnd });
    this.seed = seed;
    this.now = 0;
    this.acc = 0; // acumulador do passo fixo
    this.danger = { angle: 0, intensity: 0, fear: 0 }; // heartbeat direcional p/ UI
    this.objSlots = new Map(); // bot -> desde quando está em objetivo
    this.lastKnownEgg = null;
    this.over = false;
    this.lastStand = null;     // última formiga: { ant, end } — 5:00 para sobreviver
    this.lastStandWon = false;
    this.lastEscapeWin = false; // última de pé escapou: formigas vencem mesmo sem lastStand armado
    this.story = [];           // linha do tempo da partida do jogador (tela de fim)
    this.barks = [];           // v1.8: falas curtas das formigas bot (balão/rádio)
    this.pings = [];           // v1.8: pings de antena da equipe
    this.snap = null;          // foto do momento (jpeg) para a tela de derrota
    this.snapAt = null;
    this.eggsTaken = 0;
    this.fury = false; this.furyRevealAt = Infinity; // FURIA DO MONSTRO (Mateus): faltam 3 ovos
    this.exitsPowered = false; // 7 ovos entregues: dá para cavar as saídas
    this.collapseEnd = null;   // hora em que o formigueiro desaba
    this.collapseLen = 0;
    this.rumbleT = 0;
    this.webs = [];
    this.eggEvent = null;
    this.R = rng(seed + 99);
    this.area = '';

    const scene = (this.scene = new THREE.Scene());
    const monsterView = role === 'monster';
    const v = monsterView ? VIEW.monster : VIEW.ant;
    scene.background = new THREE.Color(v.fogColor);
    scene.fog = new THREE.FogExp2(v.fogColor, v.fog);
    this.baseFog = v.fog;
    const hemi = new THREE.HemisphereLight(0x6a5a50, 0x1a0e08, v.ambient);
    scene.add(hemi);
    const look = (this.look = new Look(renderer));

    this.map = new AntMap(seed, themeId);
    this.theme = this.map.theme;
    look.th = this.theme;
    this.map.setMonsterSize(MONSTERS[monsterType].size || 2);
    const mapMesh = (this.mapMesh = this.map.buildMesh());
    look.mapMesh(mapMesh);
    MERGE.on = !look.st.anat; // identidade com anatomia: bonecos montados peça por peça
    scene.add(mapMesh);
    const before = new Set(scene.children);
    this.map.decorate(scene);
    this.mapLights = look.mapLights(scene, before);
    look.scenery(scene, before); // identidade visual vale pro cenário também
    this.fungusBlink = new FungusBlink((this.map.fungusClusters || []).length);
    this._fungusT = 0;

    this.camera = new THREE.PerspectiveCamera(monsterView ? 80 : 74, innerWidth / innerHeight, 0.03, 90);
    this.camera.rotation.order = 'YXZ';
    scene.add(this.camera);
    const lamp = new THREE.PointLight(v.lampColor, v.lamp, v.lampRange, 1);
    lamp.position.set(0, 0.15, 0);
    this.camera.add(lamp);
    look.setup(scene, hemi, lamp, monsterView, this.theme);
    this.viewFog = v.fog;
    if (look.st.fresh) this.baseFog = look.st.fog[1] * (monsterView ? 0.9 : 1); // neblina da identidade
    this.ambience = new Ambience(scene, this.theme, glowTexture());
    this.hemi = hemi;
    this.lamp = lamp;
    lamp.userData.base = lamp.intensity;
    this.blackUntil = 0;
    this.blackNext = 0;

    // ---- entidades ----
    const map = this.map, sp = map.spawnRoom;
    this.ants = [];
    // formigas espalhadas: local no spawn, as outras em câmaras vizinhas (duplas/pontos, sem amontoar)
    const spreadRooms = map.rooms
      .filter((o) => o !== sp && o.role !== 'exit' && o.kind !== 'balcony' && Math.abs(o.f - sp.f) < 3)
      .map((o) => ({ o, d: Math.hypot(o.x - sp.x, o.z - sp.z) }))
      .filter(({ d }) => d > 5 && d < 20)
      .sort((a, b) => a.d - b.d)
      .map(({ o }) => o);
    const spawnPts = [{ x: sp.x, y: sp.f, z: sp.z }];
    for (const o of spreadRooms) {
      if (spawnPts.length >= ANT_COUNT) break;
      if (spawnPts.every((q) => Math.hypot(q.x - o.x, q.z - o.z) > 5)) spawnPts.push({ x: o.x, y: o.f, z: o.z });
    }
    while (spawnPts.length < ANT_COUNT) {
      const a = (spawnPts.length / ANT_COUNT) * Math.PI * 2;
      spawnPts.push({ x: sp.x + Math.cos(a) * 2.6, y: sp.f, z: sp.z + Math.sin(a) * 2.6 });
    }
    for (let i = 0; i < ANT_COUNT; i++) {
      const mySlot = net ? net.slot : 0; // online #14: a formiga do jogador pode ser qualquer uma
      const name = role === 'ant' && i === mySlot ? 'Você' : (net && net.humans[i] ? net.humans[i].nick : ANT_NAMES[i]);
      // personalização (Muse): offline só a tua; online a de cada jogador (look da sala)
      const lk = net && net.humans[i] && net.humans[i].look;
      const cust = net ? (lk && Number.isInteger(lk.color) ? lk : null) : i === 0 ? getCustom() : null;
      const a = this.makeEntity('ant', { name, color: cust ? cust.color : ANT_COLORS[i], idx: i });
      this.place(a, spawnPts[i].x, spawnPts[i].y, spawnPts[i].z);
      a.yaw = this.R() * Math.PI * 2;
      a.model = makeAnt(a.color); if (cust) applyAccessory(a.model, cust.accessory, cust.color);
      look.character(a.model, 'ant', 'ant');
      scene.add(a.model.root);
      this.ants.push(a);
    }
    const ms = map.monsterRoom;
    const m = (this.monster = this.makeEntity('monster', { name: MONSTERS[monsterType].name }));
    m.type = monsterType;
    m.def = MONSTERS[monsterType];
    m.radius = m.def.radius;
    m.eye = m.def.eye;
    m.carrying = null;
    m.actReady = 0;
    
    m.lastBite = -99;
    m.run = monRun(m.def); // v1.10 fôlego/velocidade de corrida próprios
    m.stamina = m.run.stamina;
    m.slideVX = m.slideVZ = 0;
    m.sleepUntil = 0; // sem espera: acabou a abertura, ele já caça
    // monstro nasce longe (>= 26 m se possível), fora da vista, onde ele cabe
    const sp0 = { x: sp.x, y: sp.f + 0.5, z: sp.z };
    const farRooms = map.rooms
      // câmara de loop tem pilar+torrão no meio: nascer lá empurra o monstro
      // pra cima do torrão e o primeiro golpe quebra torrão em vez de caçar
      .filter((o) => o !== sp && o.role !== 'exit' && o.kind !== 'balcony' && !(map.loops || []).some((l) => Math.abs(l.y - o.f) < 3 && Math.hypot(l.x - o.x, l.z - o.z) < 1))
      .map((o) => ({ o, d: Math.hypot(o.x - sp.x, o.f - sp.f, o.z - sp.z) }))
      .filter(({ o }) => { const n = map.nearestNode(o.x, o.f, o.z, 'mon', 3); return n && map.reach[n.i] && !map.los(sp0.x, sp0.y, sp0.z, o.x, o.f + 0.5, o.z); })
      .sort((a, b) => b.d - a.d);
    const farEnough = farRooms.filter(({ d }) => d >= 26);
    const pool = farEnough.length ? farEnough.slice(0, Math.min(6, farEnough.length)) : farRooms.slice(0, 1);
    const mr = pool.length ? pool[(this.R() * pool.length) | 0].o : ms;
    this.place(m, mr.x, mr.f, mr.z);
    m.model = builders[monsterType]();
    look.character(m.model, monsterType, 'mon');
    scene.add(m.model.root);
    this.entities = [...this.ants, m];

    this.local = role === 'ant' ? this.ants[net ? net.slot : 0] : m;
    // online: bots com rng próprio, pro mundo sair igual em todos (cada um tem um local diferente)
    const botR = net ? rng(seed + 7) : this.R;
    for (const e of this.entities) if (e !== this.local) e.ctrl = e.kind === 'ant' ? new AntBot(botR) : new MonsterBot(botR);
    this.viewmodel = makeViewmodel(role === 'ant' ? 'ant' : monsterType);
    look.sweep(this.viewmodel, role === 'ant' ? 'ant' : 'mon');
    this.camera.add(this.viewmodel);
    MERGE.on = true;
    this.spectate = null;

    this.makeEggs();
    this.events = new MatchEvents(this);
    // nº fixo de PointLights visíveis: trocar a contagem recompila tudo (~1 s travado)
    // lanterna + luzes do mapa (cap por qualidade) + geleia + ovo de ouro + abertura + vagalume (v1.9.8)
    this.lightSlots = new LightSlots(this.scene, 1 + (settings.quality === 'low' ? 2 : settings.quality === 'high' ? 6 : 3) + 3 + 1);
    this.firefly = new Firefly(this); // v1.9.8: a luz nasce visível no makeItems, orçada acima
    // parâmetro balance é ignorado de propósito: sem bônus escondido de velocidade
    this.makeExits();
    this.makeHatch();
    this.makeSpots();
    this.makeObstacles();
    this.makeV180(); // v1.8.0 torrões/paredes
    this.makeHides();
    this.makeItems();
    this.webTex = webTexture();
    ui.setupHud(this);
    this.tut = tutorial ? new Tutorial(this, coarse) : null;
    this.trails = new BurialTrails(this);
    this.juice = new Juice(role);
    this.burst = new Burst(this.scene, glowTexture());
    this.debris = new Debris(this.scene); // v1.5.0 fragmentos de folha/galho (pool, teto 120)
    this.feign = new Feign(this); // #8 fingir de morta
    this.noiseRings = new NoiseRings(this);
    this.webtrap = new WebTraps(this); // v2.2 #13: armadilha de teia da aranha
    this.waterfall = new Waterfall(this); // #12 cachoeira abafa som // #2: corrida faz barulho (só o monstro jogador vê)
    this.antlion = new AntLion(this); // formiga-leão: funis de areia
    this.cavein = new CaveIn(this); // desabamento vivo: pedras caindo do teto
    const burstEmit = this.burst.emit.bind(this.burst);
    this.burst.emit = (x, y, z, color, n = 30, speed, up) => burstEmit(x, y, z, color, Math.max(4, Math.round(n * (settings.quality === 'low' ? 0.5 : settings.quality === 'retro' ? 0.35 : 1))), speed, up);
    this.downs = [];
    if (!tutorial) document.getElementById('tut').hidden = true;
    // abertura cinematográfica (não no tutorial); o jogo começa quando ela acaba
    this.intro = intro && !tutorial && settings.intro !== false ? new Intro(this) : null;
    if (!this.intro) this.introDone();
  }

  introDone() {
    this.ui.lastAnt?.(false);
    this.pendingInp = null;
    this.acc = 0;
    this.controls.reset?.();
    setTimeout(() => this.ui.place(this.map.themeAt(this.local.x, this.local.y, this.local.z).name), 300);
    this.ui.toast(this.role === 'monster' ? 'Caçe as 5 formigas!' : `${this.monster.def.name} invadiu!`, this.role === 'monster' ? 'good' : 'bad', 3);
    this.caption('[o predador invadiu]');
  }

  makeEntity(kind, o) {
    return {
      kind, ...o, x: 0, z: 0, y: 0, yaw: 0, pitch: 0, vy: 0, air: false, lift: 0,
      radius: ANT.radius, eye: ANT.eye, hp: ANT.hp, state: 'ok',
      stamina: ANT.stamina, exhausted: false, boostUntil: -1e9, safeUntil: -1e9, stuckUntil: -1e9, revealUntil: -1e9, shieldUntil: -1e9,
      atkReady: 0, recoverUntil: 0, atkT: -1, abilityReady: 3, camo: false, camoUntil: 0,
      dashT: 0, dashDur: 0.55, dashLift: 0.9, ability2Ready: 8, sprintUntil: -1e9, chargeUntil: -1e9, venomUntil: -1e9, armorUntil: -1e9, poisonUntil: -1e9, dazeUntil: -1e9, pullT: 0, stunUntil: -1e9, slowUntil: -1e9, item: null, tongueT: -1, tongueLen: 0, stepT: 0, speedNow: 0,
      rescue: 0, heal: 0, hidden: null, buryT: 0, burials: 0, spot: null, action: null, biteReady: 0, slideT: 0, slideReady: 0, heavyEgg: false, prevInteract: false, lungeT: 0, lungeDur: LUNGE_TIME, lungeReady: 0, lungeDX: 0, lungeDZ: 0, collecting: null,
      // de pé e jogando (pode andar, coletar, ser atacada)
      get alive() { return this.state === 'ok' || this.state === 'hurt'; },
      // ainda na partida (pode ser salva)
      get inGame() { return this.state !== 'caught' && this.state !== 'escaped'; },
    };
  }

  place(e, x, y, z) {
    const mon = e.kind === 'monster';
    for (let r = 0; r < 5; r += 0.25)
      for (let k = 0; k < 12; k++) {
        const px = x + Math.cos(k) * r, pz = z + Math.sin(k) * r;
        const f = this.map.floorNear(px, pz, y + 0.5, 1, 2);
        if (f !== null && this.map.walkable(px, f, pz, mon ? 0.5 : e.radius + 0.05, mon)) {
          e.x = px; e.z = pz; e.y = f; e.air = false; e.vy = 0;
          return;
        }
      }
    const n = this.map.nearestNode(x, y, z, mon ? 'mon' : 'any', 6);
    if (n) { e.x = n.x; e.y = n.y; e.z = n.z; }
  }

  reduceFx() { return !!settings.reduceEffects; }
  caption(text, dir) { if (settings.captions !== false) this.ui.caption?.(text, dir); }
  // revelar sempre avisa a formiga local (toast + legenda)
  reveal(a, dur, why, quiet = false) {
    const was = this.now < a.revealUntil;
    a.revealUntil = Math.max(a.revealUntil, this.now + dur);
    if (!quiet && a === this.local && this.role === 'ant' && !was) {
      this.ui.toast(`Você foi revelada: ${why}`, 'bad', 2.5);
      this.caption(`[revelada: ${why}]`);
    }
  }
  // teto de bots em objetivo (coletar/carregar ovo/cavar): no máximo 2 ao mesmo tempo
  objectiveSlot(e) {
    if (!e.ctrl) return true; // humano nunca é barrado
    for (const [bot, since] of this.objSlots)
      if (!bot.alive || this.now - since > 60) this.objSlots.delete(bot);
    if (this.objSlots.has(e)) return true;
    if (this.objSlots.size >= BOT_OBJECTIVE_MAX) return false;
    this.objSlots.set(e, this.now);
    return true;
  }
  releaseObjective(e) { this.objSlots.delete(e); }
  // aba Visuais no pause: troca a identidade na hora, remontando os bonecos
  applyVisual() {
    const look = this.look, st = chosenStyle();
    if (st === look.st) return;
    look.setStyle(st); // chão, paredes, cenário, luzes, neblina e filtro
    if (this._env) this._env.t = 0;
    this.baseFog = st.fresh ? st.fog[1] * (this.role === 'monster' ? 0.9 : 1) : this.viewFog;
    MERGE.on = !st.anat;
    try {
      for (const e of this.entities) {
        const old = e.model;
        if (!old) continue;
        const nm = e.kind === 'ant' ? makeAnt(e.color) : builders[e.type]();
        nm.root.position.copy(old.root.position);
        nm.root.rotation.copy(old.root.rotation);
        nm.root.scale.copy(old.root.scale);
        nm.root.visible = old.root.visible;
        nm.walk = old.walk;
        nm.time = old.time;
        if (old.eggMesh) { nm.root.add(old.eggMesh); nm.eggMesh = old.eggMesh; }
        look.character(nm, e.kind === 'ant' ? 'ant' : e.type, e.kind === 'ant' ? 'ant' : 'mon');
        this.scene.remove(old.root);
        this.scene.add(nm.root);
        e.model = nm;
      }
      const kind = this.role === 'ant' ? 'ant' : this.monster.type;
      const vm = makeViewmodel(kind);
      look.sweep(vm, this.role === 'ant' ? 'ant' : 'mon');
      vm.position.copy(this.viewmodel.position);
      vm.visible = this.viewmodel.visible;
      this.camera.remove(this.viewmodel);
      this.camera.add(vm);
      this.viewmodel = vm;
    } finally {
      MERGE.on = true;
    }
  }

  makeEggMesh(a) {
    const em = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf4ecd6, emissive: 0x6a5c3a, emissiveIntensity: 0.6, roughness: 0.35 }));
    em.scale.set(0.14, 0.19, 0.14);
    em.position.set(0, 0.42, -0.5);
    a.model.root.add(em);
    a.model.eggMesh = em;
  }

  // ---------- ovos ----------
  makeEggs() {
    const map = this.map, R = this.R;
    // candidatos por andar: câmaras primeiro, depois entroncamentos e meio de túneis
    const byLevel = [[], [], []];
    // câmaras de ovo primeiro (área aberta designada; único beco permitido)
    for (const o of map.eggRooms || [])
      byLevel[o.level].push({ x: o.x, y: o.f, z: o.z, r: o.r * 0.6, big: true, eggRoom: true });
    for (const o of map.rooms) {
      if (o.eggRoom) continue;
      if (o.role === 'spawn' || o.role === 'exit' || o.kind === 'balcony') continue;
      byLevel[o.level].push({ x: o.x, y: o.f, z: o.z, r: o.kind === 'junc' ? 1 : o.r * 0.6, big: o.kind !== 'junc' });
    }
    for (const t of map.tunnelMids) byLevel[t.level].push({ x: t.x, y: t.y, z: t.z, r: 0.8, big: false });
    for (const l of byLevel) {
      for (let i = l.length - 1; i > 0; i--) {
        const j = (R() * (i + 1)) | 0;
        [l[i], l[j]] = [l[j], l[i]];
      }
      l.sort((a, b) => (b.eggRoom - a.eggRoom) || (b.big - a.big));
    }
    const cands = [];
    for (let k = 0; byLevel.some((l) => l.length); k++) {
      const l = byLevel[k % 3];
      if (l.length) cands.push(l.shift());
    }
    const eggGeo = new THREE.SphereGeometry(1, 18, 14);
    const glow = glowTexture();
    this.eggs = [];
    for (const c of cands) {
      if (this.eggs.length >= EGGS) break;
      let p = null;
      for (let t = 0; t < 40 && !p; t++) {
        const a = R() * 6.28, d = R() * c.r;
        const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
        const y = map.floorNear(x, z, c.y + 0.4, 0.9, 1.4);
        if (y === null || map.field(x, y + 1.1, z) < 0.9 || map.antOnlyAt(x, y, z)) continue;
        if (this.eggs.every((e) => Math.hypot(e.x - x, e.y - y, e.z - z) > 6)) p = { x, y, z };
      }
      if (!p) continue;
      const g = new THREE.Group();
      g.position.set(p.x, p.y, p.z);
      const shell = new THREE.Mesh(eggGeo, new THREE.MeshStandardMaterial({ color: 0xf4ecd6, emissive: 0x6a5c3a, emissiveIntensity: 0.6, roughness: 0.35 }));
      shell.scale.set(0.2, 0.28, 0.2);
      shell.position.y = 0.27;
      const outline = new THREE.Mesh(eggGeo, new THREE.MeshBasicMaterial({ color: 0xffd34d, side: THREE.BackSide, fog: false }));
      outline.scale.set(0.235, 0.315, 0.235);
      outline.position.y = 0.27;
      outline.visible = false;
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xfff0c0, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      halo.scale.set(1.3, 1.3, 1.3);
      halo.position.y = 0.3;
      for (let k = 0; k < 3; k++) {
        const s = new THREE.Mesh(eggGeo, shell.material);
        const a = k * 2.1 + R();
        s.scale.set(0.1, 0.13, 0.1);
        s.position.set(Math.cos(a) * 0.26, 0.12, Math.sin(a) * 0.26);
        g.add(s);
      }
      g.add(shell, outline, halo);
      this.scene.add(g);
      this.eggs.push({ kind: 'egg', x: p.x, z: p.z, y: p.y + 0.27, floor: p.y, progress: 0, taken: false, group: g, outline, halo, claim: null });
    }
  }

  pickEggFor(e) {
    if (e.egg) return null;
    let best = null, bs = 1e9;
    for (const egg of this.eggs) {
      if (egg.taken) continue;
      let s = hyp(egg, e) + Math.abs(egg.y - e.y) * 2;
      if (egg.claim && egg.claim !== e && egg.claim.alive) s += 25;
      s += hyp(egg, this.monster) < 8 ? 10 : 0;
      if (egg.avoid > this.now) s += 40;
      if (s < bs) { bs = s; best = egg; }
    }
    if (best) {
      for (const egg of this.eggs) if (egg.claim === e) egg.claim = null;
      best.claim = e;
    }
    return best;
  }

  patrolPoint() {
    const R = this.R;
    const buried = this.ants.filter((a) => a.state === 'buried');
    if (buried.length && R() < 0.4) {
      const b = buried[(R() * buried.length) | 0];
      return { ...b.spot.stand };
    }
    if (this.exitsPowered && R() < 0.5) {
      const ex = this.exits[(R() * this.exits.length) | 0];
      return { x: ex.x, y: ex.y, z: ex.z };
    }
    const left = this.eggs.filter((e) => !e.taken);
    if (left.length && R() < 0.45) { // patrulha ovos às vezes, sem saber onde as formigas estão
      const e = left[(R() * left.length) | 0];
      return { x: e.x, y: e.floor, z: e.z };
    }
    return this.map.randomPoint(R);
  }

  aimEgg(e) {
    if (e.egg) return null;
    const cp = Math.cos(e.pitch);
    const dx = fwdX(e.yaw) * cp, dy = Math.sin(e.pitch), dz = fwdZ(e.yaw) * cp;
    const ey = e.y + e.eye;
    let best = null, ba = 1e9;
    for (const egg of this.eggs) {
      if (egg.taken) continue;
      const vx = egg.x - e.x, vy = egg.y - ey, vz = egg.z - e.z;
      const d = Math.hypot(vx, vy, vz);
      if (d > EGG_REACH) continue;
      const ang = Math.acos(clamp((vx * dx + vy * dy + vz * dz) / d, -1, 1));
      if (ang < Math.atan(0.45 / d) + 0.14 && ang < ba) { ba = ang; best = egg; }
    }
    return best;
  }

  // o que a formiga pode fazer segurando/apertando E agora
  //   lift, dig, heal (colega), selfheal (fungo). Carregada: colega NÃO salva.
  helpTarget(e) {
    let best = null, bd = RESCUE_REACH;
    for (const a of this.ants) {
      if (a === e || a.hidden) continue;
      let p = null, kind = null;
      if (a.state === 'down') { p = a; kind = 'lift'; }
      else if (a.state === 'buried') { p = a.spot; kind = 'dig'; }
      else if (a.state === 'hurt' && this.now >= a.poisonUntil) { p = a; kind = 'heal'; }
      if (!p) continue;
      const d = hyp(p, e) + (kind === 'heal' ? 0.6 : 0);
      if (d < bd) { bd = d; best = { kind, target: a }; }
    }
    if (best) return best;
    const rub = this.blockers.find((b) => b.kind === 'rubble' && !b.broken && hyp(b, e) < 1.9);
    if (rub) return { kind: 'break', target: rub };
    const tw = this.twigNear(e);
    if (tw) return { kind: 'twig', target: tw };
    const v180 = this.v180Target(e); // v1.8.0 torrão/parede
    if (v180) return v180;
    const it = this.itemNear(e);
    if (it && !this.aimEgg(e)) return { kind: 'pick', target: it };
    const hd = this.hideNear(e);
    if (hd && !hd.ant && !this.aimEgg(e)) return { kind: 'hide', target: hd };
    if (e.state === 'hurt' && this.now >= e.poisonUntil && this.nearFungus(e)) return { kind: 'selfheal', target: e };
    return null;
  }

  // tufo de cogumelos utilizável agora (v1.4.0: descansa FUNGUS_COOLDOWN
  // depois de levantar uma caída; não some para sempre)
  fungusSpotNear(e) {
    return (this.map.fungusSpots || []).find((s) => hyp(s, e) < FUNGUS_REACH && this.now >= (s.cooldownUntil || 0)) || null;
  }

  nearFungus(e) {
    return !!this.fungusSpotNear(e);
  }

  // cogumelo utilizável mais próximo por caminho de formiga (p/ migalhas e
  // bots caídos). Tenta os tufos em ordem de distância reta e fica com o
  // primeiro que tem caminho transitável (fresta de formiga vale: caída
  // rasteja pelo mesmo corpo; parede nunca).
  fungusTarget(e) {
    const spots = (this.map.fungusSpots || []).filter((s) => this.now >= (s.cooldownUntil || 0))
      .sort((a, b) => hyp(a, e) - hyp(b, e));
    for (const spot of spots) {
      if (hyp(spot, e) < FUNGUS_REACH) return { spot, path: [{ x: e.x, y: e.y, z: e.z }, { x: spot.x, y: spot.y, z: spot.z }] };
      const path = this.map.findPath(e, spot, true);
      if (path && path.length > 1) return { spot, path };
    }
    return null;
  }

  // pegar o ovo: a formiga carrega (mais lenta) até a Câmara da Rainha
  takeEgg(egg, e) {
    egg.taken = true;
    egg.progress = 0;
    egg.group.visible = false;
    egg.claim = null;
    e.egg = egg;
    this.eggEvent = { t: this.now, x: egg.x, y: egg.floor, z: egg.z };
    this.reveal(e, 1.5, 'pegou um ovo');
    if (e === this.local) this.sfx.collect();
    else this.sfx.collectTick();
    if (!e.model.eggMesh) this.makeEggMesh(e);
    e.model.eggMesh.visible = true;
    this.pts(e, 'obj', 150, 'Ovo pego');
    this.bark(e, 'egg');
    this.burst.emit(egg.x, egg.floor + 0.4, egg.z, 0xffe9a8, 40, 2.5, 3.5);
    if (this.role === 'monster') this.ui.toast('Ovo roubado!', 'bad');
    else if (e !== this.local) this.ui.toast(`${e.name} pegou um ovo`);
    this.releaseObjective(e); // entregando libera a vaga de objetivo para outra bot
  }

  // entregou na Câmara da Rainha
  deliverEgg(e) {
    const egg = e.egg;
    e.egg = null;
    e.heavyEgg = false;
    egg.delivered = true;
    e.model.eggMesh && (e.model.eggMesh.visible = false);
    this.eggsTaken = Math.min(this.eggs.length, this.eggsTaken + 1);
    if (e === this.local) this.sfx.collect();
    this.ui.toast(`🥚 ${this.eggsTaken}/${this.eggs.length}`, this.role === 'monster' ? 'bad' : 'good');
    this.pts(e, 'obj', 300, 'Ovo na rainha');
    this.bark(e, 'deliver');
    this.burst.emit(e.x, e.y + 0.6, e.z, 0xffd34d, 60, 3, 5);
    if (!this.fury && this.eggs.length - this.eggsTaken <= 3) this.startFury();
    if (this.eggsTaken >= this.eggs.length) {
      this.powerExits();
      this.juice.banner(this.role === 'ant' ? 'SAÍDAS LIBERADAS!' : 'ELAS VÃO FUGIR!', settings.colorblind ? '#ff8c1a' : this.role === 'ant' ? '#58ffc8' : '#ff5a4a', 'encostou na saída, fugiu; todas escapam ou morrem');
    }
  }

  startFury() {
    this.fury = true;
    this.furyRevealAt = this.now; // localiza todas ja, depois a cada 18 s
    this.juice.banner('🔥 FÚRIA DO MONSTRO!', '#ff5a4a', 'ele sabe onde vocês estão');
    this.caption('[fúria do monstro]');
    this.sfx.lungeWarn?.();
    const m = this.monster;
    this.burst.emit(m.x, m.y + 0.8, m.z, 0xff3b1f, 90, 4, 5);
  }
  updateFury() {
    if (!this.fury || this.over || this.now < this.furyRevealAt) return;
    this.furyRevealAt = this.now + 18;
    for (const a of this.ants) if (a.inGame) { a.furyPingUntil = this.now + 3; this.reveal(a, 3, 'fúria do monstro', true); }
    if (this.role === 'ant' && this.local.inGame) this.caption('[ele localizou todas]');
  }
  cdScale() { return this.fury ? 1 / 1.5 : 1; }

  // derrubada com ovo: ele cai no chão e pode ser pego de novo
  dropEgg(a) {
    const egg = a.egg;
    if (!egg) return;
    a.egg = null;
    a.heavyEgg = false;
    if (egg.heavy) { a.model.eggMesh && (a.model.eggMesh.visible = false); this.events.dropGold(a); return; }
    a.model.eggMesh && (a.model.eggMesh.visible = false);
    const f = this.map.floorNear(a.x, a.z, a.y + 0.3, 1, 2) ?? a.y;
    Object.assign(egg, { x: a.x, z: a.z, floor: f, y: f + 0.27, taken: false, progress: 0, claim: null });
    egg.group.position.set(a.x, f, a.z);
    egg.group.visible = true;
  }

  atQueen(e) {
    const h = this.map.hall;
    return Math.hypot(e.x - h.x, e.z - h.z) < h.r + 0.5 && Math.abs(e.y - h.f) < 2.5;
  }

  // ---------- lugares de enterro nas paredes ----------
  makeSpots() {
    const map = this.map, R = this.R;
    const rooms = map.rooms.filter((o) => o.role !== 'spawn' && o.role !== 'exit' && o.kind !== 'balcony');
    for (let i = rooms.length - 1; i > 0; i--) {
      const j = (R() * (i + 1)) | 0;
      [rooms[i], rooms[j]] = [rooms[j], rooms[i]];
    }
    // alterna andares para espalhar
    rooms.sort((a, b) => (rooms.indexOf(a) % 3) - (rooms.indexOf(b) % 3));
    const glow = glowTexture();
    this.spots = [];
    // v2.2.1: 3 passadas; a última aceita casulos mais próximos (6 m) pra chegar nos 18
    for (let pass = 0; pass < 3 && this.spots.length < BURIAL_SPOTS; pass++)
      for (const o of rooms) {
        if (this.spots.length >= BURIAL_SPOTS) break;
        const s = this.findWallSpot(o, R, this.spots, pass < 2 ? 9 : 6);
        if (!s) continue;
        const pit = makeWallMound(false), mound = makeWallMound(true);
        const rot = Math.atan2(s.nx, s.nz);
        for (const g of [pit, mound]) {
          g.position.set(s.x + s.nx * 0.12, s.y, s.z + s.nz * 0.12);
          g.rotation.y = rot;
        }
        mound.visible = false;
        // marcação que só o monstro vê (através das paredes)
        const mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xff3a20, transparent: true, opacity: 0.9, depthTest: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
        mark.position.set(s.x + s.nx * 0.4, s.y + 1.3, s.z + s.nz * 0.4);
        mark.scale.set(1.6, 1.6, 1.6);
        mark.renderOrder = 2;
        mark.visible = false;
        this.scene.add(pit, mound, mark);
        this.spots.push({ ...s, pit, mound, mark, ant: null });
      }
  }

  findWallSpot(o, R, avoid = this.spots, minD = 9) {
    const map = this.map;
    for (let t = 0; t < 14; t++) {
      const a = R() * Math.PI * 2, d = R() * o.r * 0.5;
      const px = o.x + Math.cos(a) * d, pz = o.z + Math.sin(a) * d;
      const py = map.floorNear(px, pz, o.f + 0.4, 0.9, 1.4);
      if (py === null) continue;
      const dir = R() * Math.PI * 2, dx = Math.cos(dir), dz = Math.sin(dir);
      let w = null;
      for (let s = 0.4; s < 6; s += 0.15) {
        const x = px + dx * s, z = pz + dz * s;
        if (map.field(x, py + 0.6, z) < 0.04) { w = { x, z }; break; }
      }
      if (!w) continue;
      const g = map.grad(w.x, py + 0.6, w.z);
      if (Math.abs(g.y) > 0.55) continue; // tem que ser parede, não chão/teto
      const sx = w.x - dx * 1.05, sz = w.z - dz * 1.05;
      const sy = map.floorNear(sx, sz, py, 0.8, 1);
      if (sy === null || !map.walkable(sx, sy, sz, 0.5, true) || map.antOnlyAt(sx, sy, sz)) continue;
      const spot = { x: w.x, y: sy, z: w.z, nx: -dx, nz: -dz, stand: { x: sx, y: sy, z: sz }, level: map.levelOf(sy) };
      if (avoid.some((s) => hyp(s, spot) < minD)) continue;
      if (this.eggs.some((e) => hyp(e, spot) < 2.5)) continue;
      return spot;
    }
    return null;
  }

  nearestFreeSpot(e, max = Infinity, skip = null) {
    let best = null, bd = max;
    for (const s of this.spots) {
      if (s.ant || (skip && skip.has(s))) continue;
      const d = hyp(s, e);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  // ---------- itens ----------
  makeItems() {
    const R = this.R, map = this.map;
    const pool = [];
    for (const [k, d] of Object.entries(ITEMS)) for (let i = 0; i < d.weight; i++) pool.push(k);
    const kinds = ['pa', 'pa', 'vagalume']; // v1.9.8: um vagalume por partida (weight 0, fora do sorteio)
    while (kinds.length < ITEM_COUNT + 2) kinds.push(pool[(R() * pool.length) | 0]);
    this.items = [];
    this.puddles = [];
    this.glowTex = this.glowTex || glowTexture();
    for (const k of kinds) {
      for (let t = 0; t < 60; t++) {
        const p = map.randomPoint(R);
        const x = p.x + (R() - 0.5) * 1.2, z = p.z + (R() - 0.5) * 1.2;
        const y = map.floorNear(x, z, p.y + 0.4, 0.9, 1.4);
        if (y === null || map.antOnlyAt(x, y, z)) continue;
        const q = { x, y, z };
        if (hyp(q, map.spawnRoom.x !== undefined ? { x: map.spawnRoom.x, y: map.spawnRoom.f, z: map.spawnRoom.z } : q) < 6) continue;
        if (this.items.some((i) => hyp(i, q) < 8) || this.eggs.some((e) => hyp(e, q) < 2)) continue;
        this.items.push(this.spawnItem(k, x, y, z));
        break;
      }
    }
  }

  spawnItem(kind, x, y, z) {
    const d = ITEMS[kind];
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const mat = new THREE.MeshStandardMaterial({ color: d.color, emissive: d.color, emissiveIntensity: kind === 'esporo' || kind === 'vagalume' ? 0.9 : 0.35, roughness: kind === 'mel' || kind === 'seiva' ? 0.15 : 0.8 });
    let m;
    if (kind === 'pedra') m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.13), mat);
    else if (kind === 'pa') {
      m = new THREE.Group();
      const blade = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), mat);
      blade.scale.set(1, 0.25, 1.3);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 6), mat);
      handle.rotation.x = Math.PI / 2;
      handle.position.z = -0.3;
      m.add(blade, handle);
    } else {
      m = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), mat);
      if (kind === 'mel' || kind === 'seiva') m.scale.set(1, 1.25, 1);
    }
    m.position.y = 0.16;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: d.color, transparent: true, opacity: kind === 'vagalume' ? 0.65 : 0.45, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    halo.scale.setScalar(kind === 'vagalume' ? 1.1 : 0.7);
    halo.position.y = 0.18;
    g.add(m, halo);
    this.scene.add(g);
    // v1.9.8: só o spawn do nascimento da partida cria a luz (visível, orçada
    // no LightSlots); soltar/trocar depois só move a mesma luz (firefly.js)
    if (kind === 'vagalume') this.firefly?.birth(x, y, z);
    return { kind: 'item', type: kind, x, y, z, group: g, mesh: m };
  }

  itemNear(e) {
    let best = null, bd = 1.4;
    for (const it of this.items) {
      if (it.gone) continue;
      const d = hyp(it, e);
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }

  pickItem(a, it) {
    if (it.gone) return;
    const old = a.item;
    it.gone = true;
    this.scene.remove(it.group);
    a.item = it.type;
    if (old) this.items.push(this.spawnItem(old, a.x, a.y, a.z));
    this.firefly?.update(); // v1.9.8: a luz pula pra portadora (ou fica no vagalume trocado)
    if (a === this.local) { this.sfx.pickup(); this.ui.toast(ITEMS[it.type].name, 'good', 1.5); }
  }

  useItem(a) {
    const k = a.item;
    if (!k) return;
    const m = this.monster;
    if (k === 'pa') return; // passiva: desc no tutorial, sem toast em partida (v2.1.8)
    if (k === 'vagalume') { // v1.9.8: usar = soltar no chão, sem consumir; a luz fica onde soltou
      a.item = null;
      this.items.push(this.spawnItem('vagalume', a.x, a.y, a.z));
      this.firefly?.update();
      return;
    }
    a.item = null;
    if (k === 'mel') {
      if (a.state === 'hurt' && this.now >= a.poisonUntil) { a.state = 'ok'; a.hp = ANT.hp; a.heal = 0; }
      a.stamina = ANT.stamina;
      a.exhausted = false;
      if (a === this.local) { this.sfx.collect(); this.ui.toast('Curada', 'good', 1.5); }
    } else if (k === 'pedra') {
      // joga para onde está olhando; o barulho atrai o monstro
      // v2.1.1 (pedido do Mateus): voa pra frente de verdade; acertando o monstro, atordoa 3 s
      const p = this.throwPath(a);
      this.eggEvent = { t: this.now, ...p.land, noise: true };
      this.noiseMark = { ...p.land, until: this.now + 4 };
      this.sfx.throwIt();
      this.throwStone(p, a);
      if (!p.hit) {
        if (this.role === 'monster') this.ui.toast('Barulho!', '', 1.5);
      }
    } else if (k === 'seiva') {
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.9, 20), new THREE.MeshStandardMaterial({ color: 0xc8c030, emissive: 0x3a3a08, transparent: true, opacity: 0.85, roughness: 0.1, depthWrite: false }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(a.x, a.y + 0.05, a.z);
      this.scene.add(mesh);
      this.puddles.push({ x: a.x, y: a.y, z: a.z, mesh, until: this.now + 45 });
      this.sfx.splat();
    } else if (k === 'esporo') {
      this.sfx.spore();
      if (a === this.local && !this.reduceFx()) this.ui.flashWhite?.();
      const vx = m.x - a.x, vz = m.z - a.z, d = Math.hypot(vx, vz);
      const facing = (vx * fwdX(a.yaw) + vz * fwdZ(a.yaw)) / Math.max(d, 0.01) > 0.55;
      if (d < 4.5 && facing && Math.abs(m.y - a.y) < 2 && this.map.sees(a, m) && !this.stunImmune(m, false)) {
        m.stunUntil = this.now + SPORE_STUN;
        if (m.camo) this.endCamo(m);
        this.stunFx(m, a, SPORE_STUN);
        if (m === this.local && !this.reduceFx()) this.ui.flashWhite?.();
        let msg = `${a === this.local ? 'Você ofuscou' : a.name + ' ofuscou'} o monstro!`;
        if (m.carrying) {
          const c = m.carrying;
          this.dropFree(c);
          m.recoverUntil = m.stunUntil;
          msg += ` Ele soltou ${c === this.local ? 'você' : c.name}!`;
        }
        this.ui.toast(msg, this.role === 'monster' ? 'bad' : 'good', 3);
      } else if (a === this.local) this.ui.toast('O clarão não pegou o monstro', '', 2);
    }
  }

  // ---------- esconderijos ----------
  makeHides() {
    const R = this.R;
    const rooms = this.map.rooms.filter((o) => o.role !== 'exit' && o.kind !== 'balcony');
    for (let i = rooms.length - 1; i > 0; i--) {
      const j = (R() * (i + 1)) | 0;
      [rooms[i], rooms[j]] = [rooms[j], rooms[i]];
    }
    this.hides = [];
    const avoid = [...this.spots, ...this.eggs];
    const dry = new THREE.MeshStandardMaterial({ map: leafTexture('#8a5a26', '#d9a560'), transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1 });
    const dry2 = new THREE.MeshStandardMaterial({ map: leafTexture('#6a4018', '#b07a3a'), transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1 });
    const leafGeo = new THREE.PlaneGeometry(0.9, 1.1);
    const core = new THREE.MeshStandardMaterial({ color: 0x24140a, roughness: 1 });
    const geo = new THREE.SphereGeometry(1, 10, 8);
    for (let pass = 0; pass < 2 && this.hides.length < HIDES; pass++)
      for (const o of rooms) {
        if (this.hides.length >= HIDES) break;
        const w = this.findWallSpot(o, R, [...avoid, ...this.hides], 5);
        if (!w) continue;
        // o monte fica encostado na parede, a formiga entra pela frente
        const x = w.x + w.nx * 0.75, z = w.z + w.nz * 0.75;
        const g = new THREE.Group();
        g.position.set(x, w.y, z);
        g.rotation.y = Math.atan2(w.nx, w.nz);
        // núcleo escuro + folhas secas espalhadas por cima
        const c = new THREE.Mesh(geo, core);
        c.scale.set(0.62, 0.45, 0.5);
        c.position.set(0, 0.2, -0.15);
        g.add(c);
        for (let k = 0; k < 28; k++) {
          const m = new THREE.Mesh(leafGeo, k % 3 ? dry : dry2);
          const a = R() * Math.PI * 2, h = R();
          m.position.set(Math.cos(a) * (0.55 - h * 0.3), 0.08 + h * 0.6, Math.sin(a) * (0.45 - h * 0.25) - 0.12);
          m.rotation.set(-Math.PI / 2 + (R() - 0.3) * 1.6, a, (R() - 0.5) * 2);
          m.scale.setScalar(0.6 + R() * 0.4);
          g.add(m);
        }
        mergeStatic(g); // 28 folhas -> 2 malhas (uma por material): ~26 chamadas de desenho a menos
        this.scene.add(g);
        this.hides.push({ kind: 'hide', x, y: w.y, z, stand: w.stand, nx: w.nx, nz: w.nz, ant: null, group: g, shake: 0 });
      }
  }

  hideNear(e) {
    let best = null, bd = HIDE_REACH;
    for (const h of this.hides) {
      const d = hyp(h, e);
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  }

  enterHide(a, h) {
    if (h.ant) return;
    h.ant = a;
    a.hidden = h;
    a.collecting = a.action = null;
    a.x = h.x; a.y = h.y; a.z = h.z;
    a.yaw = yawTo(h.nx, h.nz);
    h.shake = 0.5;
    if (this.near(a)) this.sfx.web();
    for (const egg of this.eggs) if (egg.claim === a) egg.claim = null;
    if (a === this.local) this.controls.stopSprint?.();
  }

  leaveHide(a) {
    const h = a.hidden;
    if (!h) return;
    h.ant = null;
    a.hidden = null;
    a.x = h.stand.x; a.y = h.stand.y; a.z = h.stand.z;
    h.shake = 0.5;
    if (this.near(a)) this.sfx.web();
  }

  // monstro vasculha o monte: se tiver formiga, puxa ela para fora com um golpe
  searchHide(m, h) {
    h.shake = 0.8;
    this.swingAnim(m);
    this.near(m) && this.sfx.swing();
    const a = h.ant;
    if (!a) {
      m.actReady = this.now + SEARCH_MISS_CD;
      m.recoverUntil = this.now + SEARCH_MISS_CD;
      return;
    }
    this.leaveHide(a);
    if (a === this.local) this.jumpscare();
    a.safeUntil = 0;
    a.shieldUntil = 0;
    this.ui.toast(a === this.local ? 'O monstro te achou no esconderijo!' : m === this.local ? `Achou ${a.name}!` : `${a.name} foi achada no esconderijo!`, m === this.local ? 'good' : 'bad', 3);
    this.damage(a, m);
    m.actReady = this.now + 0.8;
  }


  // ---------- v1.8.0: torrão no teto + parede de terra (bloco isolado) ----------
  v180Emit(type, at, extra = {}) {
    const ev = { type, t: this.now, x: at.x, y: at.y, z: at.z, ...extra };
    (this.v180Events = this.v180Events || []).push(ev);
    if (this.onV180) this.onV180(ev);
    return ev;
  }

  makeV180() {
    this.v180Events = [];
    this.clods = (this.map.clods || []).map((c) => {
      const g = new THREE.Group();
      g.position.set(c.x, c.y, c.z);
      // rachadura legível no teto + torrão pendurado
      const crackMat = new THREE.MeshBasicMaterial({ color: 0x1a0f06 });
      for (let i = 0; i < 5; i++) {
        const crack = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.9 + i * 0.22), crackMat);
        crack.position.y = 2.55;
        crack.rotation.y = (i / 5) * Math.PI;
        g.add(crack);
      }
      const lump = new THREE.Mesh(
        new THREE.SphereGeometry(0.62, 9, 7),
        new THREE.MeshStandardMaterial({ color: 0x5a3d22, roughness: 1 }),
      );
      lump.scale.set(1, 0.75, 1);
      lump.position.y = 2.35;
      g.add(lump);
      mergeStatic(g, { keep: (o) => o === lump }); // v1.9.6: rachaduras 5->1; o torrão anima na queda, fica fora
      this.scene.add(g);
      return { ...c, kind: 'clod', hp: V180.clodHp, maxHp: V180.clodHp, readyAt: 0, fallAt: 0, prog: 0, group: g, lump };
    });
    this.wallSpots = (this.map.wallSpots || []).map((s) => ({ ...s, kind: 'wallspot', buildProg: 0, builder: null, wall: null }));
  }

  clodNear(e) {
    return (this.clods || []).find((c) => this.now >= c.readyAt && !c.fallAt && hyp2(c, e) < V180.clodReach && Math.abs(c.y - e.y) < 2) || null;
  }

  wallSpotNear(e) {
    return (this.wallSpots || []).find((s) => !s.wall && hyp2(s, e) < 1.7 && Math.abs(s.y - e.y) < 2) || null;
  }

  // alvo de interação v1.8.0 (chamado de helpTarget): torrão pronto por
  // perto tem prioridade; parede só quando o monstro está no encalço
  // (não rouba o botão de quem está coletando ovo em paz).
  v180Target(e) {
    const c = this.clodNear(e);
    if (c && hyp(this.monster, c) < 9) return { kind: 'clod', target: c };
    const s = this.wallSpotNear(e);
    if (s && hyp(this.monster, e) < 16 && !e.egg) return { kind: 'wallbuild', target: s };
    return null;
  }

  // progresso da interação (segurar; martelar do Claude acelera igual)
  v180Action(e, kind, t, dt, botFactor) {
    if (kind === 'clod') {
      t.prog = (t.prog || 0) + (dt / 0.25) * botFactor;
      if (t.prog >= 1 && this.now >= t.readyAt && !t.fallAt) {
        t.prog = 0;
        t.droppedBy = e;
        t.fallAt = this.now + V180.clodFall;
        this.v180Emit('clodDrop', t, { by: e });
        this.near(t) && this.sfx.hit();
      }
    } else if (kind === 'wallbuild') {
      if (t.builder !== e) { t.builder = e; t.buildProg = 0; }
      t.buildProg += (dt / V180.wallTime) * botFactor;
      if (this.now >= (t.debrisAt || 0)) {
        t.debrisAt = this.now + 0.3;
        this.debris?.emit(t.x, t.y + 0.5, t.z, 0x8a6a4a, 6, 1.6, 1.4);
      }
      if (t.buildProg >= 1 && !t.wall) { t.buildProg = 0; this.buildDirtWall(e, t); }
    }
  }

  buildDirtWall(e, s) {
    // máx. 1 parede ativa por formiga: a antiga desmorona
    for (const b of this.blockers) {
      if (b.kind === 'dirtwall' && b.owner === e && !b.broken) {
        b.broken = true; b.group.visible = false;
        if (b.spot) b.spot.wall = null;
        this.v180Emit('wallExpire', b, { by: e });
      }
    }
    const map = this.map;
    const px = -s.dz, pz = s.dx;
    let w = 0;
    for (const sgn of [-1, 1]) {
      let d = 0;
      while (d < 3 && map.field(s.x + px * d * sgn, s.y + 0.8, s.z + pz * d * sgn) > 0) d += 0.1;
      w = Math.max(w, d);
    }
    const b = {
      kind: 'dirtwall', x: s.x, y: s.y, z: s.z, dx: s.dx, dz: s.dz,
      half: w + 0.4, hp: V180.wallHp, maxHp: V180.wallHp, broken: false,
      nextHit: 0, wearStage: 0, shakeT: 0, owner: e, spot: s, expireAt: this.now + V180.wallLife,
    };
    const g = new THREE.Group();
    g.position.set(s.x, s.y, s.z);
    g.rotation.y = Math.atan2(s.dx, s.dz);
    const mat = new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 1 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry((w + 0.4) * 2, 2.3, 0.35), mat);
    mesh.position.y = 1.05;
    g.add(mesh);
    b.cracks = [];
    const crackMat = new THREE.MeshBasicMaterial({ color: 0x2a1a0c });
    for (let i = 0; i < 3; i++) {
      const crack = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.4 + i * 0.3, 0.04), crackMat);
      crack.position.set((i - 1) * w * 0.5, 1.05, 0.2);
      crack.rotation.z = 0.15 * (i - 1);
      crack.visible = false;
      g.add(crack);
      b.cracks.push(crack);
    }
    b.mesh = mesh; b.woodMat = mat;
    this.scene.add(g);
    b.group = g;
    this.blockers.push(b);
    s.wall = b;
    this.v180Emit('wallBuild', b, { by: e });
    this.near(b) && this.sfx.hit();
    return b;
  }

  // monstro quebra o torrão de propósito (2 golpes): tira a ferramenta
  clodAhead(m) {
    const fx = fwdX(m.yaw), fz = fwdZ(m.yaw);
    return (this.clods || []).find((c) => {
      if (this.now < c.readyAt || c.fallAt || Math.abs(c.y - m.y) > 2) return false;
      const d = hyp2(c, m);
      return d < 2.3 && ((c.x - m.x) * fx + (c.z - m.z) * fz) / Math.max(d, 0.01) > 0.25;
    }) || null;
  }

  hitClod(m, c) {
    if (this.now < m.atkReady) return;
    m.atkReady = this.now + BREAK_CD;
    this.swingAnim(m);
    c.hp -= 1;
    this.debris?.emit(c.x, c.y + 2.2, c.z, 0x8a6a4a, 14, 2.0, 1.2);
    this.near(c) && this.sfx.hit();
    if (c.hp > 0) return;
    c.hp = V180.clodHp;
    c.readyAt = this.now + V180.clodCooldown;
    c.group.visible = false;
    this.v180Emit('clodBreak', c, { by: m });
  }

  updateV180(dt) {
    if (!this.clods) return;
    for (const c of this.clods) {
      if (c.fallAt && this.now >= c.fallAt) {
        c.fallAt = 0;
        c.readyAt = this.now + V180.clodCooldown;
        c.hp = V180.clodHp;
        c.group.visible = false;
        this.debris?.emit(c.x, c.y + 0.4, c.z, 0x8a6a4a, 40, 2.6, 2.0);
        const m = this.monster;
        const hitM = Math.abs(m.y - c.y) < 2 && hyp2(c, m) < V180.clodRadius;
        // ponto único do Claude: feedback ATORDOADO, solta a presa, revela
        // quem derrubou por 1 s e respeita imunidade (vespa/couraça)
        if (hitM && !this.netClient && this.stunMonster(m, V180.clodStun, 'torrao', c.droppedBy || null)) {
          this.v180Emit('clodStun', c, { monster: m, by: c.droppedBy || null });
        } else {
          this.v180Emit('clodMiss', c, { monster: m });
        }
        this.near(c) && this.sfx.hit();
      } else if (c.fallAt) {
        const k = 1 - Math.max(0, c.fallAt - this.now) / V180.clodFall;
        c.lump.position.y = 2.35 - k * k * 1.9;
      } else if (!c.group.visible && this.now >= c.readyAt) {
        c.group.visible = true;
        c.lump.position.y = 2.35;
      }
    }
    for (const b of this.blockers) {
      if (b.kind !== 'dirtwall' || b.broken) continue;
      if (this.now >= b.expireAt) {
        b.broken = true;
        b.group.visible = false;
        if (b.spot) b.spot.wall = null;
        this.debris?.emit(b.x, b.y + 0.6, b.z, 0x8a6a4a, 30, 2.2, 1.6);
        this.v180Emit('wallExpire', b, { by: b.owner });
      }
    }
  }

  // ---------- obstáculos ----------
  // barreira atravessando o túnel: bloqueia só o monstro (formigas passam por baixo/por cima)
  makeObstacles() {
    const map = this.map, R = this.R;
    const mids = map.tunnelMids.filter((t) => t.len > 7);
    for (let i = mids.length - 1; i > 0; i--) {
      const j = (R() * (i + 1)) | 0;
      [mids[i], mids[j]] = [mids[j], mids[i]];
    }
    this.leafTexStages = [0, 1, 2, 3].map((st) => leafTexture('#3f7a24', '#a6d46a', st)); // v1.5.0 desgaste
    this.blockers = [];
    const used = [];
    // longe das bocas de rampa: folha/graveto selando a descida trava o
    // monstro grande (seed 1: folha na boca da rampa 2, ramps.mjs)
    const nearRamp = (p) => (map.ramps || []).some((r) => r.pts.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 4.5 && Math.abs(q.f - p.y) < 3));
    const free = (p) => used.every((u) => hyp(u, p) > 7) && this.eggs.every((e) => hyp(e, p) > 3) && this.spots.every((s) => hyp(s, p) > 3) && !nearRamp(p);
    for (const t of mids) {
      const leaf = this.blockers.filter((b) => b.kind === 'leaf').length, twig = this.blockers.length - leaf;
      if (leaf >= LEAF_DOORS && twig >= TWIGS) break;
      const y = map.floorNear(t.x, t.z, t.y + 0.5, 1, 1.5);
      if (y === null || map.antOnlyAt(t.x, y, t.z)) continue;
      const p = { x: t.x, y, z: t.z };
      if (!free(p)) continue;
      // largura do túnel ali (para a barreira tapar tudo)
      const px = -t.dz, pz = t.dx;
      let w = 0;
      for (const sgn of [-1, 1]) {
        let d = 0;
        while (d < 3 && map.field(t.x + px * d * sgn, y + 0.8, t.z + pz * d * sgn) > 0) d += 0.1;
        w = Math.max(w, d);
      }
      const kind = leaf < LEAF_DOORS && (twig >= TWIGS || R() < 0.45) ? 'leaf' : 'twig';
      const b = { kind, ...p, dx: t.dx, dz: t.dz, half: w + 0.4, hp: kind === 'leaf' ? LEAF_HP : TWIG_HP, maxHp: kind === 'leaf' ? LEAF_HP : TWIG_HP, up: kind === 'twig', broken: false, nextHit: 0, wearStage: 0, shakeT: 0 };
      const g = new THREE.Group();
      g.position.set(p.x, p.y, p.z);
      g.rotation.y = Math.atan2(t.dx, t.dz);
      if (kind === 'leaf') {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 2 + 0.6, 2.6), new THREE.MeshStandardMaterial({ map: this.leafTexStages[0], transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.8, emissive: 0x0c2a08 }));
        m.position.y = 1.1;
        g.add(m);
        b.mesh = m;
      } else {
        const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 1 });
        const stick = new THREE.Group();
        const main = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, w * 2 + 0.8, 7), wood);
        stick.add(main);
        b.woodMat = wood;
        // v1.5.0 rachaduras de desgaste (aparecem por estágio, sem esticar)
        b.cracks = [];
        const crackMat = new THREE.MeshBasicMaterial({ color: 0x2a1a0c });
        for (let ci = 0; ci < 3; ci++) {
          const crack = new THREE.Mesh(new THREE.BoxGeometry(0.025, (w * 2 + 0.8) * (0.35 + ci * 0.18), 0.025), crackMat);
          crack.position.set(0.075, (ci - 1) * w * 0.45, 0.03 - ci * 0.03);
          crack.rotation.z = 0.06 * (ci - 1);
          crack.visible = false;
          stick.add(crack);
          b.cracks.push(crack);
        }
        for (const k of [-0.6, 0.4]) {
          const br = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.6, 5), wood);
          br.position.set(0.15, k * w, 0);
          br.rotation.z = -0.7;
          stick.add(br);
        }
        mergeStatic(stick, { keep: (o) => b.cracks.includes(o) }); // v1.9.6: tronco+galhos 3->1; rachaduras por estágio ficam fora
        g.add(stick);
        b.stick = stick;
        b.w = w;
        this.poseTwig(b);
      }
      this.scene.add(g);
      b.group = g;
      this.blockers.push(b);
      used.push(p);
    }
  }

  poseTwig(b) {
    const s = b.stick;
    if (b.up) {
      // encostado na parede do túnel
      s.rotation.set(0, 0, 0.32);
      s.position.set(b.w - 0.45, b.w + 0.3, 0);
    } else {
      // deitado atravessando o túnel
      s.rotation.set(0, 0, Math.PI / 2 - 0.12);
      s.position.set(0, 0.45, 0);
    }
  }

  // barreira de pé (porta de folha inteira ou graveto derrubado)
  blocking(b) { return !b.broken && (b.kind === 'leaf' || b.kind === 'dirtwall' || !b.up); }

  // antOnly: para formiga, só pedras de desabamento bloqueiam
  blockedAt(x, y, z, r, antOnly = false) {
    for (const b of this.blockers) {
      if (!this.blocking(b) || Math.abs(b.y - y) > 2 || (antOnly && !b.all)) continue;
      const vx = x - b.x, vz = z - b.z;
      if (Math.abs(vx * b.dx + vz * b.dz) < 0.25 + r && Math.abs(vx * b.dz - vz * b.dx) < b.half) return b;
    }
    return null;
  }

  // barreira logo à frente do monstro (para atacar/quebrar)
  blockerAhead(m, reach = 1.6) {
    const fx = fwdX(m.yaw), fz = fwdZ(m.yaw);
    for (let d = 0.4; d <= reach + 0.5; d += 0.3) {
      const b = this.blockedAt(m.x + fx * d, m.y, m.z + fz * d, 0.1);
      if (b) return b;
    }
    return null;
  }

  // graveto em pé ao alcance da formiga
  twigNear(e) {
    return this.blockers.find((b) => b.kind === 'twig' && b.up && !b.broken && hyp(b, e) < 2) || null;
  }

  dropTwig(b, by) {
    b.up = false;
    this.poseTwig(b);
    this.near(b) && this.sfx.hit();
    const m = this.monster;
    const vx = m.x - b.x, vz = m.z - b.z;
    const hitM = Math.abs(m.y - b.y) < 2 && Math.abs(vx * b.dx + vz * b.dz) < 1.7 && Math.abs(vx * b.dz - vz * b.dx) < b.half;
    if (hitM && this.stunImmune(m, true)) {
      if (m === this.local) this.ui.toast(m.type === 'vespa' ? 'Voou por cima do graveto' : 'A couraça aguentou', 'good', 1.5);
    } else if (hitM) {
      m.stunUntil = this.now + TWIG_STUN;
      if (m.camo) this.endCamo(m);
      this.stunFx(m, by, TWIG_STUN);
      if (m === this.local && !this.reduceFx()) this.ui.flash();
      this.pts(by, 'cor', 350, 'Graveto na cabeça!');
      let msg = `${by === this.local ? 'Você derrubou' : by.name + ' derrubou'} o graveto no monstro!`;
      if (m.carrying) {
        const c = m.carrying;
        this.dropFree(c);
        m.recoverUntil = m.stunUntil;
        msg += ` Ele soltou ${c === this.local ? 'você' : c.name}!`;
      }
      this.ui.toast(msg, this.role === 'monster' ? 'bad' : 'good', 3);
      // empurra o monstro para fora da barreira
      const side = vx * b.dx + vz * b.dz >= 0 ? 1 : -1;
      if (this.blockedAt(m.x, m.y, m.z, 0.5)) this.place(m, b.x + b.dx * side * 1.2, b.y, b.z + b.dz * side * 1.2);
    }
    else if (this.role === 'monster' && hyp(b, m) < 20) this.ui.toast('Um graveto caiu bloqueando o túnel', 'bad', 2);
  }

  // v1.5.0: desgaste visível por estágio + tremida curta (nada de esticar)
  applyBlockerWear(b) {
    const stage = blockerWearStage(b);
    b.wearStage = stage;
    if (b.kind === 'leaf' && b.mesh && this.leafTexStages) {
      b.mesh.material.map = this.leafTexStages[stage];
      b.mesh.material.needsUpdate = true;
      b.mesh.scale.set(1, 1, 1); // folha nunca estica/encolhe com o dano
    } else if (b.kind === 'twig' || b.kind === 'dirtwall') {
      if (b.cracks) b.cracks.forEach((c, i) => (c.visible = stage > i));
      if (b.woodMat) b.woodMat.color.setHex(b.kind === 'dirtwall' ? [0x6b4a2c, 0x5d4026, 0x4e3520, 0x3f2a19][stage] : [0x6b4a2a, 0x5d3f24, 0x4e331d, 0x3f2817][stage]);
    } else if (b.kind === 'rubble' && b.group) {
      const k = 1 - stage * 0.12; // pedras vão caindo, não esticando
      b.group.scale.set(k, k, k);
    }
    return stage;
  }

  // fragmentos do material no ponto do golpe (pool com teto, sem luz nova)
  blockerDebris(b, n, from = null) {
    if (!this.debris) return;
    const side = from ? Math.sign((from.x - b.x) * b.dx + (from.z - b.z) * b.dz) || 1 : 1;
    const lat = (this.R() - 0.5) * Math.min(b.half, 1.6);
    const x = b.x + b.dx * side * 0.25 + b.dz * lat;
    const z = b.z + b.dz * side * 0.25 - b.dx * lat;
    const y = b.y + (b.kind === 'leaf' ? 0.8 + this.R() * 0.9 : b.kind === 'twig' ? 0.45 : 0.7);
    if (b.kind === 'leaf') {
      this.debris.emit(x, y, z, 0x4d8a2a, Math.ceil(n * 0.6), 2.3, 1.7);
      this.debris.emit(x, y, z, 0x86b84a, Math.floor(n * 0.4), 2.0, 1.5);
    } else if (b.kind === 'twig') {
      this.debris.emit(x, y, z, 0x7a5636, Math.ceil(n * 0.6), 2.4, 1.8);
      this.debris.emit(x, y, z, 0xa87c4c, Math.floor(n * 0.4), 2.1, 1.6);
    } else {
      this.debris.emit(x, y, z, 0x8a6a4a, n, 2.2, 1.6);
    }
  }

  // tremida das barreiras atingidas (decai; qualidade baixa mantém o feedback)
  updateBlockerFx(dt) {
    if (!this.blockers) return;
    for (const b of this.blockers) {
      if (!b.group) continue;
      if (b.baseRotZ === undefined) { b.baseRotZ = b.group.rotation.z; b.baseX = b.group.position.x; b.baseZ = b.group.position.z; }
      if (b.shakeT > 0) {
        b.shakeT = Math.max(0, b.shakeT - dt);
        const k = (b.shakeT / 0.28) * (this.reduceFx() ? 0.35 : 1);
        b.group.rotation.z = b.baseRotZ + Math.sin(this.now * 68) * 0.055 * k;
        const off = Math.sin(this.now * 57) * 0.035 * k;
        b.group.position.x = b.baseX + b.dx * off;
        b.group.position.z = b.baseZ + b.dz * off;
        if (b.shakeT <= 0) { b.group.rotation.z = b.baseRotZ; b.group.position.x = b.baseX; b.group.position.z = b.baseZ; }
      }
    }
  }

  // monstro bate na barreira
  hitBlocker(m, b) {
    if (this.now < b.nextHit) return;
    b.nextHit = this.now + BREAK_CD;
    m.atkReady = Math.max(m.atkReady, this.now + BREAK_CD);
    b.hp -= m.type === 'lacraia' ? 2 : 1; // passiva Muitas patas
    this.swingAnim(m);
    b.shakeT = 0.28;
    this.applyBlockerWear(b);
    this.blockerDebris(b, b.hp > 0 ? 16 : 44, m); // pedacinhos a cada golpe; explosão ao quebrar
    if (this.near(b)) {
      if (b.kind === 'leaf') this.sfx.tearLeaf?.();
      else if (b.kind === 'twig') this.sfx.crackWood?.();
      else this.sfx.hit();
    }
    if (b.hp > 0) return;
    b.broken = true;
    b.group.visible = false;
    this.near(b) && this.sfx.hit();
    m.recoverUntil = this.now + 0.4;
    if (b.kind === 'dirtwall') { if (b.spot) b.spot.wall = null; this.v180Emit('wallBreak', b, { by: m }); }
  }

  // ---------- saídas (2), escotilha e desabamento ----------
  get exitOpen() { return this.exits.some((x) => x.open); }

  makeExits() {
    const top = TOP - 0.4;
    this.exits = this.map.exits.map(({ x, y, z }) => {
      const sky = new THREE.Mesh(new THREE.CircleGeometry(1.6, 24), new THREE.MeshBasicMaterial({ color: 0xdff0ff, fog: false }));
      sky.rotation.x = Math.PI / 2;
      sky.position.set(x, top, z);
      // tampão de terra: desce e encolhe enquanto as formigas cavam
      const plug = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 1 }));
      plug.scale.set(1.8, 1.0, 1.8);
      plug.position.set(x, y + 4.6, z);
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(1.0, 1.7, top - y, 20, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xfff4d0, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
      );
      shaft.position.set(x, (top + y) / 2, z);
      shaft.visible = false;
      const spot = new THREE.SpotLight(0xfff0d0, 0, 22, 0.55, 0.6, 1);
      spot.position.set(x, top - 0.5, z);
      spot.target.position.set(x, y, z);
      // brilho fraco no chão quando já dá para cavar
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.6, 32), new THREE.MeshBasicMaterial({ color: 0x58ffc8, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, y + 0.06, z);
      ring.visible = false;
      this.scene.add(sky, plug, shaft, spot, spot.target, ring);
      return { kind: 'exit', x, y, z, dig: 0, open: false, fx: { plug, shaft, spot, ring } };
    });
  }

  powerExits() {
    if (this.exitsPowered) return;
    this.exitsPowered = true;
    this.sfx.exit();
    // sem toast: o banner SAÍDAS LIBERADAS já diz (v2.1.8)
    for (const ex of this.exits) this.openExit(ex, true);
  }

  openExit(ex, silent = false) {
    ex.open = true;
    ex.fx.plug.visible = false;
    ex.fx.ring.visible = false;
    ex.fx.shaft.visible = true;
    ex.fx.spot.intensity = 60;
    if (!silent) { this.sfx.exit(); this.ui.toast('Saída aberta!', this.role === 'monster' ? 'bad' : 'good', 3); }
    if (this.collapseEnd === null) this.startCollapse(COLLAPSE_TIME, 'O formigueiro começou a desabar!');
  }

  nearestExit(e, open = false) {
    let best = null, bd = 1e9;
    for (const ex of this.exits) {
      if (open && !ex.open) continue;
      const d = hyp(ex, e) + Math.abs(ex.y - e.y) * 2;
      if (d < bd) { bd = d; best = ex; }
    }
    return best;
  }

  exitAt(e) {
    if (!this.exitsPowered) return null;
    return this.exits.find((ex) => !ex.open && hyp2(ex, e) < 2.3 && Math.abs(ex.y - e.y) < 1.5) || null;
  }

  makeHatch() {
    const map = this.map, h = map.hatch;
    let p = null;
    for (let r = 0; r < 4 && !p; r += 0.3)
      for (let k = 0; k < 10 && !p; k++) {
        const x = h.x + Math.cos(k * 0.63) * r, z = h.z + Math.sin(k * 0.63) * r;
        const y = map.floorNear(x, z, h.y + 0.5, 1, 2);
        if (y !== null && map.walkable(x, y, z, 0.6, true)) p = { x, y, z };
      }
    p = p || { ...h };
    const g = new THREE.Group();
    g.position.set(p.x, p.y + 0.03, p.z);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.75, 20), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    hole.rotation.x = -Math.PI / 2;
    const glow = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.0, 24), new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    glow.rotation.x = -Math.PI / 2;
    // tampa de casca (fechada até abrir)
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.0, 0.12, 20), new THREE.MeshStandardMaterial({ color: 0x5a3c22, roughness: 0.9 }));
    lid.position.y = 0.05;
    glow.visible = false;
    g.add(hole, glow, lid);
    this.scene.add(g);
    this.hatch = { kind: 'hatch', ...p, open: false, closed: false, reopenAt: 0, fx: { glow, lid } };
  }

  setHatch(open) {
    const h = this.hatch;
    if (h.open === open) return;
    h.open = open;
    h.fx.glow.visible = open;
    h.fx.lid.visible = !open;
    if (open) {
      this.sfx.hatch();
      this.juice.banner('ESCOTILHA ABERTA!', settings.colorblind ? '#2a7fff' : '#9fe8ff', this.role === 'monster' ? 'dá para fechar por 20 s (E)' : 'pule nela para escapar');
      // sem toast: banner ESCOTILHA ABERTA já diz (v2.1.8)
    }
  }

  closeHatch(m) {
    const h = this.hatch;
    if (!h.open) return;
    h.open = false;
    h.reopenAt = this.now + 20; // atrasa, nunca nega para sempre
    h.fx.glow.visible = false;
    h.fx.lid.visible = true;
    this.sfx.hatch();
    this.ui.toast('Escotilha fechada · 20 s', this.role === 'monster' ? 'good' : 'bad', 3);
    this.caption('[escotilha fechada por 20 s]');
    if (!this.exitsPowered) this.powerExits();
    this.startCollapse(COLLAPSE_TIME, 'O formigueiro vai desabar');
  }

  startCollapse(t, msg) {
    if (this.collapseEnd !== null) return;
    // aviso prévio claro antes de começar a contar
    this.collapseWarnUntil = this.now + 8;
    this.collapseEnd = this.collapseWarnUntil + t;
    this.collapseLen = t;
    this.collapseStarted = false;
    this.sfx.rumble(0.4);
    this.ui.toast(`${msg}: desabamento em 8 s, depois ${t} s para sair!`, 'bad', 5);
    this.caption('[aviso: desabamento em 8 s]');
  }

  updateEndgame(dt) {
    // partida longa demais: avisa 15 s antes de armar o desabamento
    if (this.collapseEnd === null && !this.lateWarned && this.now > LATE_COLLAPSE_AT - 15) {
      this.lateWarned = true;
      this.ui.toast('O formigueiro está cedendo: desabamento em breve!', 'bad', 4);
      this.caption('[aviso: o formigueiro está cedendo]');
    }
    if (this.collapseEnd === null && this.now > LATE_COLLAPSE_AT) {
      this.startCollapse(LATE_COLLAPSE_TIME, 'O formigueiro está cedendo');
      this.lateCollapse = true;
    }
    if (this.collapseEnd !== null && !this.collapseStarted && this.now >= this.collapseWarnUntil) {
      this.collapseStarted = true;
      this.juice.banner('DESABAMENTO!', settings.colorblind ? '#ff8c1a' : '#ff5a4a', `${this.collapseLen} s para sair`);
      this.sfx.rumble(0.7);
      this.caption('[desabamento começou]');
    }
    // escotilha: abre para a última formiga, no desabamento por tempo, ou reabre após fechar
    const left = this.ants.filter((a) => a.inGame);
    if (!this.hatch.open && this.now >= this.hatch.reopenAt && ((left.length === 1 && left[0].alive) || this.lateCollapse || this.hatch.reopenAt > 0)) this.setHatch(true);
    // fuga: encostou na saída liberada (ou escotilha), começa a animação de subida
    for (const a of this.ants) {
      if (!a.alive) continue;
      const ex = this.exits.find((x) => x.open && hyp(a, x) < ESCAPE_RADIUS + 0.4);
      const out = ex || (this.hatch.open && hyp(a, this.hatch) < HATCH_REACH ? this.hatch : null);
      if (!out) continue;
      a.state = 'escaping';
      a.escapeT = 0;
      a.escapeFrom = { x: a.x, y: a.y, z: a.z };
      a.escapeTo = { x: out.x, y: out.y, z: out.z };
      a.escapeYaw = a.yaw; // a câmera da cutscene fica travada nessa direção
      a.escapeBanner = false;
      a.speedNow = 0;
      this.bark(a, 'out');
      if (a === this.local) this.controls.stopSprint?.();
      this.releaseObjective(a);
    }
    for (const a of this.ants) if (a.state === 'escaping') this.updateEscape(a, dt);
    if (this.collapseRainUntil && this.now < this.collapseRainUntil) this.cavein.update(dt, 1, 20); // 0s: 20x ate tampar tudo
    if (this.collapseEnd === null || !isFinite(this.collapseEnd) || !this.collapseStarted) return;
    const left2 = this.collapseEnd - this.now;
    if (left2 > 0) this.cavein.update(dt, clamp(1 - left2 / this.collapseLen, 0, 1), left2 <= 15 ? 8 : 1); // últimos 15s: 8x pedra
    this.rumbleT -= dt;
    if (this.rumbleT <= 0) {
      this.rumbleT = 4 + this.R() * 5 * Math.max(left2 / this.collapseLen, 0.2);
      this.sfx.rumble(0.25 + 0.4 * (1 - left2 / this.collapseLen));
    }
    if (left2 > 0) return;
    // desabou: chuva de pedra na cabeca do player, tela apaga ate preto
    if (!this.collapseFxDone) {
      this.collapseFxDone = true;
      this.collapseRainUntil = this.now + 3;
      this.ui.fadeBlack?.(2.2);
      this.sfx.rumble(1);
    }
    // quem ainda está lá dentro fica soterrada
    const m = this.monster;
    for (const a of this.ants) {
      if (!a.inGame) continue;
      if (m.carrying === a) m.carrying = null;
      this.eliminate(a, a === this.local ? 'O formigueiro desabou em cima de você.' : `${a.name} ficou soterrada.`);
    }
    this.collapseEnd = Infinity;
  }

  // ---------- combate ----------
  // combo de animação (v1.3.0): golpes seguidos alternam o lado
  // (braço esquerdo -> direito -> ...); parar por 2,2 s reinicia o combo.
  swingAnim(m) {
    // v1.4.0 combo contínuo: esquerda -> direita -> finalizador -> esquerda...
    // Apertando/segurando sem parar o ciclo não quebra (janela de 1,2 s).
    m.atkCombo = this.now < (m.atkComboUntil || 0) ? ((m.atkCombo || 0) + 1) % 3 : 0;
    m.atkSide = m.atkCombo === 1 ? 1 : -1;
    m.atkComboUntil = this.now + 1.2;
    m.atkT = 0;
  }

  attack(m, buffered = false) {
    if (this.now < m.stunUntil || this.now < (m.sleepUntil || 0)) return;
    if (m.lungeT > 0) { if (!buffered) m.atkBufferUntil = this.now + ATK_BUFFER; return; }
    // v1.4.0 buffer de input: apertar durante o golpe/cooldown enfileira o
    // próximo (segurar o botão também repete — inp.attack fica true).
    if (this.now < m.atkReady) { if (!buffered) m.atkBufferUntil = this.now + ATK_BUFFER; return; }
    m.atkBufferUntil = 0;
    const blk = this.blockerAhead(m);
    if (blk) return this.hitBlocker(m, blk);
    const clod = this.clodAhead(m); // v1.8.0 quebrar torrão de propósito
    if (clod && !m.carrying) return this.hitClod(m, clod);
    // carregando: atacar larga a formiga no chão (caída)
    if (m.carrying) return this.dropCarried(m);
    this.swingAnim(m);
    this.near(m) && this.sfx.swing();
    const range = this.reach(m);
    // v1.5.0: atacar é SEMPRE corpo a corpo imediato — formiga meio longe
    // não arma antecipação nenhuma; o golpe sai na hora (acerto ou vazio).
    // Quem fecha distância é a investida (startLunge, recarga de 8 s).
    const best = this.swingTarget(m, range, 0.35);
    this.finishSwing(m, best);
    const push = best ? 3.2 : 2.6; // o corpo avança junto com o golpe
    m.slideVX = fwdX(m.yaw) * push;
    m.slideVZ = fwdZ(m.yaw) * push;
    if (m.camo) this.endCamo(m);
  }

  reach(m) {
    return m.def.range + (m.camo ? 0.4 : 0);
  }

  swingTarget(m, range, cone) {
    const fx = fwdX(m.yaw), fz = fwdZ(m.yaw);
    let best = null, bd = 1e9;
    for (const a of this.ants) {
      if (!a.alive || a.hidden) continue;
      const d = hyp(a, m);
      if (d > range + a.radius) continue;
      // colada no centro do monstro (point-blank) o cone nao faz sentido: acerta
      const dot = hyp2(a, m) < 0.6 ? 1 : ((a.x - m.x) * fx + (a.z - m.z) * fz) / hyp2(a, m);
      if (dot < cone || !this.map.sees(m, a)) continue;
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }

  finishSwing(m, a) {
    m.lungeT = 0;
    if (a) {
      this.damage(a, m);
      m.atkReady = this.now + (m.def.atkCd || HIT_CD); // ritmo por monstro
    } else {
      m.atkReady = this.now + (m.def.atkCd || HIT_CD) * 0.8;
    }
    // v1.4.0: sem recoverUntil travando o monstro a 0,4x — atacar andando/
    // correndo continua possível (leve redução só durante a animação).
  }

  // v1.5.0 investida: pulo IMEDIATO na direção da mira, recarga de 8 s.
  // Sem windup e sem parar: apertou, voou. A direção inicial dobra no máximo
  // ~15° para uma formiga visível num cone estreito (não é auto-mira: a
  // trajetória é reta e deslizar/mudar de direção desvia). aimError é o erro
  // humano do bot monstro. Dano = 1 golpe normal, no máximo uma formiga.
  startLunge(m, aimError = 0) {
    if (this.now < m.stunUntil || this.now < (m.sleepUntil || 0) || m.carrying) return false;
    if (m.lungeT > 0 || this.now < (m.lungeReady || 0)) return false;
    let yaw = m.yaw;
    let bestDiff = 0.38; // cone estreito (~22°) p/ ajuda de mira inicial
    for (const a of this.ants) {
      if (!a.alive || a.hidden || Math.abs(a.y - m.y) > 1.6) continue;
      const d = hyp(a, m);
      if (d > 7.5 || !this.map.sees(m, a)) continue;
      const diff = angDiff(m.yaw, yawTo(a.x - m.x, a.z - m.z));
      if (Math.abs(diff) < bestDiff) { bestDiff = Math.abs(diff); yaw = m.yaw + diff * 0.65; }
    }
    yaw += aimError;
    m.lungeDX = fwdX(yaw);
    m.lungeDZ = fwdZ(yaw);
    m.lungeT = m.lungeDur = LUNGE_TIME;
    m.lungeReady = this.now + LUNGE_CD * this.cdScale();
    m.dashT = 0; // investida manda no corpo (não mistura com salto da espécie)
    m.atkReady = Math.max(m.atkReady, this.now + LUNGE_TIME); // comba ao pousar
    this.swingAnim(m);
    if (m.camo) { m.camoStrike = true; this.endCamo(m); } // assinatura louva: sair da camuflagem derruba
    if (this.near(m)) this.sfx.lungeJump?.();
    if (this.role === 'ant' && this.local.alive && hyp(this.local, m) < 10)
      this.caption('[monstro pulou]', Math.atan2(m.x - this.local.x, m.z - this.local.z) - this.local.yaw);
    return true;
  }

  // fim da investida (pouso, acerto ou parede): freio curto, sem ficar plantado
  endLunge(m, hit = null) {
    if (m.lungeT <= 0 && !hit) return;
    if (!hit) m.camoStrike = false;
    m.lungeT = 0;
    m.lift = 0;
    m.slideVX = m.lungeDX * LUNGE_SPEED * 0.22;
    m.slideVZ = m.lungeDZ * LUNGE_SPEED * 0.22;
    m.recoverUntil = Math.max(m.recoverUntil, this.now + LUNGE_RECOVER);
    m.atkReady = Math.max(m.atkReady, this.now + 0.22);
    if (hit) this.damage(hit, m);
    if (this.near(m)) this.sfx.landThud?.();
    if (m === this.local && !this.reduceFx()) this.shakeUntil = this.now + 0.16;
  }

  // pegadas vermelhas (só o monstro jogador vê)
  footprint(a) {
    if (!this.tracks) {
      const geo = new THREE.CircleGeometry(0.09, 8);
      geo.rotateX(-Math.PI / 2);
      geo.scale(1, 1, 1.6);
      this.tracks = [];
      const glow = glowTexture();
      for (let i = 0; i < 240; i++) {
        const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: settings.colorblind ? 0x2a7fff : 0xff2a1a, transparent: true, opacity: 0, depthWrite: false, fog: false }));
        mesh.visible = false;
        mesh.renderOrder = 5;
        this.scene.add(mesh);
        // cheiro: fumacinha que sobe da pegada
        const puff = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xff5a2a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
        puff.visible = false;
        puff.renderOrder = 6;
        this.scene.add(puff);
        this.tracks.push({ mesh, puff, t: -1e9 });
      }
      this.trackI = 0;
    }
    const tr = this.tracks[this.trackI++ % this.tracks.length];
    a.stepSide = -(a.stepSide || 1);
    const rx = -fwdZ(a.yaw), rz = fwdX(a.yaw);
    tr.mesh.position.set(a.x + rx * 0.1 * a.stepSide, a.y + 0.04, a.z + rz * 0.1 * a.stepSide);
    tr.mesh.rotation.y = a.yaw;
    tr.puff.position.copy(tr.mesh.position);
    tr.y0 = tr.mesh.position.y;
    tr.wob = this.R() * 6;
    tr.t = this.now;
    tr.run = a.running;
  }

  damage(a, m) {
    if (this.now < a.safeUntil || !a.alive) return;
    if (a.slideT > 0) {
      // deslizar só salva se sair do cone: deslizando para longe e já fora do alcance curto
      const away = (fwdX(a.slideYaw) * (a.x - m.x) + fwdZ(a.slideYaw) * (a.z - m.z)) / Math.max(hyp2(a, m), 0.01);
      if (away > 0.5 && hyp(a, m) > this.reach(m) * 0.75) {
        a.safeUntil = this.now + 0.4; m.camoStrike = false;
        this.pts(a, 'sob', 250, 'Desvio!');
        this.ui.toast(a === this.local ? 'Desviou deslizando!' : `${a.name} desviou`, a === this.local ? 'good' : '', 1.5);
        return;
      }
      // senão o golpe pega mesmo deslizando
    }
    if (a === this.local) this.ui.hitFrom(Math.atan2(m.x - a.x, m.z - a.z) - a.yaw);
    a.safeUntil = this.now + Math.min(HIT_SAFE, (m.def.atkCd || HIT_CD) * 0.8); // protecao menor que o ritmo do monstro
    // v1.4.0: empurrão p/ fora do cone; finalizador empurra mais. É a janela
    // de fuga que compensa o combo rápido.
    const kb = (m.atkCombo >= 2 ? HIT_KNOCKBACK + 1 : HIT_KNOCKBACK) / Math.max(hyp2(a, m), 0.01);
    a.slideVX = (a.x - m.x) * kb;
    a.slideVZ = (a.z - m.z) * kb;
    if (this.now < a.shieldUntil) {
      a.shieldUntil = 0; m.camoStrike = false;
      this.pts(a, 'sob', 150, 'Escudo segurou');
      a.boostUntil = this.now + ANT.hurtBoostTime;
      if (this.near(a)) this.sfx.hit();
      this.ui.toast(a === this.local ? 'O escudo te protegeu! Corra!' : `${a.name} aguentou o golpe`, a === this.local ? 'good' : '');
      return;
    }
    a.hp -= (ANT.hp / (m.def.hits || ANT.hp)) * (this.fury ? 2 : 1); // furia: 2x dano // golpes p/ derrubar por monstro (louva 6, escorpiao 1)
    if (m.type === 'louva' && (m.camo || m.camoStrike)) { a.hp = 0; m.camoStrike = false; this.ui.toast(a === this.local ? 'Emboscada do louva-a-deus!' : 'O louva-a-deus derrubou da camuflagem!', a === this.local ? 'bad' : ''); } // assinatura: golpe invisivel = derruba direto
    if (a === this.local && !this.reduceFx()) this.ui.flash();
    this.pts(m, 'bru', 200, 'Golpe certeiro');
    this.burst.emit(a.x, a.y + 0.4, a.z, settings.colorblind ? 0xff8c1a : 0xff4a2a, 36, 4, 3);
    if (m === this.local) this.ui.hitMark();
    if (m.type === 'lacraia' && this.now < m.venomUntil) {
      a.poisonUntil = this.now + 20;
      this.reveal(a, 1, 'veneno da lacraia'); // depois revela só de vez em quando (simulação)
      if (a === this.local) this.ui.toast('Envenenada! Sem cura por 20 s', 'bad', 3);
    }
    if (this.near(a)) this.sfx.hit();
    if (a.hp <= 1e-9) return this.knockDown(a, m); // 1e-9: residuo de float (4-3x4/3) nao exige golpe extra
    a.state = 'hurt';
    a.heal = 0;
    a.boostUntil = this.now + ANT.hurtBoostTime;
    a.stamina = Math.max(a.stamina, 1.5);
    a.exhausted = false;
    if (a.ctrl) { a.ctrl.flee = 4; a.ctrl.repath = 0; }
    if (a !== this.local) this.ui.toast(`${a.name} foi ferida`); // ferida própria: HUD/flash já diz (v2.1.8)
  }

  // perseguição rende pontos aos dois lados
  chasePoints(dt) {
    const L = this.local, m = this.monster;
    let on = false;
    if (L === m) on = this.ants.some((a) => a.alive && !a.hidden && hyp(a, m) < 12 && this.map.sees(m, a));
    else on = L.alive && !L.hidden && hyp(L, m) < 12 && this.map.sees(m, L);
    // a perseguição só "acaba" depois de 4 s sem ver
    if (!on) { this.lostT = (this.lostT || 0) + dt; if (this.lostT > 4) this.inChase = false; return; }
    this.lostT = 0;
    if (!this.inChase) { this.inChase = true; this.chaseT = 0; }
    this.chaseT = (this.chaseT || 0) + dt;
    if (this.chaseT >= 6) { this.chaseT = 0; this.pts(L, L === m ? 'dev' : 'cor', L === m ? 80 : 120, L === m ? 'Pressão' : 'Fugindo do monstro'); }
  }

  // pontos contam em silêncio para o fim de partida: sem pop na tela, sem bônus de sequência
  pts(e, cat, n, text) {
    if (!e) return;
    // placar de cada um (cards do fim) e contadores
    e.score = (e.score || 0) + n;
    if (text === 'Ovo na rainha') e.eggsIn = (e.eggsIn || 0) + 1;
    if (cat === 'alt') e.saves = (e.saves || 0) + 1;
    if (e === this.local) {
      const t = String(text || '');
      const line = t === 'Ovo pego' ? 'pegou um ovo' : t === 'Ovo na rainha' ? 'entregou um ovo à rainha'
        : /^(Salvou|Libertou|Curou) /.test(t) ? t[0].toLowerCase() + t.slice(1)
        : t === 'ESCAPOU!' ? 'escapou pra superfície' : t === 'Graveto na cabeça!' ? 'acertou um graveto no monstro'
        : /^Derrubou /.test(t) ? 'agarrou ' + t.slice(9) : t === 'Enterrou!' ? 'enterrou uma formiga na parede' : t === 'Eliminada!' ? 'eliminou uma formiga' : null;
      if (line) this.addStory(line, t === 'ESCAPOU!' ? 'good' : '');
    }
    if (e !== this.local || !this.juice) return;
    if (this.juice.cats[cat] === undefined) return;
    this.juice.cats[cat] += n;
    this.juice.total += n;
  }

  addStory(text, kind = '') {
    this.story.push({ t: this.now, text, kind });
    if (this.story.length > 40) this.story.shift();
  }

  // foto do quadro atual (reduzida) para a tela de fim
  takeSnap() {
    this.snapAt = null;
    try {
      const src = this.renderer.domElement;
      if (!src || !src.width || typeof document === 'undefined') return;
      const c = document.createElement('canvas');
      c.width = 560; c.height = Math.round(560 * src.height / src.width);
      c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
      this.snap = c.toDataURL('image/jpeg', 0.82);
    } catch {}
  }

  // aviso para as formigas com a direção e a distância de quem precisa de ajuda
  teamAlert(a, text) {
    a.alertUntil = this.now + 10;
    if (this.role !== 'ant' || a === this.local) return false;
    const v = this.viewer();
    const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
    const rel = angDiff(v.yaw, yawTo(a.x - v.x, a.z - v.z));
    const i = (Math.round(-rel / (Math.PI / 4)) + 16) % 8;
    this.ui.toast(`${text} ${ARROWS[i]} ${distLabel(hyp(a, v))}`, 'bad', 4);
    return true;
  }

  // v1.6.0: o golpe que derrubaria AGARRA DIRETO (pedido do Mateus): sem
  // fase caída esperando no chão — vai direto para as garras e o monstro já
  // leva para enterrar. Exceção: monstro já carregando outra -> cai caída
  // (migalhas/cogumelo/resgate continuam valendo para essa).
  knockDown(a, m = this.monster) {
    this.bark(a, 'down');
    this.pts(this.monster, 'caca', 400, `Derrubou ${a.name}`);
    this.burst.emit(a.x, a.y + 0.4, a.z, 0xffd34d, 50, 5, 4);
    this.dropEgg(a);
    this.releaseObjective(a);
    a.rescue = 0;
    a.heal = 0;
    a.fungusProg = 0;
    for (const egg of this.eggs) if (egg.claim === a) egg.claim = null;
    if (m && !m.carrying) return this.grabAnt(a, m, true);
    a.state = 'down';
    a.downT = 0;
    if (a === this.local) {
      this.addStory('foi derrubada', 'bad');
      this.sfx.capture(1); // v2.2.1: o som de captura toca na hora que ela cai
      this.jumpscare(false, true);
      this.controls.stopSprint?.();
      this.ui.toast('Você caiu! Siga as migalhas', 'bad', 3.5);
    } else {
      if (this.role === 'monster') this.sfx.sting();
      else this.soundAt(a, () => this.sfx.antScream());
      if (!this.teamAlert(a, `${a.name} caiu!`)) this.ui.toast(`${a.name} caiu! Carregue até uma parede marcada.`, 'good', 3.5);
    }
  }

  // agarrão (direto no golpe ou pegando uma caída): som de captura do Mateus
  // + jumpscare na câmera da formiga jogadora capturada.
  grabAnt(a, m, direct = false) {
    m.carrying = a;
    
    a.state = 'carried';
    a.struggle = 0;
    a.struggleRate = STRUGGLE_BOT_RATE[0] + this.R() * (STRUGGLE_BOT_RATE[1] - STRUGGLE_BOT_RATE[0]);
    a.carryLookYaw = 0; // olhar a partir do rosto do monstro (v1.7.0)
    a.carryLookPitch = 0;
    a.rescue = 0;
    a.slideVX = a.slideVZ = 0;
    if (m.camo) this.endCamo(m);
    this.lastCapture = { ant: a, at: this.now, direct };
    this.bark(a, 'grabbed');
    if (a === this.local) {
      this.addStory(`agarrada ${this.monsterOf()}`, 'bad');
      this.snapAt = this.now + 0.45; // dá tempo da câmera virar pro rosto do monstro
      // v2.2.1: som de captura só pra ela e só quando CAI (agarrão direto);
      // pegar de novo uma que já estava caída não toca nada
      if (direct) { this.sfx.capture(1); this.jumpscare(true); }
      this.controls.stopSprint?.();
    }
    if (!this.teamAlert(a, `${a.name} foi capturada!`))
      if (a !== this.local) this.ui.toast(m === this.local ? `Carregando ${a.name}. Leve até uma parede marcada.` : `${a.name} foi agarrada!`, m === this.local ? 'good' : 'bad', 3);
  }

  // monstro aperta "interagir": pegar formiga caída ou enterrar na parede
  monsterAct(m) {
    if (this.now < m.actReady) return;
    if (!m.carrying) {
      let best = null, bd = RESCUE_REACH;
      for (const a of this.ants) {
        if (a.state !== 'down') continue;
        const d = hyp(a, m);
        if (d < bd) { bd = d; best = a; }
      }
      if (!best) {
        if (this.hatch.open && hyp(this.hatch, m) < 2.2) return this.closeHatch(m);
        const h = this.hideNear(m);
        if (h && hyp(h, m) < 2.2) this.searchHide(m, h);
        return;
      }
      m.actReady = this.now + 0.6;
      this.grabAnt(best, m, false);
      return;
    }
    if (m.burying) return;
    const s = this.nearestFreeSpot(m, RESCUE_REACH + 0.6);
    if (!s) return;
    // v2.2.1: o monstro ENFIA a formiga no casulo (BURY_ANIM s) em vez de teleportar;
    // nesse tempo ela ainda pode se debater e se soltar
    m.burying = { s, t0: this.now, a: m.carrying, pushes: 0 };
    m.yaw = yawTo(s.x - m.x, s.z - m.z);
    s.mound.visible = true; s.pit.visible = false; s.mound.scale.setScalar(0.05);
    m.actReady = this.now + BURY_ANIM;
  }

  // v2.2.1: animação de botar no casulo; termina enterrando de verdade
  updateBurying(m) {
    const b = m.burying;
    if (!b) return;
    const s = b.s;
    if (m.carrying !== b.a) { // soltaram ela no meio: desfaz o casulo começado
      m.burying = null;
      if (!s.ant) { s.mound.visible = false; s.pit.visible = true; }
      s.mound.scale.setScalar(1);
      return;
    }
    const k = Math.min(1, (this.now - b.t0) / BURY_ANIM);
    const e = k * k * (3 - 2 * k);
    const mx = m.x + fwdX(m.yaw) * (m.radius + 0.15), mz = m.z + fwdZ(m.yaw) * (m.radius + 0.15), my = m.y + m.eye * 0.55;
    const tx = s.x + s.nx * 0.35, tz = s.z + s.nz * 0.35, ty = s.y + 0.35;
    const a = b.a;
    a.x = mx + (tx - mx) * e; a.z = mz + (tz - mz) * e; a.y = my + (ty - my) * e;
    s.mound.scale.setScalar(0.05 + 0.95 * Math.max(0, (k - 0.25) / 0.75));
    // duas empurradas com a boca/garras + terra voando
    const want = k < 0.15 ? 0 : k < 0.55 ? 1 : 2;
    if (want > b.pushes) {
      b.pushes = want;
      m.atkT = 0; m.atkSide = want === 1 ? -1 : 1;
      this.burst.emit(tx, ty, tz, 0x8a6a48, 22, 2.5, 2);
      this.near(m) && this.sfx.thud?.();
    }
    if (k >= 1) {
      m.burying = null;
      s.mound.scale.setScalar(1);
      this.bury(a, s);
      m.carrying = null;
      m.actReady = this.now + 0.6;
      m.recoverUntil = this.now + 0.6;
    }
  }

  bury(a, s) {
    a.burials++;
    if (a.burials >= MAX_BURIALS) return this.eliminate(a, `${a.name} foi enterrada pela ${a.burials}ª vez e não voltou.`);
    a.state = 'buried';
    a.carryLookYaw = a.carryLookPitch = 0;
    a.spot = s;
    a.buryT = BURY_TIME;
    a.rescue = 0;
    a.x = s.x; a.y = s.y; a.z = s.z;
    a.yaw = yawTo(s.nx, s.nz);
    a.pitch = 0;
    s.ant = a;
    s.mound.visible = true;
    s.pit.visible = false;
    this.near(a) && this.sfx.sting();
    this.pts(this.monster, 'sac', 500, 'Enterrou!');
    if (!this.teamAlert(a, `${a.name} foi enterrada! ${BURY_TIME} s`) && a !== this.local) this.ui.toast(
      this.role === 'monster' ? `${a.name} enterrada!` : `${a.name} foi enterrada! ${BURY_TIME} s para desenterrar.`,
      this.role === 'monster' ? 'good' : 'bad', 4,
    );
  }

  unbury(a, by) {
    const clutch = a.buryT < 5;
    const s = a.spot;
    s.ant = null;
    s.mound.visible = false;
    s.pit.visible = true;
    a.spot = null;
    a.x = s.stand.x; a.y = s.stand.y; a.z = s.stand.z;
    this.standUp(a, by);
    if (clutch) this.heroMoment(by, a, 'desenterrou {a} no último segundo!');
    a.shieldUntil = this.now + SHIELD_TIME;
    if (a === this.local) this.ui.toast(`Escudo pós-resgate: aguenta 1 golpe por ${SHIELD_TIME} s`, 'good', 3);
  }

  standUp(a, by, msg = null) {
    if (by && by !== a) { if (a.ctrl) this.bark(a, 'thanks'); else if (by.ctrl) this.bark(by, 'saved'); }
    a.state = 'hurt';
    a.hp = Math.ceil(ANT.hp / 2); // levantada: metade da vida
    a.rescue = 0;
    a.heal = 0;
    a.air = false;
    a.safeUntil = this.now + 1;
    a.shieldUntil = this.now + SHIELD_TIME; // escudo pós-resgate
    a.boostUntil = this.now + ANT.hurtBoostTime;
    a.stamina = ANT.stamina;
    a.exhausted = false;
    if (by === this.local) this.sfx.collect();
    if (by && by !== a) this.pts(by, 'alt', 400, `Salvou ${a.name}`);
    this.burst.emit(a.x, a.y + 0.4, a.z, 0x58ffc8, 40, 3, 4);
    this.ui.toast(msg || (by ? `${by.name === 'Você' ? 'Você salvou' : by.name + ' salvou'} ${a === this.local ? 'você' : a.name}!` : `${a === this.local ? 'Você se soltou' : a.name + ' se soltou'}!`), this.role === 'monster' ? 'bad' : 'good');
  }

  // v1.4.0: caída canalizou nos cogumelos e levanta sozinha (ferida, vigor
  // cheio, mesmo escudo pós-resgate). O tufo descansa FUNGUS_COOLDOWN.
  reviveFungus(a, spot) {
    spot.cooldownUntil = this.now + FUNGUS_COOLDOWN;
    a.fungusProg = 0;
    this.standUp(a, null, a === this.local ? 'Os cogumelos te levantaram! Corre!' : `${a.name} se levantou nos cogumelos!`);
    if (a === this.local) this.sfx.collect();
  }

  heal(a, by) {
    if (this.now < a.poisonUntil) {
      a.heal = 0;
      if (a === this.local || by === this.local) this.ui.toast('Envenenada: não dá para curar ainda', 'bad', 2);
      return;
    }
    a.state = 'ok';
    a.hp = ANT.hp;
    a.heal = 0;
    if (by && by !== a) this.pts(by, 'alt', 250, `Curou ${a.name}`);
    if (a === this.local || by === this.local) this.sfx.collect();
    this.ui.toast(by && by !== a ? `${by.name === 'Você' ? 'Você curou' : by.name + ' curou'} ${a === this.local ? 'você' : a.name}` : a === this.local ? 'Você se curou nos fungos' : `${a.name} se curou`, this.role === 'monster' ? '' : 'good');
  }

  eliminate(a, msg) {
    this.dropEgg(a);
    a.state = 'caught';
    a.caughtAt = this.now;
    if (a === this.local) this.addStory(`virou presa ${this.monsterOf()}`, 'bad');
    a.model.root.visible = false;
    const s = a.spot;
    if (s) { s.ant = null; s.mound.visible = false; s.pit.visible = true; }
    const c = makeCocoon();
    if (s) {
      c.position.set(s.x + s.nx * 0.35, s.y, s.z + s.nz * 0.35);
      c.rotation.y = Math.atan2(s.nx, s.nz) + Math.PI / 2;
    } else {
      c.position.set(a.x, a.y, a.z);
      c.rotation.y = a.yaw;
    }
    this.scene.add(c);
    a.spot = null;
    if (a === this.local) this.sfx.caught();
    else this.sfx.sting();
    this.pts(this.monster, 'sac', 700, 'Eliminada!');
    const standing = this.ants.filter((x) => x.inGame).length;
    if (standing === 1 && !(this.role === 'ant' && this.local.inGame)) this.juice.banner('ÚLTIMA FORMIGA!', settings.colorblind ? '#ff8c1a' : '#ff5a4a', 'a escotilha vai abrir');
    this.releaseObjective(a);
    this.ui.toast(msg || (a === this.local ? 'Você foi eliminada. Assistindo as outras...' : `${a.name} foi eliminada!`), this.role === 'monster' ? 'good' : 'bad', 4);
  }

  ability(m) {
    if (m.carrying || m.lungeT > 0) return;
    if (this.now < m.abilityReady) {
      if (m.type === 'louva' && m.camo) this.endCamo(m);
      return;
    }
    const cd = m.def.ability.cd * this.cdScale(), fx = fwdX(m.yaw), fz = fwdZ(m.yaw);
    if (m.type === 'aranha') {
      // v2.2 #13: o botão arma a ARMADILHA (a teia de chão virou passiva, dropWeb)
      this.webtrap.place(m);
      this.near(m) && this.sfx.web();
      m.abilityReady = this.now + cd;
    } else if (m.type === 'louva') {
      m.camo = true;
      m.camoUntil = this.now + 12;
      m.abilityReady = this.now + 0.6;
      if (m === this.local) this.sfx.camo();
    } else if (m.type === 'sapo') {
      m.tongueT = 0;
      this.near(m) && this.sfx.tongue();
      let best = null, ba = 1e9;
      for (const a of this.ants) {
        if (!a.alive || a.hidden) continue;
        const vx = a.x - m.x, vz = a.z - m.z;
        const along = vx * fx + vz * fz, perp = Math.abs(vx * fz - vz * fx);
        if (along < 0.4 || along > 13 || perp > 0.8 || Math.abs(a.y - m.y) > 1.5) continue; // assinatura sapo: lingua de 13 m
        if (!this.map.sees(m, a) || along >= ba) continue;
        ba = along; best = a;
      }
      m.tongueLen = best ? ba : 13;
      if (best) {
        // assinatura sapo: puxa ate a boca JA AGARRANDO (escudo pos-resgate salva)
        if (this.now < best.shieldUntil) { best.shieldUntil = 0; this.ui.toast(best === this.local ? 'O escudo te salvou da lingua!' : 'O escudo salvou da lingua', 'good', 2); }
        else if (!m.carrying) { best.x = m.x + fx * 1.2; best.z = m.z + fz * 1.2; best.y = m.y; this.knockDown(best, m); }
        else this.damage(best, m);
        m.recoverUntil = this.now + 1.2;
      }
      m.abilityReady = this.now + cd;
    } else if (m.type === 'lacraia') {
      m.burrowUntil = this.now + 8; m.camo = true; m.camoUntil = m.burrowUntil; // #13: emboscada no buraco, perde o Atropelo
      this.near(m) && this.sfx.camo();
      m.abilityReady = this.now + cd;
    } else if (m.type === 'vespa') {
      this.near(m) && this.sfx.sting2();
      const t = this.lineTarget(m, 7, 0.6);
      this.swingAnim(m);
      if (t) { this.damage(t, m); m.recoverUntil = this.now + 0.8; }
      m.abilityReady = this.now + cd;
    } else if (m.type === 'escorpiao') {
      // v2.2 #13 (ordem do Mateus): o ferrão vem DE TRÁS, por cima do corpo, e
      // crava no chão à frente: dano em ÁREA. Anel vermelho avisa onde vai cair.
      this.startSting(m);
      m.abilityReady = this.now + cd;
    } else if (m.type === 'leao') {
      this.antlion.dig(m);
      m.abilityReady = this.now + cd;
    } else if (m.type === 'grilo') {
      m.dashT = m.dashDur = 0.55;
      m.dashLift = 0.9;
      m.dashVX = fx * 14;
      m.dashVZ = fz * 14;
      this.near(m) && this.sfx.jump();
      m.abilityReady = this.now + cd;
    }
  }

  // susto: a câmera vira para a cara do monstro. Na captura (v1.6.0) quem
  // grita é o som do Mateus; dura 1,5 s (1,2 s com reduzir efeitos, que
  // também corta a tremida mas mantém a virada de câmera).
  jumpscare(capture = false, quiet = false) {
    if (!capture && !quiet) { this.sfx.scream(); this.caption('[grito]'); }
    this.scareDur = capture ? (this.reduceFx() ? 1.2 : 1.5) : 0.75;
    this.scareUntil = this.now + this.scareDur;
    this.captureScare = capture;
    if (!this.reduceFx()) this.ui.scare();
  }

  // passivas
  stunImmune(m, twig) { return this.now < m.armorUntil || (twig && m.type === 'vespa'); }

  // v2.1.1: trajetória da pedrinha (reta pra onde olha, leve arco), parando na
  // parede ou no monstro. Puro: devolve { from, to, land, hit, dist }.
  throwPath(a) {
    const m = this.monster, STEP = 0.3, MAX = 14;
    const cp = Math.cos(a.pitch), dx = fwdX(a.yaw) * cp, dy = Math.sin(a.pitch) + 0.1, dz = fwdZ(a.yaw) * cp;
    const from = { x: a.x, y: a.y + a.eye, z: a.z };
    let x = from.x, y = from.y, z = from.z, d = 0, hit = null;
    const mr = m ? (m.def?.radius || 0.5) + 0.4 : 0;
    for (; d < MAX; d += STEP) {
      const nx = x + dx * STEP, ny = y + dy * STEP - d * 0.012, nz = z + dz * STEP;
      if (this.map.field(nx, ny, nz) < 0.05) break;
      x = nx; y = ny; z = nz;
      if (m && m.alive !== false && Math.hypot(x - m.x, z - m.z) < mr && Math.abs(y - (m.y + 0.7)) < 1.2) { hit = m; break; }
    }
    const f = this.map.floorNear(x, z, y, 0.5, 20);
    return { from, to: { x, y, z }, land: { x, y: f ?? y, z }, hit, dist: d };
  }

  throwStone(p, by) {
    const STUN = 3, SPEED = 22, dur = Math.max(0.08, p.dist / SPEED);
    let mesh = null;
    if (this.scene && THREE.Mesh) {
      mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11), new THREE.MeshStandardMaterial({ color: ITEMS.pedra.color, roughness: 0.8 }));
      mesh.position.set(p.from.x, p.from.y - 0.15, p.from.z);
      this.scene.add(mesh);
    }
    (this.stones ||= []).push({ p, by, mesh, t0: this.now, dur, STUN });
  }

  updateStones() {
    if (!this.stones?.length) return;
    for (let i = this.stones.length - 1; i >= 0; i--) {
      const s = this.stones[i], k = Math.min(1, (this.now - s.t0) / s.dur);
      if (s.mesh) {
        const { from, to } = s.p;
        s.mesh.position.set(from.x + (to.x - from.x) * k, from.y - 0.15 + (to.y - from.y + 0.15) * k, from.z + (to.z - from.z) * k);
        s.mesh.rotation.x += 0.4; s.mesh.rotation.y += 0.3;
      }
      if (k < 1) continue;
      this.stones.splice(i, 1);
      if (s.mesh) { this.scene.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.material.dispose(); }
      const m = s.p.hit;
      if (m && m === this.monster && m.alive !== false && !this.netClient) {
        const ok = this.stunMonster(m, s.STUN, 'pedra', s.by);
        this.sfx.thud();
        if (ok && s.by === this.local) this.ui.toast('Acertou! Monstro tonto', 'good', 1.5);
      } else if (this.near(s.p.land)) this.sfx.clack();
    }
  }

  // v1.8 (contrato com o Muse): ponto único pra atordoar o monstro por coisa que
  // cai/acerta (torrão, graveto...). Respeita imunidade, solta quem ele carrega e
  // dispara o feedback. Retorna true se atordoou. O torrão só chama isto.
  stunMonster(m, secs, cause = 'torrao', by = null) {
    if (!m || this.stunImmune(m, cause !== 'esporo')) {
      if (m === this.local) this.ui.toast(m.type === 'vespa' ? 'Voou por cima!' : 'A couraça aguentou', 'good', 1.5);
      return false;
    }
    m.stunUntil = Math.max(m.stunUntil || 0, this.now + secs);
    if (m.camo) this.endCamo(m);
    if (m.lungeT > 0) { m.lungeT = 0; m.lift = 0; }
    if (m.carrying) { const c = m.carrying; this.dropFree(c); m.recoverUntil = m.stunUntil; }
    if (by && by.kind === 'ant') this.pts(by, 'cor', 350, cause === 'torrao' ? 'Torrão na cabeça!' : 'Monstro atordoado!');
    // consenso Claude+Muse: derrubar torrão faz barulho -> revela quem derrubou por 1 s
    if (cause === 'torrao' && by && by.kind === 'ant') this.reveal(by, 1, 'derrubou o torrão');
    this.stunFx(m, by, secs);
    return true;
  }

  // v1.8: momento de herói — resgate no último segundo. Hit-stop curto, faixa
  // grande, ponto extra e marca pro card do fim (a.clutch).
  heroMoment(by, a, how) {
    if (!by || by.kind !== 'ant') return;
    by.clutch = (by.clutch || 0) + 1;
    this.pts(by, 'alt', 400, 'Salvou no último segundo!');
    this.hitStopUntil = performance.now() + 90;
    const mine = by === this.local, saved = a === this.local;
    if (this.role === 'ant') {
      this.juice.banner('SALVOU!', settings.colorblind ? '#ff8c1a' : '#58ffc8', `${mine ? 'Você' : by.name} ${how.replace('{a}', saved ? 'você' : a.name)}`);
      if (!saved || !mine) this.sfx.collect();
    }
    this.burst.emit(a.x, a.y + 0.6, a.z, 0x58ffc8, 70, 4, 5);
    if (!mine) this.bark(by, 'saved');
  }

  // feedback de monstro atordoado: estrelas na cabeça, baque, tremida e "ATORDOADO!"
  stunFx(m, by, secs) {
    const h = m.def?.eye || 1;
    this.burst.emit(m.x, m.y + h + 0.3, m.z, 0xffe14d, 36, 2.2, 2.8);
    this.burst.emit(m.x, m.y + h + 0.3, m.z, 0xc9a070, 24, 3.5, 1.5);
    if (this.near(m)) { this.sfx.hit(); this.sfx.stunRing?.(); }
    const seen = this.role === 'monster' || hyp(m, this.local) < 22;
    if (!this.reduceFx() && hyp(m, this.local) < 14) this.shakeUntil = this.now + 0.22;
    if (seen) this.ui.stunPop?.(this.role === 'monster' ? 'TONTO!' : 'ATORDOADO!', secs, by === this.local);
    if (by && by !== this.local) this.bark(by, 'stun');
  }

  // formiga mais perto numa linha reta à frente (ferroada, ferrão)
  lineTarget(m, len, width) {
    const fx = fwdX(m.yaw), fz = fwdZ(m.yaw);
    let best = null, ba = 1e9;
    for (const a of this.ants) {
      if (!a.alive || a.hidden) continue;
      const vx = a.x - m.x, vz = a.z - m.z;
      const along = vx * fx + vz * fz, perp = Math.abs(vx * fz - vz * fx);
      // point-blank (<0,6 m) tambem conta: o ferrao/lingua nao erra quem esta colado
      if ((along < 0.2 && Math.hypot(vx, vz) > 0.6) || along > len || perp > width || Math.abs(a.y - m.y) > 1.6) continue;
      if (!this.map.sees(m, a) || along >= ba) continue;
      ba = along; best = a;
    }
    return best;
  }

  struggleNeed() { return this.monster.type === 'sapo' ? 36 : STRUGGLE_PRESSES; }
  terrorRadius() { return TERROR_RADIUS * (this.monster.type === 'louva' ? 0.55 : 1); }
  // grilo sente formigas perto mesmo através das paredes
  senses(m, a) { return m.type === 'grilo' && hyp(m, a) < 4.5; }

  // segunda habilidade (R / botão Hab. 2)
  ability2(m) {
    if (this.now < m.ability2Ready || m.lungeT > 0 || (m.carrying && m.type !== 'escorpiao')) return;
    const d = m.def.ability2;
    m.ability2Ready = this.now + d.cd * this.cdScale();
    const fx = fwdX(m.yaw), fz = fwdZ(m.yaw);
    const youAnt = this.role === 'ant' && this.local.alive;
    if (m.type === 'aranha') {
      let n = 0;
      for (const a of this.ants) if (a.alive && !a.hidden) { this.reveal(a, 3, 'vibração da aranha'); n++; } // assinatura aranha: sente o mapa TODO
      this.sfx.vibrate();
      if (m === this.local) this.ui.toast(n ? `Sentiu ${n} formiga${n > 1 ? 's' : ''} pelos fios` : 'Nada nos fios...', n ? 'good' : '', 2);
    } else if (m.type === 'louva') {
      // Emboscada (v1.5.0): o antigo "Bote" virou a investida de todos;
      // a habilidade 2 do louva some com ele e recarrega o pulo na hora.
      m.camo = true;
      m.camoUntil = this.now + 8;
      m.lungeReady = this.now;
      this.near(m) && this.sfx.camo();
      if (m === this.local) this.ui.toast('Emboscada pronta', 'good', 1.5);
    } else if (m.type === 'sapo') {
      this.sfx.croak();
      for (const a of this.ants) {
        if (!a.alive || hyp(a, m) > 8 || Math.abs(a.y - m.y) > 3) continue;
        a.slowUntil = this.now + 2;
        this.reveal(a, 2, 'coaxo do sapo');
        if (a === this.local) this.ui.toast('Coaxo! O chão treme e você ficou lenta', 'bad', 2);
      }
    } else if (m.type === 'lacraia') {
      m.venomUntil = this.now + 8;
      this.near(m) && this.sfx.camo();
      if (m === this.local) this.ui.toast('Garras com veneno por 8 s', 'good', 2);
    } else if (m.type === 'vespa') {
      m.buzzUntil = this.now + 6; // zumbido CONSTANTE 6s: inverte quem estiver no raio
      this.sfx.buzz(6);
    } else if (m.type === 'escorpiao') {
      m.armorUntil = this.now + 7;
      this.near(m) && this.sfx.hit();
      if (m === this.local) this.ui.toast('Couraça ativa por 7 s', 'good', 2);
    } else if (m.type === 'leao') {
      this.antlion.spray(m);
    } else if (m.type === 'grilo') {
      m.sprintUntil = this.now + 4;
      this.near(m) && this.sfx.jump();
      if (m === this.local) this.ui.toast('Disparada!', 'good', 1.5);
    }
  }

  endCamo(m) {
    m.camo = false;
    m.abilityReady = this.now + m.def.ability.cd * this.cdScale();
  }

  land(m) {
    // assinatura grilo: o pouso e uma ONDA - empurra, desacelera e atordoa em area
    let best = null, bd = 1.9, waved = 0;
    for (const a of this.ants) {
      if (!a.alive || a.hidden || Math.abs(a.y - m.y) > 2) continue;
      const d = hyp(a, m);
      if (d < bd) { bd = d; best = a; }
      if (d < 3.4 && d > 0.01) {
        const push = 7 * (1 - d / 3.4) / Math.max(hyp2(a, m), 0.01);
        a.slideVX = (a.x - m.x) * push; a.slideVZ = (a.z - m.z) * push;
        a.slowUntil = Math.max(a.slowUntil || 0, this.now + 1.6);
        a.dazeUntil = Math.max(a.dazeUntil || 0, this.now + 1.2);
        waved++;
      }
    }
    this.burst.emit(m.x, m.y + 0.3, m.z, 0xc9a070, 46, 5, 2);
    if (waved && this.role === 'ant' && hyp(this.local, m) < 12) this.ui.toast('O grilo pousou e o chão tremeu!', 'bad', 1.6);
    if (best) this.damage(best, m);
    m.recoverUntil = this.now + (best ? 1.5 : 0.6);
  }

  // v2.2 #13: ferrão do escorpião em área
  stingPoint(m) {
    const x = m.x + fwdX(m.yaw) * STING.AHEAD, z = m.z + fwdZ(m.yaw) * STING.AHEAD;
    const y = this.map.floorNear(x, z, m.y);
    return { x, y: y ?? m.y, z };
  }

  startSting(m) {
    const p = this.stingPoint(m);
    let ring = null;
    if (this.scene && THREE.Mesh) {
      ring = new THREE.Mesh(new THREE.RingGeometry(STING.R * 0.9, STING.R, 40), new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(p.x, p.y + 0.05, p.z);
      ring.renderOrder = 19;
      this.scene.add(ring);
    }
    m.sting = { t0: this.now, ...p, done: false, ring };
    m.recoverUntil = Math.max(m.recoverUntil || 0, this.now + STING.WIND + 0.55);
    this.near(m) && this.sfx.swing();
  }

  updateSting(m) {
    const s = m?.sting;
    if (!s) return;
    const k = this.now - s.t0;
    if (s.ring) s.ring.material.opacity = s.done ? Math.max(0, 0.7 - (k - STING.WIND) * 2) : 0.25 + 0.5 * (k / STING.WIND);
    if (!s.done && k >= STING.WIND) {
      s.done = true;
      const hit = [];
      for (const a of this.ants) {
        if (!a.alive || a.hidden || (a.state !== 'ok' && a.state !== 'hurt')) continue;
        if (Math.hypot(a.x - s.x, a.z - s.z) > STING.R || Math.abs(a.y - s.y) > 1.5) continue;
        hit.push(a);
      }
      for (const t of hit) {
        t.shieldUntil = 0; // assinatura escorpião: ferrão FURA o escudo
        t.safeUntil = 0;
        this.damage(t, m);
        for (let i = 1; i < ANT.hp && t.alive && t.state !== 'carried' && t.state !== 'down'; i++) { t.safeUntil = 0; this.damage(t, m); }
      }
      this.burst?.emit(s.x, s.y + 0.2, s.z, 0x8a6a4a, 36, 3.5, 2);
      if (this.near(s)) { this.sfx.thud(); if (hyp(s, this.viewer()) < 6) this.shakeUntil = this.now + 0.25; }
      m.recoverUntil = Math.max(m.recoverUntil || 0, this.now + (hit.length ? 1.2 : 0.7));
    }
    if (k >= STING.WIND + 0.4) {
      if (s.ring) { this.scene.remove(s.ring); s.ring.geometry.dispose(); s.ring.material.dispose(); }
      m.sting = null;
    }
  }

  // ângulo da cauda: arma pra trás, vem por cima e crava na frente
  stingTail(m) {
    const s = m.sting;
    if (!s) return null;
    const k = this.now - s.t0, W = STING.WIND;
    if (k < W) return 0.4 * (k / W);
    if (k < W + 0.12) return 0.4 - 2.0 * ((k - W) / 0.12);
    return -1.6 * (1 - Math.min(1, (k - W - 0.12) / 0.28));
  }

  // v2.2 #13: teia de chão PASSIVA da aranha (solta sozinha caminhando, atrás dela)
  dropWeb(m) {
    let x = m.x - fwdX(m.yaw) * 0.9, z = m.z - fwdZ(m.yaw) * 0.9;
    let y = this.map.floorNear(x, z, m.y);
    if (y === null || !this.map.walkable(x, y, z, 0.4)) { x = m.x; z = m.z; y = m.y; }
    let mesh = null;
    if (this.webTex) {
      mesh = new THREE.Mesh(new THREE.CircleGeometry(0.95, 24), new THREE.MeshBasicMaterial({ map: this.webTex, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, y + 0.04, z);
      this.scene.add(mesh);
    }
    const w = { x, y, z, mesh };
    this.webs.push(w);
    if (this.webs.length > 6) this.removeWeb(this.webs[0]); // passiva Tecelã
    this.near(m) && this.sfx.web();
    return w;
  }

  removeWeb(w) {
    if (w.mesh) { this.scene.remove(w.mesh); w.mesh.geometry.dispose(); }
    this.webs.splice(this.webs.indexOf(w), 1);
  }

  near(e) {
    const v = this.viewer();
    return e === v || hyp(e, v) < 16;
  }

  // ---------- simulação ----------
  // anda no chão 3D: sobe/desce rampas, desliza nas paredes, cai de bordas.
  // v1.3.0 (playtest: "trava em quinas/polígonos"): substeps pequenos,
  // raio efetivo menor que o visual, projeção tangencial pelo gradiente do
  // campo de distância (a velocidade vira deslize ao longo da parede em vez
  // de zerar), empurrão suave para fora da parede e funil na boca da fresta.
  move(e, dx, dz) {
    const map = this.map, mon = e.kind === 'monster' && e.type !== 'lacraia'; // lacraia passa em todo buraco
    const r = e.kind === 'monster' ? (e.type === 'lacraia' ? 0.22 : 0.46) : e.radius * 0.6; // folga: quina não pode virar parede invisível; v2.3.19: 0.86→0.6, formiga passa em rasgo mais estreito (Mateus)
    const want0 = Math.hypot(dx, dz);
    const steps = Math.min(28, Math.max(1, Math.ceil(want0 / 0.045)));
    const sx = e.x, sz = e.z;
    const tryAt = (x, z) => {
      if (this.blockedAt(x, e.y, z, r, !mon)) return null;
      if (e.air) return map.field(x, e.y + 0.45, z) >= r * 0.8 ? e.y : null;
      const f = map.floorNear(x, z, e.y, mon ? 0.85 : 0.9, mon ? 1.15 : 0.9);
      if (f !== null) {
        // fresta é só da formiga: nem descendo com folga o monstro entra
        if (mon && map.field(x, f + 0.45, z) < 0.3 && map.antOnlyAt(x, f, z)) return null;
        return map.walkable(x, f, z, r, mon, f < e.y - 0.08 ? 0.5 : 0.72) ? f : null;
      }
      if (map.field(x, e.y + 0.5, z) >= r * 0.6 && map.floorNear(x, z, e.y, 0, 25) !== null) {
        e.air = true;
        e.vy = 0;
        return e.y;
      }
      return null;
    };
    const tryMove = (mx, mz) => {
      const f = tryAt(e.x + mx, e.z + mz);
      if (f === null) return false;
      e.x += mx; e.z += mz; e.y = f;
      return true;
    };
    // gradiente horizontal normalizado (aponta para longe da parede)
    const gradXZ = () => {
      const g = map.grad(e.x, e.y + 0.5, e.z);
      const l = Math.hypot(g.x, g.z);
      return l > 0.05 ? { x: g.x / l, z: g.z / l, raw: l } : null;
    };
    for (let i = 0; i < steps; i++) {
      let mx = dx / steps, mz = dz / steps;
      const wl = Math.hypot(mx, mz);
      if (wl < 1e-6) break;
      // despenetração suave: se entrou na parede (quina/fresta), escorrega para fora
      if (!e.air) {
        const clear = map.field(e.x, e.y + 0.45, e.z);
        const target = mon ? 0.2 : 0.13;
        if (clear < target) {
          const g = gradXZ();
          if (g && !tryMove(g.x * Math.min(0.05, target - clear), g.z * Math.min(0.05, target - clear))) {
            // bolso apertado (posição atual já inválida): aceita qualquer
            // passo que aumente a folga, senão nada passa no walkable
            const nx = e.x + g.x * 0.06, nz = e.z + g.z * 0.06;
            const f = map.floorNear(nx, nz, e.y, 0.9, 1.15);
            if (f !== null && !(mon && map.antOnlyAt(nx, f, nz)) && map.field(nx, f + 0.45, nz) > clear) { e.x = nx; e.z = nz; e.y = f; }
          }
        }
        // funil de fresta/túnel estreito: perto da parede, mistura a direção
        // desejada com o centro do vão — entrar fora do centro alinha sozinho
        if ((!mon || e.type === 'lacraia') && clear < 0.8) {
          const g = gradXZ();
          if (g) {
            const k = 0.45 * (1 - Math.max(clear, 0) / 0.8);
            let vx = mx / wl + g.x * k, vz = mz / wl + g.z * k;
            const vl = Math.hypot(vx, vz) || 1;
            mx = (vx / vl) * wl; mz = (vz / vl) * wl;
          }
        }
      }
      if (tryMove(mx, mz)) continue;
      // projeção tangencial: tira só a componente que entra na parede;
      // o resto vira deslize ao longo dela (quina não zera o movimento)
      const g = gradXZ();
      let slid = false;
      if (g) {
        const vn = mx * g.x + mz * g.z;
        let tx = mx - g.x * Math.min(vn, 0), tz = mz - g.z * Math.min(vn, 0);
        let tl = Math.hypot(tx, tz);
        if (tl < wl * 0.3) {
          // de frente para a parede: desliza para o lado que o jogador já inclinava
          const side = (mx * g.z - mz * g.x) >= 0 ? 1 : -1;
          tx = -g.z * side * wl * 0.85; tz = g.x * side * wl * 0.85; tl = wl * 0.85;
        }
        // tangente pura, tangente + empurrão para o centro, tangente reforçada
        for (const [ax, az] of [[tx, tz], [tx + g.x * wl * 0.4, tz + g.z * wl * 0.4], [tx * 1.2, tz * 1.2]]) {
          if (tryMove(ax, az)) { slid = true; break; }
        }
      }
      if (!slid && (tryMove(mx, 0) || tryMove(0, mz))) continue;
      if (!slid) {
        for (const [ang, k] of [[0.4, 0.95], [-0.4, 0.95], [0.8, 0.85], [-0.8, 0.85], [1.2, 0.7], [-1.2, 0.7]]) {
          const c = Math.cos(ang), s2 = Math.sin(ang);
          if (tryMove((mx * c - mz * s2) * k, (mx * s2 + mz * c) * k)) { slid = true; break; }
        }
      }
      if (!slid && !e.air && g) tryMove(g.x * wl * 0.9, g.z * wl * 0.9);
    }
    const moved = Math.hypot(e.x - sx, e.z - sz);
    if (!e.air && !e.climb && want0 > 0.01 && moved < want0 * 0.3) this.tryClimb(e, dx / want0, dz / want0, r, mon);
    return moved;
  }

  // rede de segurança: empurrando e sem sair do lugar por um tempo, desliza até o caminho mais perto
  unstick(e, want, moved, dt) {
    if (e.air || e.climb || want < 0.02 || moved > want * 0.25) { e.stuckT = 0; return; }
    e.stuckT = (e.stuckT || 0) + dt;
    if (e.stuckT < 0.55) return;
    e.stuckT = 0;
    const n = this.map.nearestNode(e.x, e.y, e.z, e.kind === 'monster' ? 'mon' : 'any', 3);
    if (!n) return;
    const fx = e.pushX ?? -Math.sin(e.yaw), fz = e.pushZ ?? -Math.cos(e.yaw);
    const d = Math.hypot(n.x - e.x, n.z - e.z);
    // só destrava para a frente (empurrar a parede não teleporta ninguém)
    let t = d >= 0.4 && ((n.x - e.x) * fx + (n.z - e.z) * fz) / d > 0.3 ? n : null;
    if (!t) {
      let best = 0.55;
      for (const j of n.nb) {
        const m = this.map.nodes[j];
        if (e.kind === 'monster' && (!m.mon || m.narrow)) continue;
        const dx = m.x - n.x, dz = m.z - n.z, l = Math.hypot(dx, dz) || 1;
        const dot = (dx * fx + dz * fz) / l;
        if (dot > best) { best = dot; t = m; }
      }
    }
    if (!t) return;
    e.unstickTo = { x: t.x, y: t.y, z: t.z, t: 0.35 };
  }

  tryClimb(e, ux, uz, r, mon) {
    const map = this.map;
    for (const reach of [0.45, 0.75]) {
      const px = e.x + ux * reach, pz = e.z + uz * reach;
      const f = map.floorNear(px, pz, e.y, mon ? 2.4 : 2.2, -0.75);
      if (f === null || !map.walkable(px, f, pz, r, mon, 0.9) || this.blockedAt(px, f, pz, r, !mon)) continue;
      // precisa de espaço para subir onde está
      let ok = true;
      for (let y = e.y + 0.6; y < f + 0.5 && ok; y += 0.25) if (map.field(e.x, y, e.z) < (mon ? 0.3 : 0.18)) ok = false;
      if (!ok) continue;
      e.climb = { x: px, z: pz, y: f };
      return;
    }
  }

  gravity(e, dt) {
    if (!e.air) return;
    e.vy -= 20 * dt;
    const ny = e.y + e.vy * dt;
    const f = this.map.floorNear(e.x, e.z, e.y, 0.1, e.y - ny + 0.15);
    if (f !== null && f >= ny - 0.05) {
      e.y = f;
      e.air = false;
      if (e.vy < -9 && this.near(e)) this.sfx.step(e.kind === 'monster');
      e.vy = 0;
    } else e.y = ny;
    if (e.y < -2) this.place(e, e.x, 2, e.z);
  }

  step(e, inp, dt) {
    if (e.kind === 'ant' && e.state === 'carried') {
      // carregada se debatendo: qualquer botão conta; bot simula ritmo.
      // Couraça do escorpião congela o debate. Soltou = de pé, só ferida.
      const armor = this.now < (this.monster.armorUntil || 0);
      if (!armor) {
        const taps = e.ctrl ? ((e.struggleRate || 4) + STRUGGLE_DECAY) * dt : Math.min((inp.anyPresses || 0) + (inp.presses || 0), 12);
        e.struggle = Math.max(0, (e.struggle || 0) + taps - STRUGGLE_DECAY * dt);
        if (e.struggle >= this.struggleNeed()) { this.dropFree(e); return; }
      }
      // pode olhar ao redor do rosto
      // do monstro com limites (±37° lado, ±26° cima/baixo) — sem enjoo
      e.carryLookYaw = clamp((e.carryLookYaw || 0) + inp.dyaw, -0.65, 0.65);
      e.carryLookPitch = clamp((e.carryLookPitch || 0) + inp.dpitch, -0.45, 0.45);
      e.speedNow = 0;
      e.running = false;
      return;
    }
    const u = e.unstickTo;
    if (u) {
      // desliza suave até o caminho livre
      const k = Math.min(1, dt / u.t);
      e.x += (u.x - e.x) * k; e.y += (u.y - e.y) * k; e.z += (u.z - e.z) * k;
      u.t -= dt;
      e.yaw += inp.dyaw;
      e.pitch = clamp(e.pitch + inp.dpitch, -1.25, 1.25);
      if (u.t <= 0 || e.state === 'carried') { e.unstickTo = null; e.air = false; }
      return;
    }
    if (e.climb) {
      // escalando: sobe e depois passa para cima do degrau
      const c = e.climb;
      e.y += dt * (e.kind === 'ant' ? 3.2 : 4);
      e.yaw += inp.dyaw;
      e.pitch = clamp(e.pitch + inp.dpitch, -1.25, 1.25);
      if (e.y >= c.y || (e.kind === 'ant' && !e.alive) || e.state === 'down' || e.state === 'carried') {
        if (e.y >= c.y) { e.x = c.x; e.z = c.z; e.y = c.y; }
        e.climb = null;
      }
      e.speedNow = 2;
      return;
    }
    const inverted = e.kind === 'ant' && this.now < (e.invertUntil || 0); // zumbido da vespa
    e.yaw += inverted ? -inp.dyaw : inp.dyaw;
    e.pitch = clamp(e.pitch + inp.dpitch, -1.25, 1.25);
    let mx = inverted ? -inp.mx : inp.mx, mz = inverted ? -inp.mz : inp.mz;
    const l = Math.hypot(mx, mz);
    if (l > 1) { mx /= l; mz /= l; }
    let sp;
    if (e.kind === 'ant') {
      if (inp.ping && e.inGame) this.antPing(e);
      // estados em que a formiga não anda de pé
      if (e.state === 'carried') {
        // carregada: debate tratado no topo do step
        return;
      }
      if (e.state === 'buried') {
        // segurando para desenterrar: o timer do casulo PARA (pedido do Mateus)
        const beingDug = e.rescue > 0 && this.now - (e.rescueAt || -99) < 0.3;
        if (!beingDug) {
          e.buryT -= dt;
          if (e.buryT <= 0) this.eliminate(e);
        }
        return;
      }
      if (e.hidden) {
        e.stamina = Math.min(ANT.stamina, e.stamina + dt * ANT.staminaRegen);
        e.exhausted = e.stamina < 1.2 && e.exhausted;
        e.speedNow = 0;
        if (inp.interact && !e.prevInteract) this.leaveHide(e);
        e.prevInteract = !!inp.interact;
        return;
      }
      if (e.wrapped && this.webtrap.step(e, inp, dt)) return; // v2.2 #13: enrolada, só martela
      if (e.feigning && this.feign.step(e, inp)) { // #8 fingindo de morta: imóvel e muda
        e.stamina = Math.min(ANT.stamina, e.stamina + dt * ANT.staminaRegen);
        return;
      }
      if (inp.use && e.alive) this.useItem(e);
      e.collecting = null;
      e.action = null;
      const held = this.mashTick(e, inp);
      this.antlion.climbStep(e, inp, dt);
      const botFactor = (e.ctrl ? BOT_PROGRESS : 1) * e.mash;
      if (e.state === 'down') {
        // v1.4.0: caída rasteja até uma colega OU até os cogumelos — segurando
        // a interação no tufo, canaliza FUNGUS_REVIVE_TIME e levanta sozinha.
        // Barulhento (revela de perto) e interrompe se for agarrada/sair.
        sp = ANT.crawl;
        e.running = false;
        e.downT = (e.downT || 0) + dt;
        const spot = held && this.now >= e.poisonUntil ? this.fungusSpotNear(e) : null;
        if (spot) {
          e.action = { kind: 'fungusrevive', target: spot };
          mx = mz = 0;
          e.fungusProg = (e.fungusProg || 0) + (dt / FUNGUS_REVIVE_TIME) * Math.max(botFactor, 0.75);
          if (this.now >= (e.selfHealNoiseAt || 0)) {
            e.selfHealNoiseAt = this.now + 2;
            this.eggEvent = { t: this.now, x: e.x, y: e.y, z: e.z, noise: true };
            if (hyp(e, this.monster) < 12) this.reveal(e, 1, 'barulho nos cogumelos');
            this.near(e) && this.sfx.collectTick();
          }
          if (e.fungusProg >= 1) this.reviveFungus(e, spot);
        } else e.fungusProg = Math.max(0, (e.fungusProg || 0) - dt * 0.25);
      } else {
        // segurar E funciona; martelar mantém a ação e acelera até 1,6× (mashTick)
        if (held) {
          const t = inp.target || this.helpTarget(e) || this.aimEgg(e) || (this.feign.canStart(e) ? { kind: 'feign', target: e } : null);
          const rising = (inp.presses || 0) > 0 || (inp.interact && !e.prevInteract);
          if (e.pulledBy) e.pullTaps = (e.pullTaps || 0) + (inp.presses || 0) + (rising ? 1 : 0);
          if (t && t.kind === 'twig') { e.action = { kind: 'twigdrop', target: t.target || t }; mx = mz = 0; }
          else if (t && t.kind === 'pick') { if (rising) this.pickItem(e, t.target); }
          else if (t && t.kind === 'hide') { if (rising) this.enterHide(e, t.target); }
          else if (t && t.kind === 'feign') { if (rising) this.feign.start(e); }
          else if (t && t.kind === 'egg' && !t.taken) { if (rising || e.ctrl) this.takeEgg(t, e); } // ovo: um toque, player e bot igual
          else if (t && t.kind === 'ant') e.action = this.helpFor(e, t);
          else if (t && t.kind) e.action = t;
          if (e.action) mx = mz = 0;
        }
        const moving = Math.hypot(mx, mz) > 0.1;
        const running = inp.sprint && moving && !e.exhausted && e.stamina > 0;
        if (running) {
          e.stamina -= dt;
          if (e.stamina <= 0) {
            e.stamina = 0;
            e.exhausted = true;
            if (e === this.local) this.controls.stopSprint?.();
          }
          // corrida só revela de perto (<10 m) e por um instante
          if (hyp(e, this.monster) < 10) e.revealUntil = Math.max(e.revealUntil, this.now + 0.5);
        } else {
          e.stamina = Math.min(ANT.stamina, e.stamina + dt * ANT.staminaRegen);
          if (e.stamina > 1.2) e.exhausted = false;
        }
        e.running = running;
        e.runFor = running && (e.speedNow || 0) > 0.5 ? (e.runFor || 0) + dt : 0; // v2.0.9: aviso de barulho
        sp = running ? ANT.sprint : ANT.walk;
        // deslizar: custa vigor, cooldown visível no estado (slideReady), som + rastro de pegadas
        if (inp.slide && running && e.slideT <= 0 && this.now >= e.slideReady && e.stamina > SLIDE.cost) {
          e.slideT = SLIDE.time;
          e.slideReady = this.now + SLIDE.cd;
          e.slideYaw = e.yaw;
          e.stamina -= SLIDE.cost;
          this.near(e) && this.sfx.noise(0.5, 700, 0.18, 0.8);
          if (this.role === 'monster') this.footprint(e);
          this.caption(e === this.local ? '[deslizando]' : '[formiga deslizando]');
        }
        if (e.egg) sp *= e.heavyEgg ? HEAVY_EGG_SLOW : EGG_SLOW;
        if (e.egg && this.atQueen(e)) this.deliverEgg(e);
        if (this.now < e.boostUntil) sp *= ANT.hurtBoost;
        if (this.now < e.stuckUntil) sp *= 0.15;
        if (e.pit) sp = 0; // presa no funil da formiga-leão
        if (this.now < e.slowUntil) sp *= 0.5;
        sp *= this.events.slow(e);
        if (e.collecting) {
          const eg = e.collecting;
          eg.progress += (dt / EGG_TIME) * botFactor; // botFactor já inclui o martelar (e.mash)
          eg.progressAt = this.now;
          if (e === this.local && this.R() < dt * 4) this.sfx.collectTick();
          if (eg.progress >= 1) this.takeEgg(eg, e);
        }
        if (e.action) {
          const { kind, target: t } = e.action;
          if (e === this.local && this.R() < dt * 4) this.sfx.collectTick();
          if (kind === 'lift' || kind === 'dig') {
            if (kind === 'dig' && !e.ctrl) {
              // casulo: NÃO é segurar — é apertar várias vezes (pedido do Mateus)
              const presses = Math.min(inp.presses || 0, 6);
              if (presses) { t.rescue += presses / (e.item === 'pa' ? 4 : 8); t.rescueAt = this.now; }
            } else {
              t.rescue += (dt / (kind === 'dig' ? DIG_TIME : LIFT_TIME)) * Math.max(botFactor, 0.8) * (kind === 'dig' && e.item === 'pa' ? 1.6 : 1); // bot resgatando nao usa BOT_PROGRESS (Mateus: demoravam demais)
              t.rescueAt = this.now;
            }
            if (t.rescue >= 1) kind === 'dig' ? this.unbury(t, e) : this.standUp(t, e);
          } else if (kind === 'heal') {
            t.heal += (dt / HEAL_TIME) * botFactor;
            t.healAt = this.now;
            if (t.heal >= 1) this.heal(t, e);
          } else if (kind === 'exitdig') {
            if (!t.open) {
              t.dig += (dt / EXIT_DIG_TIME) * botFactor * (e.item === 'pa' ? 1.6 : 1);
              t.fx.plug.scale.setScalar(1).multiply(new THREE.Vector3(1.8 * (1 - t.dig * 0.6), 1 - t.dig * 0.6, 1.8 * (1 - t.dig * 0.6)));
              t.fx.plug.position.y = t.y + 4.6 - t.dig * 1.5;
              if (t.dig >= 1) this.openExit(t);
            }
          } else if (kind === 'selfheal') {
            // autocura nos fungos: lenta e barulhenta (monstro ouve / revela de perto)
            t.heal += (dt / SELF_HEAL_TIME) * botFactor;
            t.healAt = this.now;
            if (this.now >= (e.selfHealNoiseAt || 0)) {
              e.selfHealNoiseAt = this.now + 2;
              this.eggEvent = { t: this.now, x: e.x, y: e.y, z: e.z, noise: true };
              if (hyp(e, this.monster) < 12) this.reveal(e, 1, 'barulho se curando nos fungos');
              this.near(e) && this.sfx.collectTick();
            }
            if (t.heal >= 1) this.heal(t, null);
          } else if (kind === 'twigdrop') {
            // derrubar graveto segurando, com progresso (sem spam)
            t.dropProg = (t.dropProg || 0) + (dt / 1.2) * botFactor;
            t.dropAt = this.now;
            if (t.dropProg >= 1 && t.up) { t.dropProg = 0; this.dropTwig(t, e); }
          } else if (kind === 'clod' || kind === 'wallbuild') {
            this.v180Action(e, kind, t, dt, botFactor); // v1.8.0
          } else if (kind === 'break') {
            // quebrar pedras de desabamento segurando (fragmentos + tremida)
            t.hp -= dt * botFactor;
            t.shakeT = Math.max(t.shakeT || 0, 0.12);
            this.applyBlockerWear(t);
            if (this.now >= (t.debrisAt || 0)) { t.debrisAt = this.now + 0.28; this.blockerDebris(t, 7, e); }
            if (t.hp <= 0 && !t.broken) { t.broken = true; t.group.visible = false; this.blockerDebris(t, 36, e); this.near(t) && this.sfx.hit(); }
          }
        }
      }
      e.prevInteract = !!inp.interact;
    } else {
      const asleep = this.now < (e.sleepUntil || 0);
      sp = e.def.speed * (e.ctrl ? BOT_MONSTER_SPEED : PLAYER_MONSTER_SPEED) * (this.fury ? 1.6 : 1); // furia: 1,6x andar e correr
      if (e.burying) sp = 0;
      if (e.carrying) sp *= CARRY_SPEED * (e.type === 'escorpiao' ? 1 : 1 - 0.12 * Math.min(1, (e.carrying.struggle || 0) / this.struggleNeed())); // debate freia o monstro
      sp *= this.events.slow(e);
      const run = inp.sprint && (mx || mz) && !e.carrying && !e.exhausted && e.stamina > 0 && !asleep;
      if (run) {
        e.stamina -= dt;
        if (e.stamina <= 0) { e.stamina = 0; e.exhausted = true; }
        sp *= e.run.mult;
      } else {
        e.stamina = Math.min(e.run.stamina, e.stamina + dt * e.run.regen);
        if (e.stamina > 1.2) e.exhausted = false;
      }
      e.running = run;
      if (this.now < e.recoverUntil) sp *= 0.4;
      if (e.atkT >= 0) sp *= 0.82; // v1.4.0: ataca andando/correndo, só um leve freio
      if (e.camo) sp *= 0.92;
      if (e.type === 'lacraia' && this.map.antOnlyAt(e.x, e.y, e.z)) sp *= 0.4; // tunel de formiga: 40%
      if (this.now < e.slowUntil) sp *= SAP_SLOW;
      const stunned = this.now < e.stunUntil;
      if (stunned) { sp = 0; if (e.lungeT > 0) { e.lungeT = 0; e.lift = 0; } }
      if (asleep) sp = 0;
      // v1.5.0: botão INVESTIDA / C / Espaço = pulo imediato (recarga 8 s)
      if (!asleep && !stunned && (inp.lunge || inp.slide)) this.startLunge(e, inp.lungeAim || 0);
      if (!asleep && inp.attack) this.attack(e);
      else if (!asleep && this.now < (e.atkBufferUntil || 0)) this.attack(e, true); // golpe enfileirado
      if (!asleep && inp.ability && !stunned) this.ability(e);
      if (!asleep && inp.ability2 && !stunned) this.ability2(e);
      if (this.now < e.sprintUntil) sp *= 1.3;
      if (this.now < e.chargeUntil && !asleep) {
        sp *= 1.9;
        mx = 0; mz = 1;
        const blk = this.blockerAhead(e, 1.2);
        if (blk) { blk.hp = blk.kind === 'dirtwall' ? -99 : 1; blk.nextHit = 0; this.hitBlocker(e, blk); } // assinatura lacraia: atropelo ATRAVESSA parede de terra
        const a = this.lineTarget(e, e.radius + 0.9, 0.7);
        if (a) { this.damage(a, e); e.chargeUntil = 0; e.recoverUntil = this.now + 1.2; }
      }
      if (!asleep && inp.interact && !stunned) this.monsterAct(e);
      if (e.camo && this.now > e.camoUntil) this.endCamo(e);
      if (e.atkT >= 0) { e.atkT += dt / ATK_ANIM; if (e.atkT >= 1) e.atkT = -1; }
      if (e.tongueT >= 0) { e.tongueT += dt / 0.4; if (e.tongueT >= 1) e.tongueT = -1; }
      e.prevInteract = !!inp.interact;
    }
    const fx = fwdX(e.yaw), fz = fwdZ(e.yaw), rx = -fz, rz = fx;
    let vx = (fx * mz + rx * mx) * sp, vz = (fz * mz + rz * mx) * sp;
    if (e.slideT > 0) {
      e.slideT -= dt;
      const k = Math.max(0, e.slideT) / SLIDE.time;
      const ssp = ANT.sprint * (1 + (SLIDE.mult - 1) * k) * (e.heavyEgg ? HEAVY_EGG_SLOW : e.egg ? EGG_SLOW : 1);
      vx = fwdX(e.slideYaw) * ssp;
      vz = fwdZ(e.slideYaw) * ssp;
      if (!e.alive) e.slideT = 0;
    }
    e.lift = 0;
    if (e.dashT > 0) {
      e.dashT -= dt;
      vx = e.dashVX; vz = e.dashVZ;
      e.lift = Math.sin(Math.PI * (1 - Math.max(e.dashT, 0) / e.dashDur)) * e.dashLift;
      if (e.dashT <= 0) this.land(e);
    }
    if (e.lungeT > 0) {
      // v1.5.0 investida: voo reto e imediato, arco legível, sem curva —
      // quem desliza ou muda de direção sai da linha.
      e.lungeT -= dt;
      const prog = 1 - Math.max(e.lungeT, 0) / e.lungeDur;
      e.lift = Math.sin(Math.PI * Math.min(prog, 1)) * LUNGE_LIFT;
      vx = e.lungeDX * LUNGE_SPEED;
      vz = e.lungeDZ * LUNGE_SPEED;
      const range = this.reach(e);
      let hit = null, bd = 1e9;
      for (const a of this.ants) {
        if (!a.alive || a.hidden || Math.abs(a.y - e.y) > 1.6) continue;
        const d = hyp(a, e);
        if (d > range * 0.9 + a.radius) continue;
        const dot = ((a.x - e.x) * e.lungeDX + (a.z - e.z) * e.lungeDZ) / Math.max(hyp2(a, e), 0.01);
        if (dot < 0.25 || !this.map.sees(e, a)) continue;
        if (d < bd) { bd = d; hit = a; }
      }
      if (hit) { this.endLunge(e, hit); vx = vz = 0; }
      else if (e.lungeT <= 0) { this.endLunge(e); vx = vz = 0; }
    }
    if (e.slideVX || e.slideVZ) {
      vx += e.slideVX;
      vz += e.slideVZ;
      const k = Math.exp(-dt * 6);
      e.slideVX *= k;
      e.slideVZ *= k;
      if (Math.hypot(e.slideVX, e.slideVZ) < 0.15) e.slideVX = e.slideVZ = 0;
    }
    if (e.pullT > 0) {
      e.pullT -= dt;
      vx = e.pullVX; vz = e.pullVZ;
    }
    const lunging = e.lungeT > 0, wantMove = Math.hypot(vx, vz) * dt;
    const moved = this.move(e, vx * dt, vz * dt);
    if (lunging && e.lungeT > 0 && wantMove > 0.05 && moved < wantMove * 0.3) {
      // bateu na parede/fresta/folha: investida acaba aqui (sem travar na quina)
      const blk = e.kind === 'monster' ? this.blockerAhead(e, 0.9) : null;
      this.endLunge(e);
      if (blk) { blk.nextHit = Math.min(blk.nextHit, this.now); this.hitBlocker(e, blk); }
      else if (this.near(e)) this.debris?.emit(e.x + e.lungeDX * 0.5, e.y + 0.7, e.z + e.lungeDZ * 0.5, 0x8a6a4a, 10, 1.8, 1.4);
    }
    this.gravity(e, dt);
    { const vl = Math.hypot(vx, vz) || 1; e.pushX = vx / vl; e.pushZ = vz / vl; }
    this.unstick(e, Math.hypot(vx, vz) * dt, moved, dt);
    e.speedNow = moved / dt;
    e.stepT -= moved;
    if (e.stepT <= 0) {
      const antLoud = e.kind === 'ant' && (e.running || e.slideT > 0);
      e.stepT = e.kind === 'ant' ? (antLoud ? 1.05 : 0.6) : 1.1;
      if (e.kind === 'ant' && this.role === 'monster' && !e.hidden && e.alive && e.state !== 'carried' && hyp(e, this.local) < TRACK_RANGE) this.footprint(e);
      const v = this.viewer();
      if (e === v) { if (e.kind === 'monster') this.sfx.step(true); else if (antLoud) this.sfx.runStep(); } // v2.0.9: andar é silencioso, correr bate o pé
      else if (e.kind === 'monster') {
        const g = monsterStepGain(hyp(e, v), { camo: e.camo, running: e.running, carrying: !!e.carrying, lunging: e.lungeT > 0 });
        if (g > 0) this.soundAt(e, () => this.sfx.step(true, g));
      } else if (e.running && hyp(e, v) < 10) this.soundAt(e, () => this.sfx.step(false));
    }
  }

  // ação vinda de um bot que já escolheu a colega (inp.target = formiga)
  helpFor(e, a) {
    if (a.state === 'down') return { kind: 'lift', target: a };
    if (a.state === 'buried') return { kind: 'dig', target: a };
    if (a.state === 'hurt') return a === e ? (this.nearFungus(e) ? { kind: 'selfheal', target: e } : null) : { kind: 'heal', target: a };
    return null;
  }

  // monstro larga a formiga carregada no chão (continua caída)
  dropCarried(m) {
    const a = m.carrying;
    m.carrying = null;
    m.actReady = this.now + 1.2;
    m.atkReady = this.now + 0.5;
    this.place(a, m.x + fwdX(m.yaw) * 0.8, m.y, m.z + fwdZ(m.yaw) * 0.8);
    a.state = 'down';
    a.carryLookYaw = a.carryLookPitch = 0;
    a.yaw = m.yaw + Math.PI; // continua olhando para o monstro: sem pop
    a.rescue = 0;
  }

  // formiga carregada se soltou se debatendo: cai de pé, só ferida
  dropFree(a) {
    const m = this.monster;
    m.carrying = null;
    
    m.recoverUntil = this.now + 2;
    m.actReady = this.now + 2;
    this.place(a, m.x + fwdX(m.yaw) * 0.8, m.y, m.z + fwdZ(m.yaw) * 0.8);
    a.yaw = m.yaw + Math.PI;
    a.carryLookYaw = a.carryLookPitch = 0;
    a.struggle = 0;
    this.pts(a, 'cor', 300, 'Se soltou se debatendo');
    this.standUp(a, null);
  }

  // som vindo de onde a coisa está, abafado se tiver terra no meio
  soundAt(p, fn) {
    const v = this.viewer();
    const y = (p.y ?? p.floor ?? 0) + 0.5;
    const clear = this.map.los(v.x, v.y + v.eye, v.z, p.x, y, p.z, 0.05);
    this.sfx.at(p.x, y, p.z, clear ? 0 : 0.8, fn);
  }

  // v1.8: falas curtas das bots. Só aparecem pra quem joga de formiga (o monstro
  // não ouve rádio de formiga). Math.random de propósito: não mexe na seed do sim.
  bark(a, kind) {
    if (this.role !== 'ant' || !a || a === this.local || a.kind !== 'ant' || !a.ctrl || this.over) return;
    const urgent = kind === 'grabbed' || kind === 'down';
    if (!urgent && (this.now < (a.barkAt || 0) || this.now < (this.barkGap || 0))) return;
    const pers = a.ctrl.personality || 'helper';
    const chance = { flee: pers === 'cautious' ? 0.9 : 0.45, rescue: pers === 'cautious' ? 0.35 : 0.85, hide: pers === 'cautious' ? 0.7 : 0.3, bite: 0.8 }[kind] ?? 1;
    if (Math.random() > chance) return;
    const L = BARK_LINES[kind];
    const lines = (L && (L[pers] || L.all)) || null;
    if (!lines) return;
    const text = lines[(Math.random() * lines.length) | 0];
    a.barkAt = this.now + (urgent ? 2 : 5);
    this.barkGap = this.now + 1.4;
    this.barks.push({ ant: a, text, kind, t: this.now, id: (this.barkId = (this.barkId || 0) + 1) });
    if (this.barks.length > 8) this.barks.shift();
  }

  // v1.8: ping de antena (G no PC, botão no celular). O contexto decide:
  // monstro à vista -> "monstro aqui"; mirando ovo perto -> "vou pegar" (as bots
  // evitam esse ovo); ovo longe -> "ovo aqui"; caída/carregada -> "socorro"; senão "aqui".
  antPing(e) {
    if (this.role !== 'ant' || e !== this.local || this.now < (e.pingReady || 0) || this.over) return;
    e.pingReady = this.now + 1.2;
    const m = this.monster;
    let kind, p = { x: e.x, y: e.y, z: e.z };
    const egg = e.alive && !e.egg ? this.aimEgg(e) : null;
    const seesMon = e.alive && m && !m.camo && hyp(e, m) < 30 && Math.abs(angDiff(e.yaw, yawTo(m.x - e.x, m.z - e.z))) < 0.8
      && this.map.los(e.x, e.y + (e.eye || 0.3), e.z, m.x, m.y + 0.6, m.z, 0.05);
    if (!e.alive || e.state === 'carried') kind = 'help';
    else if (seesMon) { kind = 'monster'; p = { x: m.x, y: m.y, z: m.z }; }
    else if (egg && !egg.taken) {
      p = { x: egg.x, y: egg.floor, z: egg.z };
      if (hyp(egg, e) < 10) { kind = 'mine'; for (const o of this.eggs) if (o.claim === e) o.claim = null; egg.claim = e; }
      else kind = 'egg';
    } else kind = 'here';
    this.pings.push({ kind, ...p, t: this.now, by: e });
    if (this.pings.length > 6) this.pings.shift();
    this.barks.push({ ant: e, text: PING_TEXT[kind], kind: kind === 'monster' || kind === 'help' ? 'flee' : 'ping', t: this.now, id: (this.barkId = (this.barkId || 0) + 1) });
    kind === 'monster' || kind === 'help' ? this.sfx.pingAlarm?.() : this.sfx.ping?.();
    this.caption(`[ping: ${PING_TEXT[kind]}]`);
    this.pingReply = { kind, at: this.now + 0.6 + Math.random() * 0.5 };
  }

  // muda de modo -> fala (fugindo, indo resgatar, mordendo, se escondendo)
  barkModes() {
    const pr = this.pingReply;
    if (pr && this.now >= pr.at) {
      this.pingReply = null;
      const bots = this.ants.filter((a) => a.ctrl && a.alive && a !== this.local);
      const a = bots[(Math.random() * bots.length) | 0];
      if (a) { a.barkAt = 0; this.barkGap = 0; this.bark(a, 'r_' + pr.kind); }
    }
    for (const a of this.ants) {
      if (!a.ctrl || a === this.local || !a.alive) continue;
      const mode = a.ctrl.mode;
      if (mode === a.barkMode) continue;
      a.barkMode = mode;
      if (mode === 'flee' || mode === 'rescue' || mode === 'bite' || mode === 'hide') this.bark(a, mode);
    }
  }

  // v1.8: martelar. Conta os toques do último segundo; até 5/s cada um soma 0,12×
  // (teto 1,6×); acima de 12/s é tratado como macro e não acelera. Entre um
  // toque e outro a ação continua por MASH.grace s, então martelar não "solta".
  mashTick(e, inp) {
    const taps = e.taps || (e.taps = []);
    while (taps.length && this.now - taps[0] > MASH.window) taps.shift();
    const n = Math.min(inp.presses || 0, 20);
    for (let i = 0; i < n; i++) taps.push(this.now);
    if (n) e.lastPressAt = this.now;
    const rate = taps.length;
    e.mash = rate > MASH.macroRate ? 1 : 1 + MASH.step * Math.min(MASH.maxRate, rate);
    return !!inp.interact || (e.lastPressAt != null && this.now - e.lastPressAt < MASH.grace);
  }

  viewer() {
    if (this.local.kind === 'monster' || this.local.inGame) return this.local;
    if (!this.spectate || !this.spectate.inGame) this.spectate = this.ants.find((a) => a.alive) || this.ants.find((a) => a.inGame) || this.local;
    return this.spectate;
  }

  // passo fixo com acumulador (máx. 5 passos; excesso é descartado, sem espiral)
  update(frameDt) {
    if (this.intro && !this.intro.done) {
      this.controls.read();
      this.intro.tick(Math.min(Math.max(frameDt, 0), 0.05));
      return this.danger;
    }
    this.acc += Math.min(Math.max(frameDt, 0), 0.25);
    const raw = this.controls.read();
    // acumula bordas/giro até o próximo passo fixo (telas >60 Hz não perdem clique)
    const pend = this.pendingInp || (this.pendingInp = { ...raw, dyaw: 0, dpitch: 0, attack: false, ability: false, ability2: false, use: false, slide: false, lunge: false, next: false });
    Object.assign(pend, raw, {
      dyaw: pend.dyaw + (raw.dyaw || 0), dpitch: pend.dpitch + (raw.dpitch || 0),
      attack: pend.attack || raw.attack, ability: pend.ability || raw.ability,
      ability2: pend.ability2 || raw.ability2, use: pend.use || raw.use, ping: pend.ping || raw.ping,
      slide: pend.slide || raw.slide, lunge: pend.lunge || raw.lunge, next: pend.next || raw.next,
      presses: (pend.presses || 0) + (raw.presses || 0),
      anyPresses: (pend.anyPresses || 0) + (raw.anyPresses || 0),
    });
    let steps = 0;
    if (this.hitStopUntil && performance.now() < this.hitStopUntil) this.acc = 0; // v1.8 hit-stop do herói
    while (this.acc >= STEP && steps < 5) {
      const inp = steps === 0 ? { ...pend } : { ...pend, attack: false, ability: false, ability2: false, use: false, slide: false, lunge: false, next: false, ping: false, presses: 0, anyPresses: 0, dyaw: 0, dpitch: 0 };
      if (steps === 0) { pend.dyaw = pend.dpitch = 0; pend.attack = pend.ability = pend.ability2 = pend.use = pend.slide = pend.lunge = pend.next = pend.ping = false; pend.presses = 0; pend.anyPresses = 0; }
      this.sim(STEP, inp);
      this.acc -= STEP;
      steps++;
    }
    if (this.acc >= STEP) this.acc = 0;
    if (this.net) this.net.frame(frameDt);
    this.render(Math.min(frameDt, 0.05));
    return this.danger;
  }

  sim(dt, inpL) {
    this.now += dt;
    if (this.net) this.net.localInput(inpL);
    this.updateFury();
    if (!this.netClient) this.events.update(dt); // online: eventos da partida só no host
    else this.events.updateClient(dt); // cliente: replay visual (netevents.js)
    this.netEvents?.frame(); // online: host difunde o mundo que mudou
    this.trails.update(dt);
    this.burst.update(dt);
    this.debris?.update(dt);
    this.updateBlockerFx(dt);
    this.updateV180(dt); // v1.8.0
    this.ambience.update(dt, this.map, this.viewer(), this.now);
    this.tut && this.tut.update(dt);
    this.chasePoints(dt);
    // ovo avistado por qualquer formiga fica marcado para todas
    if (this.now >= (this.spotEggAt || 0)) {
      this.spotEggAt = this.now + 0.3;
      for (const egg of this.eggs) {
        if (egg.taken || egg.known) continue;
        const by = this.ants.find((a) => a.alive && hyp(a, egg) < 11 && this.map.sees(a, egg));
        if (!by) continue;
        egg.known = true;
        if (this.role === 'ant') {
          this.ui.toast(by === this.local ? 'Ovo marcado no mapa para a equipe' : `${by.name} achou um ovo! Marcado no mapa`, 'good', 2.5);
          this.caption('[ovo marcado no mapa]');
        }
      }
    }
    // formiga do jogador é a última de pé (as outras caídas, carregadas, enterradas ou fora)
    if (this.role === 'ant') {
      const last = this.local.alive && this.ants.every((a) => a === this.local || !a.alive);
      if (last !== !!this.lastAnt) {
        this.lastAnt = last;
        this.ui.lastAnt?.(last);
        if (last) { this.sfx.lungeWarn?.(); this.caption('[você é a última formiga viva]'); }
      }
    }
    if (!this.local.inGame && this.local.kind === 'ant' && (inpL.next || inpL.prev)) {
      const list = this.ants.filter((a) => a.inGame);
      if (list.length) this.spectate = list[(list.indexOf(this.spectate) + (inpL.prev ? -1 : 1) + list.length) % list.length];
    }
    for (const e of this.entities) {
      if (e.kind === 'ant' && !e.inGame) continue;
      if (this.netClient && e !== this.local) continue; // online: cliente só move o próprio boneco
      const inp = e === this.local ? inpL : e.netIn ? e.netIn.update() : e.ctrl ? e.ctrl.update(e, this, dt) : emptyInput();
      this.step(e, inp, dt);
      if (e.netIn) e.netIn.after(e);
    }
    if (this.role === 'ant') this.barkModes();
    // separação suave entre formigas (sem amontoar nem atravessar)
    for (let i = 0; i < this.ants.length; i++)
      for (let j = i + 1; j < this.ants.length; j++) {
        const a = this.ants[i], b = this.ants[j];
        if (!a.alive || !b.alive || a.hidden || b.hidden) continue;
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
        if (d > 0.01 && d < 0.55 && Math.abs(a.y - b.y) < 1) {
          const push = ((0.55 - d) / 2) * Math.min(1, dt * 8);
          this.move(a, (-dx / d) * push, (-dz / d) * push);
          this.move(b, (dx / d) * push, (dz / d) * push);
        }
      }
    // progressos abandonados decaem devagar; veneno/ovo pesado revelam de vez em quando
    for (const egg of this.eggs)
      if (!egg.taken && egg.progress > 0 && this.now - (egg.progressAt || 0) > 1.5) egg.progress = Math.max(0, egg.progress - dt * 0.03);
    for (const a of this.ants) {
      if (a.rescue > 0 && this.now - (a.rescueAt || 0) > 1.5) a.rescue = Math.max(0, a.rescue - dt * 0.1);
      if (a.heal > 0 && this.now - (a.healAt || 0) > 2) a.heal = Math.max(0, a.heal - dt * 0.05);
      if (a.alive && this.now < a.poisonUntil) this.reveal(a, 0.6, 'veneno da lacraia', true);
      const mm = this.monster;
      if (a.alive && mm.type === 'vespa' && this.now < (mm.buzzUntil || 0) && !a.hidden && hyp(a, mm) <= 10) {
        a.invertUntil = this.now + 0.3; a.slowUntil = this.now + 0.3; // dentro do zumbido; saiu, volta
      }
      if (mm.type === 'lacraia' && this.now < (mm.burrowUntil || 0) && this.role === 'ant' && a === this.local && hyp(a, mm) < 7 && this.now >= (mm.skitterAt || 0)) {
        mm.skitterAt = this.now + 0.45; this.soundAt(mm, () => this.sfx.skitter?.()); // patinhas: aviso sem texto
      }
      if (a.alive && mm.type === 'lacraia' && this.now < (mm.burrowUntil || 0) && !mm.carrying && !a.pulledBy && hyp(a, mm) < 1.7 && Math.abs(a.y - mm.y) < 1.5) {
        mm.burrowUntil = 0; if (mm.camo) this.endCamo(mm);
        a.pulledBy = mm; a.pullTaps = 0; mm.abilityReady = this.now + 20; // recarga longa pos-bote
        if (a === this.local) this.ui.toast('APERTE sem parar pra soltar!', 'bad', 2);
      }
      if (a.pulledBy) { // puxada: martelar solta, senao cai em 3s
        if (a.ctrl) a.pullTaps = (a.pullTaps || 0) + 3.2 * dt; // bot martela igual na teia (v2.2.6)
        a.pullT = (a.pullT || 0) + dt;
        a.x += (mm.x - a.x) * dt * 0.8; a.z += (mm.z - a.z) * dt * 0.8;
        if ((a.pullTaps || 0) >= 8) { a.pulledBy = null; a.pullT = 0; a.shieldUntil = this.now + 1; }
        else if (a.pullT > 3) { a.pulledBy = null; a.pullT = 0; this.knockDown(a, mm); }
      }
      if (a.alive && a.heavyEgg) {
        if (this.now % 3 < dt) this.reveal(a, 1, 'ovo dourado barulhento', true);
        if (this.now >= (a.heavyNoiseAt || 0)) { a.heavyNoiseAt = this.now + 4; this.eggEvent = { t: this.now, x: a.x, y: a.y, z: a.z, noise: true }; }
      }
    }
    for (const b of this.blockers)
      if (b.dropProg > 0 && this.now - (b.dropAt || 0) > 1) b.dropProg = Math.max(0, b.dropProg - dt * 0.5);
    // formiga carregada acompanha a boca do monstro
    const m = this.monster;
    if (m.carrying) {
      const a = m.carrying;
      a.x = m.x + fwdX(m.yaw) * (m.radius + 0.15);
      a.z = m.z + fwdZ(m.yaw) * (m.radius + 0.15);
      a.y = m.y + m.eye * 0.55;
    }
    this.updateBurying(m);
    this.firefly?.update(); // v1.9.8: luz segue a portadora (até no casulo) ou fica no chão
    // seiva grudenta
    for (const p of this.netClient ? [] : [...this.puddles]) {
      if (this.now > p.until) { this.scene.remove(p.mesh); this.puddles.splice(this.puddles.indexOf(p), 1); continue; }
      if (hyp(m, p) < 1.1 && m.type !== 'vespa') {
        m.slowUntil = this.now + SAP_TIME;
        this.scene.remove(p.mesh);
        this.puddles.splice(this.puddles.indexOf(p), 1);
        this.near(m) && this.sfx.splat();
        this.ui.toast(m === this.local ? 'Seiva! Você está grudado' : 'O monstro pisou na seiva!', m === this.local ? 'bad' : 'good', 2);
      }
    }
    // teias: prendem e revelam por pouco tempo, com aviso
    for (const w of this.netClient ? [] : [...this.webs])
      for (const a of this.ants) {
        if (!a.alive || a.hidden || hyp(a, w) > 0.85) continue;
        a.stuckUntil = this.now + 4.5; // assinatura aranha: teia prende de verdade
        this.reveal(a, 3, 'presa na teia');
        this.removeWeb(w);
        this.near(a) && this.sfx.web();
        this.ui.toast(a === this.local ? 'Você está presa na teia!' : `${a.name} ficou presa na teia`, a === this.local || this.role === 'ant' ? 'bad' : 'good');
        break;
      }
    this.noiseRings.update(dt);
    this.updateStones(); // v2.1.1 pedrinha voando
    if (!this.netClient) this.webtrap.update(); // v2.2 #13 (online: enrolar é no host)
    this.updateSting(this.monster);
    { const m = this.monster; if (!this.netClient && m && this.webtrap.walkTick(m, dt)) this.dropWeb(m); }
    this.updateEndgame(dt);
    // última formiga: sobrou só uma em jogo e alguma já foi eliminada ->
    // o jogo não acaba; ela tem 5:00 para sobreviver (o desabamento é cancelado)
    if (!this.over && !this.lastStand && !this.netClient) {
      const left = this.ants.filter((a) => a.inGame);
      if (left.length === 1 && left[0].alive && this.ants.some((a) => a.state === 'caught')) {
        this.lastStand = { ant: left[0], end: this.now + LAST_STAND_TIME };
        this.collapseEnd = Infinity;
        this.juice.banner('ÚLTIMA FORMIGA', settings.colorblind ? '#ff8c1a' : '#ff5a4a', this.role === 'monster' ? 'pegue ela em 5:00 ou você perde' : 'sobreviva 5:00 e o monstro perde');
        this.sfx.lungeWarn?.();
        this.caption('[última formiga: 5 minutos para sobreviver]');
      }
    }
    // fim sem travar: todas resolvidas, ninguém mais pode ser salvo, ou a última sobreviveu ao timer
    if (!this.over && !this.netClient) { // online: o fim vem do host
      const eg = this.escapeGoal();
      const ls = this.lastStand;
      const nobodyLeft = !this.ants.some((a) => a.alive || a.state === 'down' || a.state === 'carried' || a.state === 'buried');
      const allDown = this.allAntsDown();
      // a última escapou pela escotilha ou aguentou o tempo todo: o monstro perde
      const survived = !!ls && (ls.ant.state === 'escaped' || (this.now >= ls.end && ls.ant.alive));
      const lastOut = survived || this.lastEscapeWin; // última de pé escapou (Mateus: nao e vitoria do predador)
      if (eg.escaped >= eg.need || lastOut || nobodyLeft || allDown) {
        this.over = true;
        this.lastStandWon = lastOut && eg.escaped < eg.need;
        if (!(this.local.state === 'caught' && this.snap)) this.snapAt = this.now;
        const aw = eg.escaped >= eg.need || lastOut, won = this.role === 'ant' ? aw : !aw;
        this.ui.endFx?.(won ? 'win' : 'lose');
        const antsWin = eg.escaped >= eg.need || lastOut;
        const allFallen = allDown && this.ants.filter((a) => a.inGame).every((a) => a.state === 'down');
        this.juice.banner(eg.escaped >= eg.need ? 'TODAS ESCAPARAM!' : this.lastEscapeWin ? 'A ÚLTIMA ESCAPOU!' : survived ? 'A ÚLTIMA SOBREVIVEU!' : allFallen ? 'TODAS AS FORMIGAS CAÍRAM' : allDown ? 'NINGUÉM DE PÉ PARA RESGATAR' : 'O PREDADOR VENCEU', settings.colorblind ? '#2a7fff' : antsWin ? '#58ffc8' : '#ff5a4a', this.lastStandWon ? 'o monstro não pegou a última formiga a tempo' : `${eg.escaped} escaparam · ${eg.caught} capturadas`);
        setTimeout(() => this.onEnd(this.results()), 2200);
      }
    }
    this.announceArea();
  }

  // avisa quando entra numa câmara marcante ou muda de andar (ajuda a se orientar)
  announceArea() {
    const v = this.viewer();
    if (!v.inGame || v.state === 'buried' || v.air) return;
    const lm = this.map.landmarkAt(v.x, v.y, v.z);
    const lv = this.map.levelOf(v.y);
    const key = lm ? lm.landmark : 'L' + lv;
    if (key === this.area) return;
    const first = !this.area;
    this.area = key;
    if (first) return;
    let text = lm ? LANDMARKS[lm.landmark].name : LEVEL_NAMES[lv][0].toUpperCase() + LEVEL_NAMES[lv].slice(1);
    // entrou numa região nova ao mesmo tempo: mostra as duas coisas
    if (this.biomeShown && performance.now() - this.biomeShown.at < 2500) text = `${this.biomeShown.name} · ${text}`;
    this.ui.place(text);
  }

  // v1.4.0: ninguém de pé = ninguém resgata. Todas as restantes caídas
  // (ou carregadas/enterradas) encerra na hora, sem esperar timer/enterro.
  allAntsDown() {
    const inGame = this.ants.filter((a) => a.inGame);
    return inGame.length > 0 && inGame.every((a) => a.state === 'down' || a.state === 'carried' || a.state === 'buried');
  }

  // vitória das formigas: maioria escapada (3 de 5). Maioria capturada = monstro vence.
  updateEscape(a, dt) {
    a.escapeT += dt;
    const { phase, k } = escapePhase(a.escapeT);
    const f = a.escapeFrom, t = a.escapeTo;
    if (phase === 'walk') {
      const e = easeOut(k);
      a.x = f.x + (t.x - f.x) * e; a.z = f.z + (t.z - f.z) * e; a.y = f.y;
      a.yaw = yawTo(t.x - f.x, t.z - f.z);
      a.speedNow = 3;
    } else if (phase === 'climb') {
      a.x = t.x; a.z = t.z;
      a.y = t.y + easeOut(k) * 7; // pula e escala até a luz
      a.speedNow = 4;
      if (a.model) a.model.root.rotation.x = -0.9 * Math.min(1, k * 3);
    } else {
      a.y = t.y + 7;
      a.speedNow = 0;
      if (a.model) a.model.root.visible = false;
      if (!a.escapeBanner) {
        a.escapeBanner = true;
        if (a === this.local) this.juice.banner('ESCAPOU!', '#58ffc8', 'você saiu do formigueiro');
      }
    }
    if (phase === 'done') {
      // era a última de pé (resto capturada/caída/enterrada/carregada): escapou, formigas vencem
      if (!this.ants.some((o) => o !== a && o.alive)) this.lastEscapeWin = true;
      a.state = 'escaped';
      a.escapedAt = this.now;
      if (a.model) { a.model.root.visible = false; a.model.root.rotation.x = 0; }
      this.pts(a, 'sob', 1000, 'ESCAPOU!');
      const eg = this.escapeGoal();
      this.ui.toast(a === this.local ? `Você escapou! (${eg.escaped}/${eg.need})` : `${a.name} escapou! (${eg.escaped}/${eg.need})`, this.role === 'ant' ? 'good' : 'bad', 3.5);
    }
  }

  escapeGoal() {
    const escaped = this.ants.filter((a) => a.state === 'escaped').length;
    const caught = this.ants.filter((a) => a.state === 'caught').length;
    const need = this.ants.length; // todas escapam ou morrem (Mateus)
    return { escaped, caught, need, alive: this.ants.filter((a) => a.inGame).length };
  }

  results() {
    const { escaped, caught, need } = this.escapeGoal();
    return { points: this.juice.total, cats: this.juice.summary(), escaped, need, caught, eggs: this.eggsTaken, total: this.eggs.length, antsWin: escaped >= need || !!this.lastStandWon || !!this.lastEscapeWin, lastStand: !!this.lastStandWon, lastEscape: !!this.lastEscapeWin, time: this.now, story: this.story.slice(), snap: this.snap, monsterOf: this.monsterOf(), monsterScore: this.monster.score || 0,
      ants: this.ants.map((a) => ({ name: a === this.local ? 'Você' : a.name, you: a === this.local, state: a.state, score: a.score || 0, eggs: a.eggsIn || 0, saves: a.saves || 0, clutch: a.clutch || 0, at: a.state === 'caught' ? a.caughtAt : a.state === 'escaped' ? a.escapedAt : null })), role: this.role, monster: this.monster.def.name, you: this.local.state };
  }

  // marcadores na tela (nome + tempo) para quem precisa de ajuda / onde enterrar
  markers(v) {
    const out = [];
    const cb = settings.colorblind;
    const icon = (cls) => (cb ? { down: '▲ ', buried: '● ', spot: '◆ ', exit: '■ ' }[cls] || '' : '');
    const push = (x, y, z, text, cls) => out.push({ x, y, z, text: icon(cls) + text, cls: cb ? cls + ' cb' : cls });
    if (this.role === 'monster') {
      const m = this.local;
      if (m.carrying) {
        const spots = this.spots.filter((sp) => !sp.ant).sort((a, b) => hyp(a, m) - hyp(b, m)).slice(0, 3);
        for (const sp of spots) push(sp.x + sp.nx * 0.4, sp.y + 1.3, sp.z + sp.nz * 0.4, `◆ ${distLabel(hyp(sp, m))}${arrow(sp.y - m.y)}`, 'spot');
      }
      if (this.eggEvent && this.now - this.eggEvent.t < 4) {
        const n = this.eggEvent;
        push(n.x, n.y + 0.8, n.z, `♪ ${distLabel(hyp(n, m))}${arrow(n.y - m.y)}`, 'spot');
      }
      for (const a of this.ants) {
        if (a.state === 'down' && hyp(a, m) < 20) push(a.x, a.y + 0.6, a.z, `▼ ${distLabel(hyp(a, m))}${arrow(a.y - m.y)}`, 'down');
        if (a.state === 'buried') push(a.spot.x, a.spot.y + 1.4, a.spot.z, `⚰ ${Math.ceil(a.buryT)}s${arrow(a.spot.y - m.y)}`, 'buried');
      }
    } else if (v === this.local && (v.state === 'carried' || v.state === 'buried')) {
      // v1.8: presa ou enterrada você não age: tela limpa, só os pings da equipe
      for (const pg of this.pings) if (this.now - pg.t <= 6) push(pg.x, pg.y + 1.2, pg.z, `${pg.by === v ? '' : pg.by.name + ': '}${PING_TEXT[pg.kind]}`, 'ping ping-' + pg.kind);
      return out;
    } else {
      // só quem precisa de ajuda; colega saudável não tem marcador; sem distância exata
      for (const a of this.ants) {
        if (a === v) continue;
        if (a.state === 'down') push(a.x, a.y + 0.6, a.z, `▼ ${distLabel(hyp(a, v))}${arrow(a.y - v.y)}`, 'down');
        if (a.state === 'carried') push(a.x, a.y + 0.6, a.z, `⛓ ${distLabel(hyp(a, v))}${arrow(a.y - v.y)}`, 'down');
        if (a.state === 'buried') push(a.spot.x, a.spot.y + 1.4, a.spot.z, `⚰ ${Math.ceil(a.buryT)}s · ${distLabel(hyp(a.spot, v))}${arrow(a.spot.y - v.y)}`, 'buried');
      }
      if (v.egg) {
        const h = this.map.hall;
        push(h.x, h.f + 2.2, h.z, `👑 ${distLabel(hyp(h, v))}${arrow(h.f - v.y)}`, 'exit');
      } else if (!this.exitsPowered) {
        // ovo: só próximo/visto recentemente (último lugar conhecido), nunca através do mapa todo
        for (const egg of this.eggs) {
          if (egg.taken) continue;
          const d = hyp(egg, v);
          if (d < 9 && this.map.sees(v, egg)) this.lastKnownEgg = { x: egg.x, y: egg.floor, z: egg.z, t: this.now };
        }
        const lk = this.lastKnownEgg;
        const known = this.eggs.filter((e) => !e.taken && e.known).map((e) => ({ x: e.x, y: e.floor ?? e.y, z: e.z })).sort((a, b) => hyp(a, v) - hyp(b, v)).slice(0, 2);
        for (const k of known) push(k.x, k.y + 1, k.z, `🥚 ${distLabel(hyp(k, v))}${arrow(k.y - v.y)}`, 'exit');
        if (!known.length && lk && this.now - lk.t < 20) push(lk.x, lk.y + 1, lk.z, `🥚 ${distLabel(hyp(lk, v))}${arrow(lk.y - v.y)}`, 'exit');
      }
    }
    if (this.role === 'ant') for (const pg of this.pings) {
      if (this.now - pg.t > 6) continue;
      push(pg.x, pg.y + 1.2, pg.z, `${pg.by === v ? '' : pg.by.name + ': '}${PING_TEXT[pg.kind]}${arrow(pg.y - v.y)}`, 'ping ping-' + pg.kind);
    }
    out.push(...this.events.markers(v));
    if (this.tut) out.push(...this.tut.markers());
    // saídas/escotilha: direção grosseira, sem metros
    const me = this.role === 'monster' ? this.local : v;
    if (this.exitsPowered) {
      const ex = [...this.exits].sort((a, b) => hyp(a, me) - hyp(b, me))[0];
      if (ex) push(ex.x, ex.y + 2.4, ex.z, `↗ ${distLabel(hyp(ex, me))}${arrow(ex.y - me.y)}`, 'exit');
    }
    if (this.hatch.open) push(this.hatch.x, this.hatch.y + 1, this.hatch.z, `⬆ ${distLabel(hyp(this.hatch, me))}${arrow(this.hatch.y - me.y)}`, 'exit'); // escotilha != saida (v2.1.7)
    return out;
  }

  // respiração do monstro e arranhões do outro lado da parede (para quem é formiga)
  monsterSounds(dt, v) {
    const m = this.monster;
    if (!v.inGame || m.camo) return;
    const d = hyp(v, m);
    this.growlT = (this.growlT ?? 2) - dt;
    if (d < 18 && this.growlT <= 0) {
      this.growlT = 2.5 + this.R() * 2.5;
      this.soundAt(m, () => this.sfx.growl());
    }
    this.scratchT = (this.scratchT ?? 5) - dt;
    if (d > 4 && d < 15 && this.scratchT <= 0 && !this.map.sees(m, v)) {
      this.scratchT = 6 + this.R() * 6;
      this.soundAt(m, () => this.sfx.scratch());
      if (d < 10) this.dirtFall(v);
    }
  }

  // terra caindo do teto (o monstro está cavando por perto)
  dirtFall(v) {
    const N = 70;
    if (!this.dirt) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x9a7650, size: 0.045 }));
      pts.frustumCulled = false;
      pts.userData.looked = true;
      this.scene.add(pts);
      this.dirt = { pts, t: 0, vy: new Float32Array(N), wait: new Float32Array(N) };
    }
    const D = this.dirt, a = D.pts.geometry.attributes.position.array;
    for (let i = 0; i < N; i++) {
      const r = Math.random() * 1.6, t = Math.random() * Math.PI * 2;
      a[i * 3] = v.x + Math.cos(t) * r;
      a[i * 3 + 1] = v.y + v.eye + 0.7 + Math.random() * 0.6;
      a[i * 3 + 2] = v.z + Math.sin(t) * r;
      D.vy[i] = 0;
      D.wait[i] = Math.random() * 0.8;
    }
    D.floor = v.y - 0.2;
    D.t = 2.4;
    D.pts.visible = true;
    D.pts.geometry.attributes.position.needsUpdate = true;
  }

  stepDirt(dt) {
    const D = this.dirt;
    if (!D || D.t <= 0) return;
    D.t -= dt;
    const a = D.pts.geometry.attributes.position.array;
    for (let i = 0; i < D.vy.length; i++) {
      if ((D.wait[i] -= dt) > 0) continue;
      D.vy[i] += 9 * dt;
      a[i * 3 + 1] = Math.max(D.floor, a[i * 3 + 1] - D.vy[i] * dt);
    }
    D.pts.geometry.attributes.position.needsUpdate = true;
    if (D.t <= 0) D.pts.visible = false;
  }

  // fungos piscando (tensão 5A): um trecho apaga por vez, suave, sem luz
  // nova — só emissivo do chapéu, sprite de brilho e a luz que já existe.
  // Trecho com formiga caída/ferida se curando nunca apaga. 10x/s basta.
  updateFungusBlink(dt) {
    const clusters = this.map.fungusClusters || [];
    if (!clusters.length || !this.fungusBlink) return;
    this._fungusT -= dt;
    if (this._fungusT > 0) {
      // níveis recalculam a 10x/s, mas o fator de luz vale todo frame
      // (o flicker reseta a intensidade a partir da base a cada frame)
      if (this._fungusLightFactors) for (const [l, f] of this._fungusLightFactors) if (l.visible) l.intensity *= f;
      return;
    }
    this._fungusT = 0.1;
    const levels = this.reduceFx()
      ? clusters.map(() => 1)
      : this.fungusBlink.update(this.now, clusters.map((c) =>
          this.ants.some((a) => a.inGame && (a.state === 'down' || a.action?.kind === 'selfheal' || a.action?.kind === 'fungusrevive')
            && Math.hypot(a.x - c.x, a.y - c.y, a.z - c.z) < 4)));
    const lightFactor = new Map();
    clusters.forEach((c, i) => {
      const lv = levels[i];
      if (Math.abs((c._lv ?? 1) - lv) > 0.01) {
        c._lv = lv;
        if (c.capMat) c.capMat.emissiveIntensity = 0.9 * lv;
        if (c.glowMat) c.glowMat.opacity = c.glowBase * lv;
      }
      if (c.light) {
        const f = lightFactor.get(c.light) || { sum: 0, n: 0 };
        f.sum += lv; f.n++;
        lightFactor.set(c.light, f);
      }
    });
    // luz compartilhada (jardim) dimma na média dos trechos dela
    this._fungusLightFactors = new Map([...lightFactor].map(([l, f]) => [l, f.sum / f.n]));
    for (const [l, f] of this._fungusLightFactors) if (l.visible) l.intensity *= f;
  }

  // luz que falha: fungos e lanterna piscam com o monstro perto; às vezes a lanterna apaga
  flicker(dt, v) {
    const m = this.monster, now = this.now;
    const fl = (o, k) => {
      o.userData.ft = (o.userData.ft || 0) - dt;
      if (o.userData.ft <= 0) {
        o.userData.ft = 0.04 + Math.random() * 0.12;
        o.userData.fv = Math.random() < k * 0.55 ? 0.08 + Math.random() * 0.3 : 1 - Math.random() * k * 0.35;
      }
      return o.userData.fv ?? 1;
    };
    // só as luzes do mapa mais próximas ficam acesas (cada PointLight custa
    // em todo fragmento); o resto vira só o brilho do sprite. Reavalia 3x/s.
    this._lightT = (this._lightT || 0) - dt;
    if (this._lightT <= 0) {
      this._lightT = 0.3;
      const cap = settings.quality === 'low' ? 2 : settings.quality === 'retro' ? 3 : settings.quality === 'high' ? 6 : 3;
      const sorted = [...this.mapLights].sort((a, b) =>
        ((a.userData.pos.x - v.x) ** 2 + (a.userData.pos.y - v.y) ** 2 + (a.userData.pos.z - v.z) ** 2)
        - ((b.userData.pos.x - v.x) ** 2 + (b.userData.pos.y - v.y) ** 2 + (b.userData.pos.z - v.z) ** 2));
      sorted.forEach((l, i) => {
        const p = l.userData.pos;
        const d2 = (p.x - v.x) ** 2 + (p.y - v.y) ** 2 + (p.z - v.z) ** 2;
        l.visible = i < cap && d2 < 24 * 24;
      });
    }
    for (const l of this.mapLights) {
      if (!l.visible) continue;
      const p = l.userData.pos, k = m.camo ? 0 : clamp(1 - Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z) / 14, 0, 1);
      l.intensity = l.userData.base * (k > 0 ? fl(l, k) : 1);
    }
    this.updateFungusBlink(dt);
    const lamp = this.lamp;
    if (this.role === 'monster') { lamp.intensity = lamp.userData.base; return; }
    const k = m.camo || !v.inGame || this.reduceFx() ? 0 : clamp(1 - hyp(v, m) / 12, 0, 1);
    if (k > 0.45 && now > this.blackNext) {
      this.blackUntil = now + 0.7 + Math.random() * 1.3;
      this.blackNext = now + 9 + Math.random() * 10;
    }
    lamp.intensity = lamp.userData.base * (this.envLamp ?? 1) * (now < this.blackUntil ? 0.03 : k > 0 ? fl(lamp, k) : 1);
  }

  // v1.4.0: trilha de migalhas de cogumelo — só a formiga caída do jogador
  // vê, pelo caminho transitável até o tufo utilizável mais próximo, com
  // migalhas cada vez mais juntas (e maiores) perto do cogumelo. Instanciada
  // com teto, sem luz nova; recalcula no máx. 1x/s ou ao andar 2,5 m.
  updateCrumbs() {
    const L = this.local;
    const show = this.role === 'ant' && L.state === 'down';
    if (!show) { if (this.crumbMesh) this.crumbMesh.visible = false; this.crumbSpot = null; return; }
    const moved = !this.crumbFrom || Math.hypot(L.x - this.crumbFrom.x, L.z - this.crumbFrom.z) > 2.5;
    const stale = this.now - (this.crumbAt || -9) > 1 || moved ||
      (this.crumbSpot && this.now < (this.crumbSpot.cooldownUntil || 0));
    if (!stale && this.crumbMesh) { this.crumbMesh.visible = this.crumbMesh.count > 0; return; }
    this.crumbAt = this.now;
    this.crumbFrom = { x: L.x, z: L.z };
    const target = this.fungusTarget(L);
    this.crumbSpot = target?.spot || null;
    if (!this.crumbMesh) {
      const geo = new THREE.SphereGeometry(0.055, 7, 5);
      geo.scale(1, 0.55, 1);
      this.crumbMesh = new THREE.InstancedMesh(geo,
        new THREE.MeshBasicMaterial({ color: 0xa8ffd0, transparent: true, opacity: 0.92, depthWrite: false }), 240);
      this.crumbMesh.frustumCulled = false;
      this.crumbMesh.renderOrder = 4;
      this.crumbMesh.userData.noLook = true;
      this.scene.add(this.crumbMesh);
      this._crumbDummy = new THREE.Object3D();
    }
    const pts = target ? crumbPoints(target.path) : [];
    const dummy = this._crumbDummy;
    pts.forEach((pt, i) => {
      dummy.position.set(pt.x, pt.y, pt.z);
      dummy.rotation.set(0, i * 2.399, 0); // giro áureo: migalha não é grade
      const sc = 0.65 + (1 - pt.remain) * 1.15; // cresce chegando no cogumelo
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      this.crumbMesh.setMatrixAt(i, dummy.matrix);
    });
    this.crumbMesh.count = pts.length;
    this.crumbMesh.instanceMatrix.needsUpdate = true;
    this.crumbMesh.visible = pts.length > 0;
  }

  // "da Aranha" / "do Escorpião"
  monsterOf() {
    const n = this.monster.def.name;
    return (['Aranha', 'Lacraia', 'Vespa'].includes(n) ? 'da ' : 'do ') + n;
  }

  render(dt) {
    const v = this.viewer();
    this.stepDirt(dt);
    this.flicker(dt, v);
    this.updateCrumbs();
    const monsterLocal = this.role === 'monster';
    for (const e of this.entities) {
      const mdl = e.model;
      if (e.kind === 'ant' && (!e.inGame || e.state === 'buried')) { mdl.root.visible = false; continue; }
      mdl.root.visible = (e !== v || e.state === 'escaping') && !e.hidden;
      mdl.root.position.set(e.x, e.y + (e.lift || 0), e.z);
      mdl.root.rotation.y = e.yaw;
      // fase do ataque p/ pose legível; na investida o corpo fica no golpe
      const atkPhase = e.kind === 'monster'
        ? e.lungeT > 0 ? 0.55 : e.atkT >= 0 ? Math.min(e.atkT, 1) : -1
        : -1;
      mdl.animate(dt, e.speedNow, e.kind === 'ant' ? 9 : 3.5, e.kind === 'ant' ? 0.45 : 0.35, atkPhase, e.atkSide || -1, this.reduceFx(), e.atkCombo || 0);
      if (e.sting && mdl.tail) { const th = this.stingTail(e); if (th !== null) { mdl.tail.rotation.x = th; mdl.tail.rotation.y = 0; } } // v2.2 ferrão por cima
      if (e.kind === 'ant') {
        setXray(mdl, monsterLocal && (this.now < (e.wrapRevealUntil || 0) || (this.now < e.revealUntil && hyp(e, v) < 18) || (e.state === 'down' && hyp(e, v) < 14) || (e.alive && !e.hidden && this.senses(v, e))));
        if (e.feigning) mdl.root.position.y += 0.46; // de barriga pra cima
        mdl.root.rotation.z = e.feigning ? Math.PI : e.state === 'down' ? 1.3 : e.state === 'carried' ? 1.6 + Math.sin(this.now * 14) * 0.25 : e.collecting || e.action ? Math.sin(this.now * 18) * 0.05 : 0;
        if (e.state === 'carried') mdl.root.rotation.y = this.monster.yaw + Math.PI / 2;
        if (e.wrapped) { mdl.root.position.y += 0.75 + 0.45; mdl.root.rotation.z = Math.PI + Math.sin(this.now * 1.7) * 0.12; } // v2.2: pendurada de cabeça pra baixo
      } else {
        // v1.4.0: longe no escuro o corpo some (só olhos vermelhos, com
        // oclusão); perto, corpo inteiro. Camuflagem continua valendo perto.
        const darkA = monsterLocal ? 1 : monsterDarkAlpha(hyp(e, v));
        const bodyA = !monsterLocal && e.camo ? Math.min(0.06, darkA) : darkA;
        setAlpha(mdl, Math.round(bodyA * 50) / 50); // quantiza: sem traverse à toa
        if (e.type === 'lacraia' && mdl.antennae) { // Buraco: só as antenas pra fora
          const tell = !monsterLocal && this.now < (e.burrowUntil || 0);
          for (const an of mdl.antennae) an.g.traverse((o) => { if (o.isMesh) { o.material.transparent = true; o.material.opacity = tell ? Math.max(darkA, hyp(e, v) < 7 ? 0.95 : 0) : bodyA; } });
        }
        if (mdl.shadow) mdl.shadow.visible = bodyA > 0.25;
        // olhos vermelhos: tamanho aparente mínimo — o glow cresce com a
        // distância (até 4x) para os dois pontinhos se lerem no fim do túnel,
        // sempre com oclusão (depthTest). Pulsa leve; perseguição/investida acende mais.
        if (mdl.eyeSprites) {
          const dEye = hyp(e, v);
          const chase = e.lungeT > 0 || e.speedNow > 3.4;
          const pulse = this.reduceFx() ? 1 : 0.88 + 0.12 * Math.sin(this.now * (chase ? 7 : 2.4));
          const kEye = Math.min(Math.max(dEye / 12, 1), 4) * (chase ? 1.25 : 1);
          for (const sp of mdl.eyeSprites) {
            sp.scale.setScalar(sp.userData.eyeBase * kEye);
            sp.material.opacity = Math.min(1, sp.userData.eyeOpacity * pulse * (chase ? 1.15 : 1)) * (!monsterLocal && e.camo ? 0.25 : 1);
          }
        }
        mdl.root.rotation.z = this.now < e.stunUntil ? Math.sin(this.now * 22) * 0.12 : 0;
        // braços/corpo/cauda do ataque vêm de mdl.animate(..., atkPhase)
        if (mdl.tongue) mdl.tongue.userData.set(e.tongueT >= 0 ? Math.sin(e.tongueT * Math.PI) * e.tongueLen : 0);
        if (mdl.hind && atkPhase < 0) mdl.hind.forEach((h) => (h.rotation.x = e.dashT > 0 || e.lungeT > 0 ? -0.8 : 0));
        if (mdl.wings) mdl.wings.forEach((w, i) => (w.rotation.z = Math.sin(this.now * 60 + i * Math.PI) * 0.35));
      }
    }
    // lugares de enterro: marcação vermelha só para o monstro jogador
    for (const s of this.spots) {
      s.mark.visible = monsterLocal && !!this.local.carrying && !s.ant;
      s.mark.material.color.set(settings.colorblind ? 0xff8c1a : 0xff3a20);
      s.mark.material.opacity = this.local.carrying ? 0.75 + Math.sin(this.now * 6) * 0.2 : 0.25;
    }
    for (const it of this.items) if (!it.gone) it.mesh.rotation.y += dt * 1.5;
    for (const h of this.hides) {
      if (h.shake > 0) h.shake = Math.max(0, h.shake - dt);
      h.group.rotation.z = Math.sin(this.now * 40) * h.shake * 0.12;
    }
    if (this.tracks)
      for (const tr of this.tracks) {
        const k = 1 - (this.now - tr.t) / TRACK_TIME;
        tr.mesh.visible = tr.puff.visible = k > 0;
        if (k > 0) {
          tr.mesh.material.opacity = k * (tr.run ? 0.7 : 0.45);
          const u = 1 - k;
          tr.puff.position.y = tr.y0 + 0.15 + u * 1.1;
          tr.puff.position.x += Math.sin(this.now * 2 + tr.wob) * dt * 0.15;
          tr.puff.scale.setScalar(0.35 + u * 0.9);
          tr.puff.material.opacity = Math.min(1, u * 8) * k * (tr.run ? 0.55 : 0.35);
        }
      }
    // rainha respira
    if (this.map.queenModel) this.map.queenModel.root.scale.y = 5 * (1 + Math.sin(this.now * 0.9) * 0.025);

    // casulo: casca 3D de terra/seda parada no mundo em volta de quem está enterrada
    // (v2.3.14: antes era um filtro de tela que girava junto com a câmera)
    {
      const inCocoon = v === this.local && v.state === 'buried' && !!v.spot;
      if (inCocoon && this.cocoonShell === undefined) { try { this.cocoonShell = new CocoonShell(this.scene); } catch { this.cocoonShell = null; } } // sem WebGL/canvas (testes): segue sem casca
      if (this.cocoonShell) {
        const s = v.spot;
        const pos = inCocoon ? (this._cocoonPos || (this._cocoonPos = new THREE.Vector3())).set(s.x + s.nx * 0.3, s.y + 0.55, s.z + s.nz * 0.3) : null;
        this.cocoonShell.update(inCocoon, pos, inCocoon ? s : null, inCocoon ? 1 - v.buryT / BURY_TIME : 0, this.now, this.reduceFx());
      }
      const u = this.look.post?.uniforms?.cocoon;
      if (u) u.value = 0;
    }
    // zumbido da vespa: visão escurece
    this.updateEnv(dt, v);
    this.scene.fog.density = this.baseFog * (this.envFog || 1) * (v.kind === 'ant' && this.now < v.dazeUntil ? 2.6 : 1);
    // desempenho: não desenha além de onde a névoa já cobre ~97% (corta centenas
    // de chamadas de desenho; o fundo tem a cor da névoa, então não aparece corte)
    const farFog = clamp(1.9 / Math.max(this.scene.fog.density, 0.005), 28, 90);
    if (Math.abs(this.camera.far - farFog) > 1.5) { this.camera.far = farFog; this.camera.updateProjectionMatrix(); }
    // câmera
    const cam = this.camera;
    const bob = v.model ? Math.sin(v.model.walk) * (v.kind === 'ant' ? 0.025 : 0.05) * Math.min(v.speedNow / 3, 1) : 0;
    if (v.state === 'buried') {
      const s = v.spot;
      cam.position.set(s.x + s.nx * 0.3, s.y + 0.55, s.z + s.nz * 0.3);
    } else {
      let eye = v.eye;
      if (v.hidden) eye = 0.3;
      if (v.state === 'down') eye = 0.18;
      if (v.state === 'carried') eye = 0.15;
      if (v.wrapped) eye = 0.75 + 0.2; // pendurada no fio
      if (v.slideT > 0) eye -= 0.17 * Math.min(1, v.slideT / 0.15);
      cam.position.set(v.x, v.y + (v.lift || 0) + eye + bob, v.z);
      if (!this.reduceFx() && this.now < (this.shakeUntil || 0)) { cam.position.x += (Math.random() - 0.5) * 0.08; cam.position.y += (Math.random() - 0.5) * 0.08; }
      if (v.hidden) { cam.position.x += v.hidden.nx * 0.35; cam.position.z += v.hidden.nz * 0.35; }
    }
    // desabamento: a terra treme cada vez mais
    // última formiga põe collapseEnd = Infinity: sem isso a câmera virava NaN (tela preta/som mudo)
    if (!this.reduceFx() && this.collapseStarted && Number.isFinite(this.collapseEnd) && this.collapseLen > 0 && this.collapseEnd > this.now) {
      const k = 0.012 + 0.04 * (1 - (this.collapseEnd - this.now) / this.collapseLen);
      cam.position.x += (Math.random() - 0.5) * k;
      cam.position.y += (Math.random() - 0.5) * k;
      cam.position.z += (Math.random() - 0.5) * k;
    }
    if (v.state === 'escaping' && v === this.local) {
      // câmera fica pra trás vendo a formiga subir pra luz
      const t = v.escapeTo;
      const ey = v.escapeYaw ?? v.yaw;
      cam.position.set(t.x - fwdX(ey) * 3.2, v.escapeFrom.y + 1.1, t.z - fwdZ(ey) * 3.2);
      cam.lookAt(v.x, v.y + 0.4, v.z);
    } else {
      cam.rotation.y = v.yaw;
      cam.rotation.x = v === this.local ? v.pitch : 0;
    }
    cam.rotation.z = !this.reduceFx() && v === this.local && v.kind === 'monster' && v.atkT >= 0
      ? (v.atkSide || -1) * Math.sin(Math.min(v.atkT, 1) * Math.PI) * 0.055 : 0;
    if (v === this.local && v.wrapped) cam.rotation.z = Math.PI + (this.reduceFx() ? 0 : Math.sin(this.now * 1.7) * 0.08); // v2.2: de cabeça pra baixo
    // velocidade: o campo de visão abre correndo e deslizando; impacto treme
    if (this.baseFov === undefined) this.baseFov = cam.fov;
    const fast = !this.reduceFx() && v === this.local && v.inGame ? (v.slideT > 0 ? 8 : v.running && v.speedNow > 2 ? 4 : 0) : 0;
    const fov = cam.fov + (this.baseFov + fast - cam.fov) * Math.min(1, dt * 6);
    if (Math.abs(fov - cam.fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
    // v1.7.0: carregada (e jumpscare) — câmera nas garras olhando o ROSTO
    // do monstro, por espécie, sem atravessar a cabeça. O jumpscare avança
    // até a pose de transporte nos primeiros 0,35 s: transição contínua,
    // sem corte, e o rosto continua enquadrado durante todo o transporte.
    const scareOn = this.scareUntil > this.now && v === this.local;
    if (v === this.local && (v.state === 'carried' || scareOn)) {
      const m = this.monster, dur = this.scareDur || 0.75;
      const el = scareOn ? dur - (this.scareUntil - this.now) : 1;
      const advance = scareOn ? 0.55 * (1 - Math.min(1, el / 0.35)) : 0;
      const pose = carriedCameraPose(m, this.now, this.reduceFx(), advance);
      const sh = scareOn && !this.reduceFx() ? 0.05 * Math.max(0, 1 - el / dur) : 0;
      cam.position.set(
        pose.cam.x + (Math.random() - 0.5) * sh,
        pose.cam.y + (Math.random() - 0.5) * sh,
        pose.cam.z + (Math.random() - 0.5) * sh,
      );
      cam.lookAt(pose.face.x, pose.face.y, pose.face.z);
      if (v.state === 'carried') {
        cam.rotateY(v.carryLookYaw || 0);
        cam.rotateX(v.carryLookPitch || 0);
      }
      cam.rotation.z += pose.roll + (scareOn && !this.reduceFx() ? Math.sin(this.now * 50) * 0.05 * Math.max(0, 1 - el / dur) : 0);
      m.model.root.visible = true;
    }
    const showVm = v === this.local && v.state !== 'carried' && (v.kind === 'monster' || (v.alive && !v.hidden));
    this.viewmodel.visible = showVm;
    if (!this.vmEgg) {
      this.vmEgg = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshLambertMaterial({ color: 0xf4ecd6, emissive: 0x5a4c2a, flatShading: true }));
      this.vmEgg.scale.set(0.075, 0.1, 0.075);
      this.vmEgg.position.set(0, -0.2, -0.42);
      this.vmEgg.userData.looked = true;
      this.camera.add(this.vmEgg);
    }
    this.vmEgg.visible = showVm && v.kind === 'ant' && !!v.egg;
    if (showVm) {
      if (v.kind === 'ant') animateViewmodel(this.viewmodel, v.collecting || v.action ? (this.now * 3) % 1 : 0, bob * 0.5);
      else {
        animateViewmodel(this.viewmodel, v.lungeT > 0 ? 0.55 : v.atkT >= 0 ? Math.min(v.atkT, 1) : 0, bob * 0.5, v.atkSide || -1, this.reduceFx(), v.atkCombo || 0);
        if (this.viewmodel.userData.stinger) { const th = v.sting ? this.stingTail(v) : null; const st = this.viewmodel.userData.stinger; st.rotation.x = th !== null ? th * 0.32 : Math.sin(this.now * 1.4) * 0.05; st.rotation.y = th !== null && th < 0 ? -th * 0.45 : 0; }
        if (this.viewmodel.userData.tongue) this.viewmodel.userData.tongue.userData.set(v.tongueT >= 0 ? Math.sin(v.tongueT * Math.PI) * v.tongueLen : 0);
      }
    }

    // ovos
    const L = this.local;
    const help = this.role === 'ant' && L.alive ? this.helpTarget(L) : null;
    const aim = this.role === 'ant' && L.alive && (!help || help.kind === 'selfheal') ? this.aimEgg(L) : null;
    for (const egg of this.eggs) {
      if (egg.taken) continue;
      // sem x-ray de ovo para ninguém: contorno/halo sempre com depthTest
      egg.outline.visible = egg === aim;
      egg.outline.material.depthTest = true;
      egg.outline.material.color.set(settings.colorblind ? 0xff8c1a : 0xffd34d);
      egg.outline.renderOrder = 0;
      egg.halo.material.depthTest = true;
      egg.halo.material.opacity = 0.35 + Math.sin(this.now * 2 + egg.x) * 0.15;
    }

    // medo
    let fear = 0;
    if (!monsterLocal && v.inGame && v.state !== 'carried') {
      const d = hyp(v, this.monster);
      fear = this.monster.camo ? 0 : clamp(1 - d / this.terrorRadius(), 0, 1);
    }
    if (v.state === 'buried') fear = Math.max(fear, 1 - v.buryT / BURY_TIME);
    this.sfx.heart(dt, fear);
    // formiga: tela avermelhando e pulsando no ritmo do coração com o monstro chegando
    if (!monsterLocal) {
      this.dangerPh = (this.dangerPh || 0) + dt * (70 + fear * 90) / 60;
      const pulse = Math.pow(0.5 + 0.5 * Math.cos(this.dangerPh * Math.PI * 2), 3);
      this.look.danger(fear > 0.05 ? fear : 0, pulse);
    }
    // música de perseguição: formiga perto do monstro que a vê / monstro perseguindo alguém
    let chase = 0;
    if (!monsterLocal && v.alive && !v.hidden) chase = hyp(v, this.monster) < this.terrorRadius() && this.map.sees(this.monster, v) ? fear * 1.4 : fear * 0.4;
    else if (monsterLocal) {
      for (const a of this.ants) if (a.alive && !a.hidden) chase = Math.max(chase, clamp(1 - hyp(a, v) / 10, 0, 1) * (this.map.sees(v, a) ? 1 : 0));
    }
    // v1.6.0: loop de proximidade do Mateus sempre tocando; volume pela
    // distância (jogador monstro: constante baixo, sem radar grátis).
    // Parede/andar no meio abafa (lowpass). O drone de perseguição abaixa
    // conforme o loop sobe, para não virar lama sonora.
    const proxGain = (this.intro && !this.intro.done ? 0 : monsterLocal ? PROXIMITY_MONSTER_GAIN : proximityGain(hyp(v, this.monster))) * (this.waterfall?.near(v) ? 0.35 : 1); this.waterfall?.update();
    const proxMuffle = !monsterLocal && proxGain > 0 && !this.map.sees(v, this.monster) ? 1 : 0;
    this.sfx.proximity?.(proxGain, proxMuffle);
    this.sfx.chase(dt, clamp(chase * (1 - Math.min(1, proxGain / 0.62) * 0.45), 0, 1));
    this.sfx.ambient(dt);
    this.sfx.listen(cam);
    // (a trilha de fundo que tocava sempre foi tirada a pedido; sobra o drone de perseguição)
    if (!monsterLocal) this.monsterSounds(dt, v);
    // heartbeat direcional: ângulo relativo do monstro + intensidade (UI pode desenhar seta/pulso)
    const dAng = Math.atan2(this.monster.x - v.x, this.monster.z - v.z) - v.yaw;
    this.danger = { angle: dAng, intensity: fear, fear };
    if (!monsterLocal && v.inGame) this.ui.dangerDir?.(dAng, fear);
    // v1.8.3 tensão: "o predador está te observando" — olhar sustentado do
    // monstro de longe e em silêncio (src/tension.js). Checa a 4 Hz pra não
    // pesar no celular fraco; uma frase curta, sem direção nem distância.
    if (!monsterLocal && v.inGame && v.alive && v.state !== 'carried' && v.state !== 'buried' && v.state !== 'down') {
      this.watchedT = (this.watchedT || 0) - dt;
      if (this.watchedT <= 0) {
        this.watchedT = 0.25;
        const m = this.monster, dist = hyp(v, m);
        const angle = angDiff(m.yaw, yawTo(v.x - m.x, v.z - m.z));
        const gaze = watchedGaze({ dist, angle, los: dist <= 20 && Math.abs(angle) <= 0.6 && this.map.sees(m, v),
          camo: m.camo, running: m.running, carrying: !!m.carrying, lunging: m.lungeT > 0,
          stunned: this.now < m.stunUntil, hidden: !!v.hidden });
        if ((this.watched ||= new WatchedTracker()).update(this.now, gaze))
          this.ui.toast('O predador está te observando…', 'bad', 2.2);
      }
    }
    this.ui.updateHud(this, {
      aim, help: aim ? null : help, fear, viewer: v, markers: this.markers(v), camera: cam,
      danger: this.danger,
      slideReadyIn: Math.max(0, (v.slideReady || 0) - this.now),
      collapseIn: this.collapseEnd !== null && isFinite(this.collapseEnd) ? Math.max(0, this.collapseEnd - this.now) : null,
      collapseWarnIn: this.collapseWarnUntil && !this.collapseStarted ? Math.max(0, this.collapseWarnUntil - this.now) : null,
      hatchReopenIn: !this.hatch.open && this.hatch.reopenAt > this.now ? this.hatch.reopenAt - this.now : null,
      escapeGoal: this.escapeGoal(),
    });
    if (this.intro && !this.intro.done) this.intro.frame(cam);
    this.lightSlots.balance();
    // pré-compila todos os materiais uma vez (durante a abertura): sem isso o
    // primeiro aparecimento do monstro/efeito compila na hora e a tela engasga
    if (!this._precompiled && this.look.post?.rt && this.renderer.compileAsync) {
      this._precompiled = true;
      const r = this.renderer, prev = r.getRenderTarget();
      // a abertura é descartada ao terminar: fica de fora (senão o three.js
      // procura material já descartado e solta erro no console)
      const ig = this.intro?.group, igVis = ig ? ig.visible : true;
      if (ig) ig.visible = false;
      r.setRenderTarget(this.look.post.rt);
      r.compileAsync(this.scene, cam).catch(() => {});
      r.setRenderTarget(prev);
      if (ig) ig.visible = igVis;
    }
    this.look.render(this.scene, cam, dt, this.now);
    if (this.snapAt !== null && this.now >= this.snapAt) this.takeSnap();
  }

  // biomas e regiões escuras/claras: neblina, luz ambiente e partículas
  // acompanham onde a câmera está (transição suave entre regiões)
  updateEnv(dt, v) {
    const map = this.map;
    if (!map.biomes) return;
    const p = this.intro && !this.intro.done && this.intro.camPos ? this.intro.camPos : v;
    const C = () => new THREE.Color();
    const E = this._env || (this._env = { fog: C(), sky: C(), gnd: C(), lamp: C(), tfog: C(), tsky: C(), tgnd: C(), tlamp: C(), tmp: C(), hemi: 0, themi: 0, lampMul: 1, tlampMul: 1, fogMul: 1, tfogMul: 1, light: 1, tlight: 1, fogB: 1, tfogB: 1, t: 0, init: false, th: null, bio: {} });
    E.t -= dt;
    if (E.t <= 0) {
      E.t = 0.15;
      const b = map.biomeAt(p.x, p.y + 0.5, p.z, E.bio);
      const A = map.biomes[b.a].th, B = map.biomes[b.b].th, w = 1 - b.t;
      E.tfog.set(A.fog).lerp(E.tmp.set(B.fog), w);
      E.tsky.set(A.hemiSky).lerp(E.tmp.set(B.hemiSky), w);
      E.tgnd.set(A.hemiGround).lerp(E.tmp.set(B.hemiGround), w);
      E.tlamp.set(A.lamp).lerp(E.tmp.set(B.lamp), w);
      E.themi = A.hemi * b.t + B.hemi * w;
      const lum = map.lumAt(p.x, p.y + 0.5, p.z);
      const mon = this.role === 'monster';
      // escuro: neblina fecha (formiga só vê o que está perto); claro: abre
      E.tfogMul = lum < 0 ? 1 - lum * (mon ? 0.9 : 2.2) : 1 - lum * 0.4;
      E.tlight = lum < 0 ? 1 + lum * 0.7 : 1 + lum * 0.8;
      E.tfogB = lum < 0 ? 1 + lum * 0.7 : 1 + lum * 0.9;
      E.tlampMul = lum < 0 ? 1 + lum * 0.6 : 1 + lum * 0.15;
      const ist = this.look.st;
      if (ist.fresh) {
        // identidade visual: cor de neblina/ambiente dela em todos os biomas (claro/escuro do lugar continua)
        E.tfog.set(ist.fog[0]);
        E.tsky.set(ist.hemi[0]);
        E.tgnd.set(ist.hemi[1]);
        E.themi = Math.max(E.themi, ist.hemi[2] * 0.7);
        if (identLamp(ist) != null) E.tlamp.set(identLamp(ist));
      }
      if (A !== E.th) {
        const first = !E.th;
        E.th = A;
        this.ambience.setTheme(A);
        if (!first && (!this.intro || this.intro.done)) this.enterBiome(A);
      }
    }
    const k = E.init ? Math.min(1, dt * 1.6) : 1;
    E.init = true;
    E.fog.lerp(E.tfog, k); E.sky.lerp(E.tsky, k); E.gnd.lerp(E.tgnd, k); E.lamp.lerp(E.tlamp, k);
    E.hemi += (E.themi - E.hemi) * k;
    E.fogMul += (E.tfogMul - E.fogMul) * k;
    E.light += (E.tlight - E.light) * k;
    E.fogB += (E.tfogB - E.fogB) * k;
    E.lampMul += (E.tlampMul - E.lampMul) * k;
    this.envLamp = E.lampMul;
    this.scene.fog.color.copy(E.fog).multiplyScalar(E.fogB);
    if (this.scene.background?.isColor) this.scene.background.copy(this.scene.fog.color);
    this.hemi.color.copy(E.sky);
    this.hemi.groundColor.copy(E.gnd);
    this.hemi.intensity = E.hemi * E.light;
    if (this.role !== 'monster') this.lamp.color.copy(E.lamp);
    this.envFog = E.fogMul;
  }

  enterBiome(th) {
    if (this.role === 'ant' && !this.local.inGame) return;
    this.biomeShown = { name: th.name, at: performance.now() };
    this.ui.place(th.name);
    this.caption(`[região: ${th.name}]`);
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.look.resize();
  }

  dispose() {
    this.net?.dispose();
    this.intro?.dispose();
    this.scene.traverse((o) => {
      o.geometry && o.geometry.dispose();
      if (o.material) [].concat(o.material).forEach((m) => m.dispose());
    });
    this.look.post.rt.dispose();
  }
}

function leafTexture(fill = '#3f7a24', vein = '#a6d46a', stage = 0) {
  const c = canvas(256, 256, (g, w) => {
    g.translate(w / 2, w / 2);
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(0, -122);
    g.bezierCurveTo(115, -80, 120, 70, 0, 124);
    g.bezierCurveTo(-120, 70, -115, -80, 0, -122);
    g.fill();
    g.strokeStyle = vein;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(0, -118);
    g.lineTo(0, 120);
    g.stroke();
    g.lineWidth = 2;
    for (let k = -90; k < 100; k += 24)
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(0, k);
        g.quadraticCurveTo(s * 40, k - 10, s * 85, k - 34);
        g.stroke();
      }
    g.fillStyle = 'rgba(20,40,10,.35)';
    for (let i = 0; i < 40; i++) g.fillRect((Math.random() - 0.5) * 160, (Math.random() - 0.5) * 200, 5, 5);
    // v1.5.0 desgaste por estágio (determinístico p/ ler dos dois lados):
    // 1 = marcas de arranhão, 2 = buracos, 3 = buracos maiores + bordas rasgadas
    if (stage >= 1) {
      for (const [x, y, len, ang] of [[-46, -58, 74, 0.7], [-28, -66, 82, 0.7], [22, 6, 78, 0.65], [42, -2, 70, 0.65], [-58, 42, 62, 0.75]]) {
        g.strokeStyle = 'rgba(230,245,190,.85)';
        g.lineWidth = 5;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); g.stroke();
        g.strokeStyle = 'rgba(24,44,12,.8)';
        g.lineWidth = 2;
        g.beginPath(); g.moveTo(x + 3, y + 3); g.lineTo(x + 3 + Math.cos(ang) * len, y + 3 + Math.sin(ang) * len); g.stroke();
      }
    }
    if (stage >= 2) {
      g.globalCompositeOperation = 'destination-out';
      const holes = stage >= 3
        ? [[-34, -34, 26, 17], [38, 22, 30, 20], [-8, 66, 24, 16], [52, -64, 20, 14], [-62, 30, 18, 13]]
        : [[-30, -28, 17, 12], [34, 28, 19, 13], [4, 72, 14, 10]];
      for (const [x, y, rx, ry] of holes) {
        g.beginPath(); g.ellipse(x, y, rx, ry, 0.5, 0, 6.29); g.fill();
      }
      if (stage >= 3) {
        // rasgos nas bordas
        for (const [x, y, dx, dy] of [[-104, -30, 44, 16], [102, 18, -48, 20], [-70, 104, 30, -42], [66, -108, -26, 44]]) {
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx, y + dy); g.lineTo(x + dx * 0.4, y + dy + 26); g.closePath(); g.fill();
        }
      }
      g.globalCompositeOperation = 'source-over';
    }
    if (stage >= 3) { g.fillStyle = 'rgba(30,34,10,.28)'; g.fillRect(-128, -128, 256, 256); }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const arrow = (dy) => (dy > 1.2 ? ' ↑ em cima' : dy < -1.2 ? ' ↓ embaixo' : '');

function webTexture() {
  const c = canvas(256, 256, (g, w) => {
    g.strokeStyle = 'rgba(240,240,240,0.9)';
    g.lineWidth = 1.5;
    const cx = w / 2;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.beginPath();
      g.moveTo(cx, cx);
      g.lineTo(cx + Math.cos(a) * cx, cx + Math.sin(a) * cx);
      g.stroke();
    }
    for (let r = 12; r < cx; r += 12) {
      g.beginPath();
      for (let i = 0; i <= 12; i++) {
        const a = (i / 12) * Math.PI * 2, rr = r + Math.sin(i * 3) * 2;
        i ? g.lineTo(cx + Math.cos(a) * rr, cx + Math.sin(a) * rr) : g.moveTo(cx + Math.cos(a) * rr, cx + Math.sin(a) * rr);
      }
      g.stroke();
    }
  });
  return new THREE.CanvasTexture(c);
}
