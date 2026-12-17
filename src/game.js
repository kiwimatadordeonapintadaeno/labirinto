// A partida: entidades, regras, habilidades dos monstros, ovos, enterro/resgate, saída e câmera.
//
// Estados da formiga:
//   ok -> hurt (1 golpe) -> down (2º golpe, caída) -> carried (monstro carregando)
//   -> buried (enterrada na parede, 30 s para desenterrarem) -> caught (eliminada)
//   escaped = fugiu pela saída
import * as THREE from 'three';
import { AntMap, TOP, LANDMARKS, LEVEL_NAMES, glowTexture } from './map.js';
import { makeAnt, makeCocoon, makeWallMound, builders, makeViewmodel, animateViewmodel, setXray, setAlpha } from './models.js';
import {
  MON_SPRINT, PING_EVERY, PING_TIME, MISS_CD, LUNGE_RANGE, LUNGE_SPEED, PLAYER_MONSTER_SPEED, TRACK_RANGE, TRACK_TIME,
  ANT, EGGS, EGG_TIME, EGG_REACH, TERROR_RADIUS, ESCAPE_RADIUS, BOT_MONSTER_SPEED, ANT_NAMES, ANT_COLORS, ANT_COUNT, MONSTERS,
  BURY_TIME, MAX_BURIALS, WIGGLE_PRESS, WIGGLE_DECAY, LIFT_TIME, DIG_TIME, RESCUE_REACH, CARRY_SPEED, BURIAL_SPOTS, VIEW,
  BITES_TO_DROP, BITE_CD, HEAL_TIME, SELF_HEAL_TIME, SHIELD_TIME, HIT_CD,
  ITEMS, ITEM_COUNT, SAP_SLOW, SAP_TIME, SPORE_STUN, HIDES, HIDE_REACH, SEARCH_MISS_CD, LEAF_DOORS, LEAF_HP, TWIGS, TWIG_HP, TWIG_STUN, BREAK_CD,
  EXIT_DIG_TIME, COLLAPSE_TIME, LATE_COLLAPSE_AT, LATE_COLLAPSE_TIME, HATCH_REACH,
} from './config.js';
import { AntBot, MonsterBot } from './ai.js';
import { Look } from './look.js';
import { MatchEvents } from './events.js';
import { Tutorial } from './tutorial.js';
import { BurialTrails } from './trails.js';
import { Ambience } from './themes.js';
import { Juice, Burst } from './juice.js';

// deslizar, ovo pesado e fúria do monstro
const SLIDE = { time: 0.6, cd: 2.2, mult: 1.75, cost: 0.8 };
const EGG_SLOW = 0.85;
const DOWN_RECOVER = 40; // segundos caída até levantar sozinha
const FURY = { wait: 25, full: 60, max: 0.25 };
import { clamp, fwdX, fwdZ, yawTo, angDiff, rng, canvas } from './util.js';
import { emptyInput } from './controls.js';

const hyp = (a, b) => Math.hypot(a.x - b.x, (a.y || 0) - (b.y || 0), a.z - b.z);
const hyp2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Game {
  constructor({ renderer, ui, sfx, controls, role, monsterType, seed, onEnd, tutorial = false, balance = 0, coarse = false, themeId = null }) {
    Object.assign(this, { renderer, ui, sfx, controls, role, onEnd });
    this.now = 0;
    this.over = false;
    this.eggsTaken = 0;
    this.exitsPowered = false; // 7 ovos pegos: dá para cavar as saídas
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
    const mapMesh = this.map.buildMesh();
    look.mapMesh(mapMesh);
    scene.add(mapMesh);
    const before = new Set(scene.children);
    this.map.decorate(scene);
    this.mapLights = look.mapLights(scene, before);

    this.camera = new THREE.PerspectiveCamera(monsterView ? 80 : 74, innerWidth / innerHeight, 0.03, 90);
    this.camera.rotation.order = 'YXZ';
    scene.add(this.camera);
    const lamp = new THREE.PointLight(v.lampColor, v.lamp, v.lampRange, 1);
    lamp.position.set(0, 0.15, 0);
    this.camera.add(lamp);
    look.setup(scene, hemi, lamp, monsterView, this.theme);
    this.ambience = new Ambience(scene, this.theme, glowTexture());
    this.lamp = lamp;
    lamp.userData.base = lamp.intensity;
    this.blackUntil = 0;
    this.blackNext = 0;

    // ---- entidades ----
    const map = this.map, sp = map.spawnRoom;
    this.ants = [];
    for (let i = 0; i < ANT_COUNT; i++) {
      const name = role === 'ant' && i === 0 ? 'Você' : ANT_NAMES[i];
      const a = this.makeEntity('ant', { name, color: ANT_COLORS[i], idx: i });
      // duas rodas: 4 perto do centro, o resto em volta
      const inner = i < 4, ang = inner ? (i / 4) * Math.PI * 2 : ((i - 4) / (ANT_COUNT - 4)) * Math.PI * 2 + 0.4;
      const rr = inner ? 1.5 : 2.7;
      this.place(a, sp.x + Math.cos(ang) * rr, sp.f, sp.z + Math.sin(ang) * rr);
      a.yaw = this.R() * Math.PI * 2;
      a.model = makeAnt(ANT_COLORS[i]);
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
    m.bites = 0;
    m.lastBite = -99;
    m.stamina = MON_SPRINT.stamina;
    m.slideVX = m.slideVZ = 0;
    // monstro nasce perto das formigas (12–22 m, fora da vista delas), num lugar onde ele cabe
    const sp0 = { x: sp.x, y: sp.f + 0.5, z: sp.z };
    const near = map.rooms.filter((o) => {
      if (o === sp || o.role === 'exit' || o.kind === 'balcony') return false;
      const d = Math.hypot(o.x - sp.x, o.f - sp.f, o.z - sp.z);
      if (d < 12 || d > 22) return false;
      const n = map.nearestNode(o.x, o.f, o.z, 'mon', 3);
      return n && map.reach[n.i] && !map.los(sp0.x, sp0.y, sp0.z, o.x, o.f + 0.5, o.z);
    });
    const mr = near.length ? near[(this.R() * near.length) | 0] : ms;
    this.place(m, mr.x, mr.f, mr.z);
    this.nextPing = PING_EVERY;
    m.model = builders[monsterType]();
    look.character(m.model, monsterType, 'mon');
    scene.add(m.model.root);
    this.entities = [...this.ants, m];

    this.local = role === 'ant' ? this.ants[0] : m;
    for (const e of this.entities) if (e !== this.local) e.ctrl = e.kind === 'ant' ? new AntBot() : new MonsterBot();
    this.viewmodel = makeViewmodel(role === 'ant' ? 'ant' : monsterType);
    look.sweep(this.viewmodel, role === 'ant' ? 'ant' : 'mon');
    this.camera.add(this.viewmodel);
    this.spectate = null;

    this.makeEggs();
    this.events = new MatchEvents(this);
    this.monster.calmSince = 0;
    this.furyStep = 0;
    // equilíbrio automático: quem vem perdendo seguido ganha um bônus pequeno (nível -3..3)
    this.balance = tutorial ? 0 : balance;
    this.balAnt = 1 + Math.max(0, this.balance) * 0.04;
    this.balMon = 1 + Math.max(0, -this.balance) * 0.04;
    this.makeExits();
    this.makeHatch();
    this.makeSpots();
    this.makeObstacles();
    this.makeHides();
    this.makeItems();
    this.webTex = webTexture();
    ui.setupHud(this);
    this.tut = tutorial ? new Tutorial(this, coarse) : null;
    this.trails = new BurialTrails(this);
    this.juice = new Juice(role);
    this.burst = new Burst(this.scene, glowTexture());
    this.downs = [];
    setTimeout(() => ui.place(this.theme.name), 600);
    if (!tutorial) document.getElementById('tut').hidden = true;
    if (this.balance > 0) ui.toast(`Equilíbrio: o monstro ganhou ${this.balance + 1} seguidas · formigas ${Math.round((this.balAnt - 1) * 100)}% mais rápidas`, role === 'ant' ? 'good' : 'bad', 4);
    if (this.balance < 0) ui.toast(`Equilíbrio: as formigas ganharam ${-this.balance + 1} seguidas · monstro ${Math.round((this.balMon - 1) * 100)}% mais rápido`, role === 'monster' ? 'good' : 'bad', 4);
  }

  makeEntity(kind, o) {
    return {
      kind, ...o, x: 0, z: 0, y: 0, yaw: 0, pitch: 0, vy: 0, air: false, lift: 0,
      radius: ANT.radius, eye: ANT.eye, hp: 2, state: 'ok',
      stamina: ANT.stamina, exhausted: false, boostUntil: -1e9, safeUntil: -1e9, stuckUntil: -1e9, revealUntil: -1e9, shieldUntil: -1e9,
      atkReady: 0, recoverUntil: 0, atkT: -1, abilityReady: 3, camo: false, camoUntil: 0,
      dashT: 0, dashDur: 0.55, dashLift: 0.9, ability2Ready: 8, sprintUntil: -1e9, chargeUntil: -1e9, venomUntil: -1e9, armorUntil: -1e9, poisonUntil: -1e9, dazeUntil: -1e9, pullT: 0, stunUntil: -1e9, slowUntil: -1e9, item: null, tongueT: -1, tongueLen: 0, stepT: 0, speedNow: 0,
      rescue: 0, heal: 0, wiggle: 0, hidden: null, buryT: 0, burials: 0, spot: null, action: null, biteReady: 0,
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

  // ---------- ovos ----------
  makeEggs() {
    const map = this.map, R = this.R;
    // candidatos por andar: câmaras primeiro, depois entroncamentos e meio de túneis
    const byLevel = [[], [], []];
    for (const o of map.rooms) {
      if (o.role === 'spawn' || o.role === 'exit' || o.kind === 'balcony') continue;
      byLevel[o.level].push({ x: o.x, y: o.f, z: o.z, r: o.kind === 'junc' ? 1 : o.r * 0.6, big: o.kind !== 'junc' });
    }
    for (const t of map.tunnelMids) byLevel[t.level].push({ x: t.x, y: t.y, z: t.z, r: 0.8, big: false });
    for (const l of byLevel) {
      for (let i = l.length - 1; i > 0; i--) {
        const j = (R() * (i + 1)) | 0;
        [l[i], l[j]] = [l[j], l[i]];
      }
      l.sort((a, b) => b.big - a.big);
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
      s += hyp(egg, this.monster) < 8 ? 15 : 0;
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
    if (this.exitsPowered && R() < 0.6) {
      const ex = this.exits[(R() * this.exits.length) | 0];
      return { x: ex.x, y: ex.y, z: ex.z };
    }
    const left = this.eggs.filter((e) => !e.taken);
    if (left.length && R() < 0.65) {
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
  //   bite (morder o monstro que carrega alguém), lift, dig, heal (colega), selfheal (fungo)
  helpTarget(e) {
    const m = this.monster;
    if (m.carrying && m.carrying !== e && hyp(m, e) < m.radius + 1.4) return { kind: 'bite', target: m };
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
    const tw = this.twigNear(e);
    if (tw) return { kind: 'twig', target: tw };
    const it = this.itemNear(e);
    if (it && !this.aimEgg(e)) return { kind: 'pick', target: it };
    const hd = this.hideNear(e);
    if (hd && !hd.ant && !this.aimEgg(e)) return { kind: 'hide', target: hd };
    const ex = this.exitAt(e);
    if (ex) return { kind: 'exitdig', target: ex };
    if (e.state === 'hurt' && this.now >= e.poisonUntil && this.nearFungus(e)) return { kind: 'selfheal', target: e };
    return null;
  }

  nearFungus(e) {
    return (this.map.fungusSpots || []).some((s) => hyp(s, e) < 2.2);
  }

  // pegar o ovo: a formiga carrega (mais lenta) até a Câmara da Rainha
  takeEgg(egg, e) {
    egg.taken = true;
    egg.progress = 0;
    egg.group.visible = false;
    egg.claim = null;
    e.egg = egg;
    this.eggEvent = { t: this.now, x: egg.x, y: egg.floor, z: egg.z };
    e.revealUntil = this.now + 3;
    if (e === this.local) this.sfx.collect();
    else this.sfx.collectTick();
    if (!e.model.eggMesh) {
      const em = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf4ecd6, emissive: 0x6a5c3a, emissiveIntensity: 0.6, roughness: 0.35 }));
      em.scale.set(0.14, 0.19, 0.14);
      em.position.set(0, 0.42, -0.5);
      e.model.root.add(em);
      e.model.eggMesh = em;
    }
    e.model.eggMesh.visible = true;
    this.pts(e, 'obj', 150, 'Ovo pego');
    this.burst.emit(egg.x, egg.floor + 0.4, egg.z, 0xffe9a8, 40, 2.5, 3.5);
    if (!this.firstEgg) { this.firstEgg = true; this.juice.banner('PRIMEIRO OVO!', this.role === 'ant' ? '#ffd34d' : '#ff6a50'); }
    if (this.role === 'monster') this.ui.toast('Um ovo foi roubado! A formiga está revelada.', 'bad');
    else this.ui.toast(e === this.local ? 'Você pegou um ovo! Leve até a Câmara da Rainha' : `${e.name} pegou um ovo`);
  }

  // entregou na Câmara da Rainha
  deliverEgg(e) {
    const egg = e.egg;
    e.egg = null;
    egg.delivered = true;
    e.model.eggMesh && (e.model.eggMesh.visible = false);
    this.eggsTaken++;
    if (e === this.local) this.sfx.collect();
    if (this.role === 'monster') this.ui.toast(`Um ovo chegou na rainha (${this.eggsTaken}/${this.eggs.length})`, 'bad');
    else this.ui.toast(e === this.local ? `Ovo entregue à rainha! (${this.eggsTaken}/${this.eggs.length})` : `${e.name} entregou um ovo (${this.eggsTaken}/${this.eggs.length})`, 'good');
    this.pts(e, 'obj', 300, 'Ovo na rainha');
    this.burst.emit(e.x, e.y + 0.6, e.z, 0xffd34d, 60, 3, 5);
    if (this.eggsTaken >= this.eggs.length) {
      this.powerExits();
      this.juice.banner(this.role === 'ant' ? 'SAÍDAS LIBERADAS!' : 'ELAS VÃO FUGIR!', this.role === 'ant' ? '#58ffc8' : '#ff5a4a', 'cavem uma saída no andar de cima');
    }
  }

  // derrubada com ovo: ele cai no chão e pode ser pego de novo
  dropEgg(a) {
    const egg = a.egg;
    if (!egg) return;
    a.egg = null;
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
    for (let pass = 0; pass < 2 && this.spots.length < BURIAL_SPOTS; pass++)
      for (const o of rooms) {
        if (this.spots.length >= BURIAL_SPOTS) break;
        const s = this.findWallSpot(o, R);
        if (!s) continue;
        const pit = makeWallMound(false), mound = makeWallMound(true);
        const rot = Math.atan2(s.nx, s.nz);
        for (const g of [pit, mound]) {
          g.position.set(s.x + s.nx * 0.12, s.y, s.z + s.nz * 0.12);
          g.rotation.y = rot;
        }
        mound.visible = false;
        // marcação que só o monstro vê (através das paredes)
        const mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xff3a20, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
        mark.position.set(s.x + s.nx * 0.4, s.y + 1.3, s.z + s.nz * 0.4);
        mark.scale.set(1.6, 1.6, 1.6);
        mark.renderOrder = 20;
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
    const kinds = ['pa', 'pa'];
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
    const mat = new THREE.MeshStandardMaterial({ color: d.color, emissive: d.color, emissiveIntensity: kind === 'esporo' ? 0.9 : 0.35, roughness: kind === 'mel' || kind === 'seiva' ? 0.15 : 0.8 });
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
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: d.color, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    halo.scale.setScalar(0.7);
    halo.position.y = 0.18;
    g.add(m, halo);
    this.scene.add(g);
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
    if (a === this.local) { this.sfx.pickup(); this.ui.toast(`${ITEMS[it.type].name}: ${ITEMS[it.type].desc}`, 'good', 3.5); }
  }

  useItem(a) {
    const k = a.item;
    if (!k) return;
    const m = this.monster;
    if (k === 'pa') { if (a === this.local) this.ui.toast('A pá funciona sozinha: cave uma saída ou desenterre alguém', '', 2.5); return; }
    a.item = null;
    if (k === 'mel') {
      if (a.state === 'hurt' && this.now >= a.poisonUntil) { a.state = 'ok'; a.hp = 2; a.heal = 0; }
      a.stamina = ANT.stamina;
      a.exhausted = false;
      if (a === this.local) { this.sfx.collect(); this.ui.toast('Melada: curada e com fôlego', 'good', 2); }
    } else if (k === 'pedra') {
      // joga para onde está olhando; o barulho atrai o monstro
      const cp = Math.cos(a.pitch), dx = fwdX(a.yaw) * cp, dy = Math.sin(a.pitch) + 0.15, dz = fwdZ(a.yaw) * cp;
      let x = a.x, y = a.y + a.eye, z = a.z;
      for (let d = 0; d < 14; d += 0.3) {
        const nx = x + dx * 0.3, ny = y + dy * 0.3, nz = z + dz * 0.3;
        if (this.map.field(nx, ny, nz) < 0.05) break;
        x = nx; y = ny; z = nz;
      }
      const f = this.map.floorNear(x, z, y, 0.5, 20);
      const p = { x, y: f ?? y, z };
      this.eggEvent = { t: this.now, ...p, noise: true };
      this.noiseMark = { ...p, until: this.now + 4 };
      this.sfx.throwIt();
      setTimeout(() => this.near(p) && this.sfx.clack(), 250);
      if (a === this.local) this.ui.toast('Pedrinha jogada: o monstro vai ouvir lá', 'good', 2);
      if (this.role === 'monster') this.ui.toast('Barulho!', '', 1.5);
    } else if (k === 'seiva') {
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.9, 20), new THREE.MeshStandardMaterial({ color: 0xc8c030, emissive: 0x3a3a08, transparent: true, opacity: 0.85, roughness: 0.1, depthWrite: false }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(a.x, a.y + 0.05, a.z);
      this.scene.add(mesh);
      this.puddles.push({ x: a.x, y: a.y, z: a.z, mesh, until: this.now + 45 });
      this.sfx.splat();
      if (a === this.local) this.ui.toast('Seiva no chão: o monstro gruda se pisar', 'good', 2);
    } else if (k === 'esporo') {
      this.sfx.spore();
      if (a === this.local) this.ui.flashWhite?.();
      const vx = m.x - a.x, vz = m.z - a.z, d = Math.hypot(vx, vz);
      const facing = (vx * fwdX(a.yaw) + vz * fwdZ(a.yaw)) / Math.max(d, 0.01) > 0.55;
      if (d < 4.5 && facing && Math.abs(m.y - a.y) < 2 && this.map.sees(a, m) && !this.stunImmune(m, false)) {
        m.stunUntil = this.now + SPORE_STUN;
        if (m.camo) this.endCamo(m);
        if (m === this.local) this.ui.flashWhite?.();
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
    if (a === this.local) { this.controls.stopSprint(); this.ui.toast('Escondida no monte de folhas', '', 1.5); }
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
    m.atkT = 0;
    this.near(m) && this.sfx.swing();
    const a = h.ant;
    if (!a) {
      m.actReady = this.now + SEARCH_MISS_CD;
      m.recoverUntil = this.now + SEARCH_MISS_CD;
      if (m === this.local) this.ui.toast('Vazio...', '', 1.2);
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

  // ---------- obstáculos ----------
  // barreira atravessando o túnel: bloqueia só o monstro (formigas passam por baixo/por cima)
  makeObstacles() {
    const map = this.map, R = this.R;
    const mids = map.tunnelMids.filter((t) => t.len > 7);
    for (let i = mids.length - 1; i > 0; i--) {
      const j = (R() * (i + 1)) | 0;
      [mids[i], mids[j]] = [mids[j], mids[i]];
    }
    const leafTex = leafTexture();
    this.blockers = [];
    const used = [];
    const free = (p) => used.every((u) => hyp(u, p) > 7) && this.eggs.every((e) => hyp(e, p) > 3) && this.spots.every((s) => hyp(s, p) > 3);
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
      const b = { kind, ...p, dx: t.dx, dz: t.dz, half: w + 0.4, hp: kind === 'leaf' ? LEAF_HP : TWIG_HP, up: kind === 'twig', broken: false, nextHit: 0 };
      const g = new THREE.Group();
      g.position.set(p.x, p.y, p.z);
      g.rotation.y = Math.atan2(t.dx, t.dz);
      if (kind === 'leaf') {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 2 + 0.6, 2.6), new THREE.MeshStandardMaterial({ map: leafTex, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.8, emissive: 0x0c2a08 }));
        m.position.y = 1.1;
        g.add(m);
        b.mesh = m;
      } else {
        const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 1 });
        const stick = new THREE.Group();
        const main = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, w * 2 + 0.8, 7), wood);
        stick.add(main);
        for (const k of [-0.6, 0.4]) {
          const br = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.6, 5), wood);
          br.position.set(0.15, k * w, 0);
          br.rotation.z = -0.7;
          stick.add(br);
        }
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
  blocking(b) { return !b.broken && (b.kind === 'leaf' || !b.up); }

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
      if (m === this.local) this.ui.flash();
      this.pts(by, 'cor', 350, 'Graveto na cabeça!');
      if (by === this.local) this.juice.banner('NA CABEÇA!', '#ffd34d');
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
    } else if (by === this.local) this.ui.toast('Graveto derrubado: o monstro vai ter que quebrar', 'good', 2);
    else if (this.role === 'monster' && hyp(b, m) < 20) this.ui.toast('Um graveto caiu bloqueando o túnel', 'bad', 2);
  }

  // monstro bate na barreira
  hitBlocker(m, b) {
    if (this.now < b.nextHit) return;
    b.nextHit = this.now + BREAK_CD;
    b.hp -= m.type === 'lacraia' ? 2 : 1; // passiva Muitas patas
    m.atkT = 0;
    this.near(b) && (b.kind === 'leaf' ? this.sfx.web() : this.sfx.swing());
    if (b.mesh) b.mesh.scale.set(1, 0.4 + 0.6 * (b.hp / LEAF_HP), 1);
    if (b.stick) b.stick.rotation.y = (this.R() - 0.5) * 0.3;
    if (b.hp > 0) return;
    b.broken = true;
    b.group.visible = false;
    this.near(b) && this.sfx.hit();
    m.recoverUntil = this.now + 0.4;
    if (m === this.local) this.ui.toast(b.kind === 'leaf' ? 'Porta de folha rasgada' : 'Graveto quebrado', 'good', 1.5);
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
    for (const ex of this.exits) ex.fx.ring.visible = true;
    this.sfx.exit();
    this.ui.toast(this.role === 'monster' ? 'Os 7 ovos foram levados! Elas vão cavar uma das 2 saídas, vigie!' : 'Todos os ovos! Cavem uma das 2 saídas no andar de cima (segure E embaixo do tampão).', 'good', 5);
  }

  openExit(ex) {
    ex.open = true;
    ex.fx.plug.visible = false;
    ex.fx.ring.visible = false;
    ex.fx.shaft.visible = true;
    ex.fx.spot.intensity = 60;
    this.sfx.exit();
    this.ui.toast(this.role === 'monster' ? 'Uma saída foi aberta!' : 'A saída abriu! Corram para a superfície!', this.role === 'monster' ? 'bad' : 'good', 4);
    this.startCollapse(COLLAPSE_TIME, 'O formigueiro começou a desabar!');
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
    this.hatch = { kind: 'hatch', ...p, open: false, closed: false, fx: { glow, lid } };
  }

  setHatch(open) {
    const h = this.hatch;
    if (h.open === open || h.closed) return;
    h.open = open;
    h.fx.glow.visible = open;
    h.fx.lid.visible = !open;
    if (open) {
      this.sfx.hatch();
      this.ui.toast(this.role === 'monster' ? 'A escotilha abriu! Feche antes que a última fuja (E).' : 'A escotilha abriu! Ache e pule nela para escapar.', this.role === 'monster' ? 'bad' : 'good', 4);
    }
  }

  closeHatch(m) {
    const h = this.hatch;
    h.open = false;
    h.closed = true;
    h.fx.glow.visible = false;
    h.fx.lid.visible = true;
    this.sfx.hatch();
    this.ui.toast(this.role === 'monster' ? 'Escotilha fechada!' : 'O monstro fechou a escotilha! Agora só pelas saídas.', this.role === 'monster' ? 'good' : 'bad', 4);
    // como no fim normal: saídas liberadas e o formigueiro desaba
    this.powerExits();
    this.startCollapse(COLLAPSE_TIME, 'O formigueiro começou a desabar!');
  }

  startCollapse(t, msg) {
    if (this.collapseEnd !== null) return;
    this.collapseEnd = this.now + t;
    this.collapseLen = t;
    this.sfx.rumble(0.6);
    this.ui.toast(`${msg} ${t} s para sair.`, 'bad', 4);
  }

  updateEndgame(dt) {
    // partida longa demais
    if (this.collapseEnd === null && this.now > LATE_COLLAPSE_AT) {
      this.startCollapse(LATE_COLLAPSE_TIME, 'O formigueiro está cedendo!');
      this.lateCollapse = true;
    }
    // escotilha: abre para a última formiga, ou no desabamento por tempo
    const left = this.ants.filter((a) => a.inGame);
    if (!this.hatch.closed && !this.hatch.open && ((left.length === 1 && left[0].alive) || this.lateCollapse)) this.setHatch(true);
    // fuga pelas saídas abertas e pela escotilha
    for (const a of this.ants) {
      if (!a.alive) continue;
      const out = this.exits.some((ex) => ex.open && hyp(a, ex) < ESCAPE_RADIUS + 0.4) || (this.hatch.open && hyp(a, this.hatch) < HATCH_REACH);
      if (!out) continue;
      a.state = 'escaped';
      a.model.root.visible = false;
      if (a === this.local) this.controls.stopSprint();
      this.pts(a, 'sob', 1000, 'ESCAPOU!');
      if (a === this.local) this.juice.banner('ESCAPOU!', '#58ffc8', 'você chegou à superfície');
      else if (this.role === 'monster') this.juice.banner('UMA ESCAPOU!', '#ff5a4a', a.name);
      this.ui.toast(a === this.local ? 'Você escapou para a superfície!' : `${a.name} escapou!`, this.role === 'ant' ? 'good' : 'bad');
    }
    if (this.collapseEnd === null || !isFinite(this.collapseEnd)) return;
    const left2 = this.collapseEnd - this.now;
    this.rumbleT -= dt;
    if (this.rumbleT <= 0) {
      this.rumbleT = 4 + Math.random() * 5 * Math.max(left2 / this.collapseLen, 0.2);
      this.sfx.rumble(0.25 + 0.4 * (1 - left2 / this.collapseLen));
    }
    if (left2 > 0) return;
    // desabou: quem ainda está lá dentro fica soterrada
    const m = this.monster;
    for (const a of this.ants) {
      if (!a.inGame) continue;
      if (m.carrying === a) m.carrying = null;
      this.eliminate(a, a === this.local ? 'O formigueiro desabou em cima de você.' : `${a.name} ficou soterrada.`);
    }
    this.collapseEnd = Infinity;
  }

  // ---------- combate ----------
  attack(m) {
    if (this.now < m.stunUntil) return;
    const blk = this.blockerAhead(m);
    if (blk) return this.hitBlocker(m, blk);
    if (this.now < m.atkReady) return;
    // carregando: atacar solta a formiga no chão (para se livrar de quem está mordendo)
    if (m.carrying) return this.dropCarried(m);
    if (m.lungeT > 0) return;
    m.atkT = 0;
    this.near(m) && this.sfx.swing();
    const range = this.reach(m);
    const best = this.swingTarget(m, range, 0.35);
    if (best) {
      m.yaw = yawTo(best.x - m.x, best.z - m.z);
      this.finishSwing(m, best);
      m.slideVX = fwdX(m.yaw) * 3.5;
      m.slideVZ = fwdZ(m.yaw) * 3.5;
    } else {
      // bote: formiga um pouco mais longe, na frente -> o monstro avança sozinho até ela
      const far = this.swingTarget(m, range + LUNGE_RANGE, 0.55, true);
      m.lungeTarget = far;
      m.lungeT = m.lungeDur = far ? 0.5 : 0.2;
      m.atkReady = this.now + 10; // resolvido quando o bote terminar
      if (far) m.yaw = yawTo(far.x - m.x, far.z - m.z);
    }
    if (m.camo) this.endCamo(m);
  }

  reach(m) {
    return m.def.range + (m.camo ? 0.9 : 0);
  }

  swingTarget(m, range, cone, lunge = false) {
    const fx = fwdX(m.yaw), fz = fwdZ(m.yaw);
    let best = null, bd = 1e9;
    for (const a of this.ants) {
      if (!a.alive || a.hidden) continue;
      if (lunge && (a.state === 'down' || a.state === 'carried' || Math.abs(a.y - m.y) > 1.6)) continue;
      const d = hyp(a, m);
      if (d > range + a.radius) continue;
      const dot = ((a.x - m.x) * fx + (a.z - m.z) * fz) / Math.max(hyp2(a, m), 0.01);
      if (dot < cone || !this.map.sees(m, a)) continue;
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }

  finishSwing(m, a) {
    m.lungeT = 0;
    m.lungeTarget = null;
    if (a) {
      this.damage(a, m);
      m.atkReady = this.now + HIT_CD;
      m.recoverUntil = this.now + 0.7;
    } else {
      m.atkReady = this.now + MISS_CD;
      m.recoverUntil = this.now + 0.2;
    }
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
        const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0, depthWrite: false, fog: false }));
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
    tr.wob = Math.random() * 6;
    tr.t = this.now;
    tr.run = a.running;
  }

  damage(a, m) {
    if (this.now < a.safeUntil || !a.alive) return;
    if (a.slideT > 0) {
      // deslizando por baixo do golpe
      a.safeUntil = this.now + 0.5;
      this.pts(a, 'sob', 250, 'Desvio!');
      if (a === this.local) this.juice.banner('POR UM TRIZ!', '#8ab8ff');
      this.ui.toast(a === this.local ? 'Desviou deslizando!' : `${a.name} desviou`, a === this.local ? 'good' : '', 1.5);
      return;
    }
    if (a === this.local) this.ui.hitFrom(Math.atan2(m.x - a.x, m.z - a.z) - a.yaw);
    a.safeUntil = this.now + 2;
    // depois de acertar, o monstro fica um instante limpando o golpe (dá tempo de fugir)
    m.atkReady = Math.max(m.atkReady, this.now + 2.1);
    m.recoverUntil = Math.max(m.recoverUntil || 0, this.now + 1.3);
    if (this.now < a.shieldUntil) {
      a.shieldUntil = 0;
      this.pts(a, 'sob', 150, 'Escudo segurou');
      a.boostUntil = this.now + ANT.hurtBoostTime;
      if (this.near(a)) this.sfx.hit();
      this.ui.toast(a === this.local ? 'O escudo te protegeu! Corra!' : `${a.name} aguentou o golpe`, a === this.local ? 'good' : '');
      return;
    }
    a.hp--;
    if (a === this.local) this.ui.flash();
    this.pts(m, 'bru', 200, 'Golpe certeiro');
    this.burst.emit(a.x, a.y + 0.4, a.z, 0xff4a2a, 36, 4, 3);
    if (m === this.local) this.ui.hitMark();
    this.hitstop(m === this.local || a === this.local ? 0.09 : 0);
    if (m.type === 'lacraia' && this.now < m.venomUntil) {
      a.poisonUntil = this.now + 30;
      a.revealUntil = this.now + 8;
      if (a === this.local) this.ui.toast('Envenenada! Sem cura por 30 s', 'bad', 3);
    }
    if (this.near(a)) this.sfx.hit();
    if (a.hp <= 0) return this.knockDown(a);
    a.state = 'hurt';
    a.heal = 0;
    a.boostUntil = this.now + ANT.hurtBoostTime;
    a.stamina = Math.max(a.stamina, 1.5);
    a.exhausted = false;
    if (a.ctrl) { a.ctrl.flee = 4; a.ctrl.repath = 0; }
    this.ui.toast(a === this.local ? 'Você foi ferida! Mais um golpe e você cai.' : `${a.name} foi ferida`, a === this.local ? 'bad' : '');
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
    if (!this.inChase) { this.inChase = true; this.chaseT = 0; if (L !== m && this.now - (this.chaseBan || -99) > 20) { this.chaseBan = this.now; this.juice.banner('PERSEGUIÇÃO!', '#ff8a5a'); } }
    this.chaseT = (this.chaseT || 0) + dt;
    if (this.chaseT >= 6) { this.chaseT = 0; this.pts(L, L === m ? 'dev' : 'cor', L === m ? 80 : 120, L === m ? 'Pressão' : 'Fugindo do monstro'); }
  }

  // pontos só para quem está jogando
  pts(e, cat, n, text) {
    if (e && e === this.local) this.juice.add(cat, n, text);
  }

  // congela um instante no golpe (sensação de impacto)
  hitstop(t) {
    if (t > 0) this.freezeUntil = performance.now() + t * 1000;
  }

  // aviso para as formigas com a direção e a distância de quem precisa de ajuda
  teamAlert(a, text) {
    a.alertUntil = this.now + 10;
    if (this.role !== 'ant' || a === this.local) return false;
    const v = this.viewer();
    const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
    const rel = angDiff(v.yaw, yawTo(a.x - v.x, a.z - v.z));
    const i = (Math.round(-rel / (Math.PI / 4)) + 16) % 8;
    this.ui.toast(`${text} ${ARROWS[i]} ${Math.round(hyp(a, v))} m`, 'bad', 4);
    return true;
  }

  knockDown(a) {
    a.state = 'down';
    a.downT = 0;
    this.pts(this.monster, 'caca', 400, `Derrubou ${a.name}`);
    this.burst.emit(a.x, a.y + 0.4, a.z, 0xffd34d, 50, 5, 4);
    this.downs = this.downs.filter((t) => this.now - t < 12);
    this.downs.push(this.now);
    if (!this.firstDown) { this.firstDown = true; this.juice.banner('PRIMEIRA QUEDA!', '#ff5a4a', a.name); }
    else if (this.downs.length === 2) this.juice.banner('QUEDA DUPLA!', '#ff5a4a');
    else if (this.downs.length === 3) { this.juice.banner('MASSACRE!', '#ff5a4a'); this.downs = []; }
    this.dropEgg(a);
    this.monster.calmSince = this.now;
    if (this.furyStep > 0 && this.role === 'monster') this.ui.toast('A fúria passou', '', 1.5);
    this.furyStep = 0;
    a.rescue = 0;
    a.heal = 0;
    for (const egg of this.eggs) if (egg.claim === a) egg.claim = null;
    if (a === this.local) {
      this.jumpscare();
      this.controls.stopSprint();
      this.ui.toast(`Você caiu! Rasteje até uma colega ou aguente ${DOWN_RECOVER} s para levantar sozinha.`, 'bad', 4);
    } else {
      if (this.role === 'monster') this.sfx.sting();
      else this.soundAt(a, () => this.sfx.antScream());
      if (!this.teamAlert(a, `${a.name} caiu!`)) this.ui.toast(`${a.name} caiu! Carregue até uma parede marcada.`, 'good', 3.5);
    }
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
      m.carrying = best;
      m.bites = 0;
      best.state = 'carried';
      best.wiggle = 0;
      best.rescue = 0;
      m.actReady = this.now + 0.6;
      if (m.camo) this.endCamo(m);
      if (!this.teamAlert(best, `${best.name} foi pega! Mordam o monstro`))
        this.ui.toast(best === this.local ? 'O monstro te pegou! Só uma colega mordendo ele pode te soltar.' : `Carregando ${best.name}. Leve até uma parede marcada.`, m === this.local ? 'good' : 'bad', 3.5);
      if (best !== this.local && this.role === 'ant') this.soundAt(best, () => this.sfx.antScream());
      return;
    }
    const s = this.nearestFreeSpot(m, RESCUE_REACH + 0.6);
    if (!s) return;
    this.bury(m.carrying, s);
    m.carrying = null;
    m.actReady = this.now + 0.6;
    m.recoverUntil = this.now + 1;
  }

  bury(a, s) {
    a.burials++;
    if (a.burials >= MAX_BURIALS) return this.eliminate(a, `${a.name} foi enterrada pela ${a.burials}ª vez e não voltou.`);
    a.state = 'buried';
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
    if (!this.teamAlert(a, `${a.name} foi enterrada! ${BURY_TIME} s`)) this.ui.toast(
      a === this.local ? `Você foi enterrada na parede! ${BURY_TIME} s para alguém te desenterrar.` : this.role === 'monster' ? `${a.name} enterrada!` : `${a.name} foi enterrada! ${BURY_TIME} s para desenterrar.`,
      this.role === 'monster' ? 'good' : 'bad', 4,
    );
  }

  unbury(a, by) {
    const s = a.spot;
    s.ant = null;
    s.mound.visible = false;
    s.pit.visible = true;
    a.spot = null;
    a.x = s.stand.x; a.y = s.stand.y; a.z = s.stand.z;
    this.standUp(a, by);
    a.shieldUntil = this.now + SHIELD_TIME;
    if (a === this.local) this.ui.toast(`Escudo: você aguenta 1 golpe nos próximos ${SHIELD_TIME} s`, 'good', 3.5);
  }

  standUp(a, by) {
    a.state = 'hurt';
    a.hp = 1;
    a.rescue = 0;
    a.heal = 0;
    a.air = false;
    a.safeUntil = this.now + 4;
    a.boostUntil = this.now + ANT.hurtBoostTime;
    a.stamina = ANT.stamina;
    a.exhausted = false;
    if (by === this.local) { this.sfx.collect(); this.juice.banner('RESGATE!', '#58ffc8', a.name); }
    if (by && by !== a) this.pts(by, 'alt', 400, `Salvou ${a.name}`);
    this.burst.emit(a.x, a.y + 0.4, a.z, 0x58ffc8, 40, 3, 4);
    this.ui.toast(by ? `${by.name === 'Você' ? 'Você salvou' : by.name + ' salvou'} ${a === this.local ? 'você' : a.name}!` : `${a === this.local ? 'Você se soltou' : a.name + ' se soltou'}!`, this.role === 'monster' ? 'bad' : 'good');
  }

  heal(a, by) {
    if (this.now < a.poisonUntil) {
      a.heal = 0;
      if (a === this.local || by === this.local) this.ui.toast('Envenenada: não dá para curar ainda', 'bad', 2);
      return;
    }
    a.state = 'ok';
    a.hp = 2;
    a.heal = 0;
    if (by && by !== a) this.pts(by, 'alt', 250, `Curou ${a.name}`);
    if (a === this.local || by === this.local) this.sfx.collect();
    this.ui.toast(by && by !== a ? `${by.name === 'Você' ? 'Você curou' : by.name + ' curou'} ${a === this.local ? 'você' : a.name}` : a === this.local ? 'Você se curou nos fungos' : `${a.name} se curou`, this.role === 'monster' ? '' : 'good');
  }

  eliminate(a, msg) {
    this.dropEgg(a);
    a.state = 'caught';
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
    if (standing === 1) this.juice.banner('ÚLTIMA FORMIGA!', '#ff5a4a', 'a escotilha vai abrir');
    this.ui.toast(msg || (a === this.local ? 'Você foi eliminada. Assistindo as outras...' : `${a.name} foi eliminada!`), this.role === 'monster' ? 'good' : 'bad', 4);
  }

  // formiga mordendo o monstro que carrega alguém
  bite(a, m) {
    if (this.now < a.biteReady || !m.carrying) return;
    a.biteReady = this.now + BITE_CD;
    if (this.now - m.lastBite > 10) m.bites = 0;
    if (this.now < m.armorUntil) {
      if (a === this.local) this.ui.toast('A couraça segura a mordida!', 'bad', 1);
      return;
    }
    m.bites++;
    this.pts(a, 'cor', 60, 'Mordida');
    // combo: duas formigas mordendo juntas valem mais
    if (m.lastBiter && m.lastBiter !== a && this.now - m.lastBite < 0.9) {
      m.bites++;
      if (a === this.local || m.lastBiter === this.local) this.ui.toast('Combo! Mordida dupla', 'good', 1.2);
      this.pts(a, 'cor', 150, 'Combo!');
    }
    m.lastBiter = a;
    m.lastBite = this.now;
    if (this.near(a)) this.sfx.hit();
    if (m === this.local) this.ui.flash();
    if (m.bites >= this.bitesToDrop()) {
      const c = m.carrying;
      this.dropFree(c);
      this.pts(a, 'alt', 500, `Libertou ${c.name}`);
      if (this.role === 'ant') this.juice.banner('SOLTOU!', '#58ffc8', c.name);
      this.ui.toast(`${a === this.local ? 'Você mordeu' : a.name + ' mordeu'} o monstro e ele soltou ${c === this.local ? 'você' : c.name}!`, this.role === 'monster' ? 'bad' : 'good', 3);
    } else if (a === this.local) this.ui.toast(`Mordida ${m.bites}/${this.bitesToDrop()}`, 'good', 1.2);
  }

  ability(m) {
    if (m.carrying) return;
    if (this.now < m.abilityReady) {
      if (m.type === 'louva' && m.camo) this.endCamo(m);
      return;
    }
    const cd = m.def.ability.cd, fx = fwdX(m.yaw), fz = fwdZ(m.yaw);
    if (m.type === 'aranha') {
      let x = m.x + fx * 1.1, z = m.z + fz * 1.1;
      let y = this.map.floorNear(x, z, m.y);
      if (y === null || !this.map.walkable(x, y, z, 0.4)) { x = m.x; z = m.z; y = m.y; }
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.95, 24), new THREE.MeshBasicMaterial({ map: this.webTex, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, y + 0.04, z);
      this.scene.add(mesh);
      this.webs.push({ x, y, z, mesh });
      if (this.webs.length > 6) this.removeWeb(this.webs[0]); // passiva Tecelã
      this.near(m) && this.sfx.web();
      m.abilityReady = this.now + cd;
      if (m === this.local) this.ui.toast('Teia armada');
    } else if (m.type === 'louva') {
      m.camo = true;
      m.camoUntil = this.now + 12;
      m.abilityReady = this.now + 0.6;
      if (m === this.local) { this.sfx.camo(); this.ui.toast('Camuflado: o bote alcança mais longe'); }
    } else if (m.type === 'sapo') {
      m.tongueT = 0;
      this.near(m) && this.sfx.tongue();
      let best = null, ba = 1e9;
      for (const a of this.ants) {
        if (!a.alive || a.hidden) continue;
        const vx = a.x - m.x, vz = a.z - m.z;
        const along = vx * fx + vz * fz, perp = Math.abs(vx * fz - vz * fx);
        if (along < 0.4 || along > 9.5 || perp > 0.65 || Math.abs(a.y - m.y) > 1.5) continue;
        if (!this.map.sees(m, a) || along >= ba) continue;
        ba = along; best = a;
      }
      m.tongueLen = best ? ba : 9;
      if (best) {
        this.damage(best, m);
        const tx = m.x + fx * 1.4, tz = m.z + fz * 1.4;
        best.pullT = 0.3;
        best.pullVX = (tx - best.x) / 0.3;
        best.pullVZ = (tz - best.z) / 0.3;
        m.recoverUntil = this.now + 1.2;
      }
      m.abilityReady = this.now + cd;
    } else if (m.type === 'lacraia') {
      m.chargeUntil = this.now + 2.2;
      this.near(m) && this.sfx.charge();
      m.abilityReady = this.now + cd;
    } else if (m.type === 'vespa') {
      this.near(m) && this.sfx.sting2();
      const t = this.lineTarget(m, 7, 0.6);
      m.atkT = 0;
      if (t) { this.damage(t, m); m.recoverUntil = this.now + 0.8; }
      m.abilityReady = this.now + cd;
    } else if (m.type === 'escorpiao') {
      this.near(m) && this.sfx.swing();
      m.atkT = 0;
      const t = this.lineTarget(m, 2.8, 0.9);
      if (t) {
        this.damage(t, m);
        // ferrão: um segundo golpe na hora (escudo aguenta só o primeiro)
        if (t.alive) { t.safeUntil = 0; this.damage(t, m); }
        m.recoverUntil = this.now + 1.6;
      }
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

  // susto: a câmera vira para a cara do monstro, grito e tela tremendo
  jumpscare() {
    this.scareUntil = this.now + 0.75;
    this.sfx.scream();
    this.ui.scare();
  }

  // passivas
  stunImmune(m, twig) { return this.now < m.armorUntil || (twig && m.type === 'vespa'); }

  // formiga mais perto numa linha reta à frente (ferroada, ferrão)
  lineTarget(m, len, width) {
    const fx = fwdX(m.yaw), fz = fwdZ(m.yaw);
    let best = null, ba = 1e9;
    for (const a of this.ants) {
      if (!a.alive || a.hidden) continue;
      const vx = a.x - m.x, vz = a.z - m.z;
      const along = vx * fx + vz * fz, perp = Math.abs(vx * fz - vz * fx);
      if (along < 0.2 || along > len || perp > width || Math.abs(a.y - m.y) > 1.6) continue;
      if (!this.map.sees(m, a) || along >= ba) continue;
      ba = along; best = a;
    }
    return best;
  }

  bitesToDrop() { return this.monster.type === 'sapo' ? 21 : BITES_TO_DROP; }
  terrorRadius() { return TERROR_RADIUS * (this.monster.type === 'louva' ? 0.55 : 1); }
  // grilo sente formigas perto mesmo através das paredes
  senses(m, a) { return m.type === 'grilo' && hyp(m, a) < 7; }

  // segunda habilidade (R / botão do meio / botão Hab. 2)
  ability2(m) {
    if (this.now < m.ability2Ready || (m.carrying && m.type !== 'escorpiao')) return;
    const d = m.def.ability2;
    m.ability2Ready = this.now + d.cd;
    const fx = fwdX(m.yaw), fz = fwdZ(m.yaw);
    const youAnt = this.role === 'ant' && this.local.alive;
    if (m.type === 'aranha') {
      let n = 0;
      for (const a of this.ants) if (a.alive && !a.hidden && hyp(a, m) < 24) { a.revealUntil = this.now + 4; n++; }
      this.sfx.vibrate();
      if (m === this.local) this.ui.toast(n ? `Sentiu ${n} formiga${n > 1 ? 's' : ''} pelos fios` : 'Nada nos fios...', n ? 'good' : '', 2);
      else if (youAnt && hyp(this.local, m) < 24) this.ui.toast('A aranha sentiu você pelos fios!', 'bad', 2);
    } else if (m.type === 'louva') {
      if (m.camo) this.endCamo(m);
      m.dashT = m.dashDur = 0.32;
      m.dashLift = 0.15;
      m.dashVX = fx * 16;
      m.dashVZ = fz * 16;
      this.near(m) && this.sfx.swing();
    } else if (m.type === 'sapo') {
      this.sfx.croak();
      for (const a of this.ants) {
        if (!a.alive || hyp(a, m) > 11 || Math.abs(a.y - m.y) > 3) continue;
        a.slowUntil = this.now + 3;
        a.revealUntil = this.now + 3;
        if (a === this.local) this.ui.toast('Coaxo! O chão treme e você ficou lenta', 'bad', 2);
      }
    } else if (m.type === 'lacraia') {
      m.venomUntil = this.now + 10;
      this.near(m) && this.sfx.camo();
      if (m === this.local) this.ui.toast('Garras com veneno por 10 s', 'good', 2);
    } else if (m.type === 'vespa') {
      this.sfx.buzz();
      for (const a of this.ants) {
        if (!a.alive || a.hidden || hyp(a, m) > 14) continue;
        a.dazeUntil = this.now + 4;
        a.slowUntil = this.now + 2;
        a.revealUntil = this.now + 4;
        if (a === this.local) this.ui.toast('Zumbido! Você ficou tonta', 'bad', 2);
      }
    } else if (m.type === 'escorpiao') {
      m.armorUntil = this.now + 7;
      this.near(m) && this.sfx.hit();
      if (m === this.local) this.ui.toast('Couraça ativa por 7 s', 'good', 2);
    } else if (m.type === 'grilo') {
      m.sprintUntil = this.now + 4;
      this.near(m) && this.sfx.jump();
      if (m === this.local) this.ui.toast('Disparada!', 'good', 1.5);
    }
  }

  endCamo(m) {
    m.camo = false;
    m.abilityReady = this.now + m.def.ability.cd;
  }

  land(m) {
    let best = null, bd = 1.9;
    for (const a of this.ants) {
      if (!a.alive || a.hidden) continue;
      const d = hyp(a, m);
      if (d < bd) { bd = d; best = a; }
    }
    if (best) this.damage(best, m);
    m.recoverUntil = this.now + (best ? 1.5 : 0.6);
  }

  removeWeb(w) {
    this.scene.remove(w.mesh);
    w.mesh.geometry.dispose();
    this.webs.splice(this.webs.indexOf(w), 1);
  }

  near(e) {
    const v = this.viewer();
    return e === v || hyp(e, v) < 16;
  }

  // ---------- simulação ----------
  // anda no chão 3D: sobe/desce rampas, desliza nas paredes, cai de bordas
  move(e, dx, dz) {
    const map = this.map, mon = e.kind === 'monster', r = mon ? 0.5 : e.radius;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.15));
    const sx = e.x, sz = e.z;
    const tryAt = (x, z) => {
      if (this.blockedAt(x, e.y, z, r, !mon)) return null;
      if (e.air) return map.field(x, e.y + 0.45, z) >= r * 0.8 ? e.y : null;
      // formiga escala degraus maiores que o monstro (sai de buracos do terreno)
      const f = map.floorNear(x, z, e.y, mon ? 0.85 : 0.9);
      // descendo, os túneis afunilam um pouco: aceita mais aperto para não travar na descida
      if (f !== null) return map.walkable(x, f, z, r, mon, f < e.y - 0.08 ? 0.55 : 0.82) ? f : null;
      // borda: dá para cair se houver espaço à frente e chão lá embaixo
      if (map.field(x, e.y + 0.5, z) >= r && map.floorNear(x, z, e.y, 0, 25) !== null) {
        e.air = true;
        e.vy = 0;
        return e.y;
      }
      return null;
    };
    for (let i = 0; i < steps; i++) {
      const nx = e.x + dx / steps, nz = e.z + dz / steps;
      let f = tryAt(nx, nz);
      if (f !== null) { e.x = nx; e.z = nz; e.y = f; continue; }
      f = tryAt(nx, e.z);
      if (f !== null) { e.x = nx; e.y = f; }
      f = tryAt(e.x, nz);
      if (f !== null) { e.z = nz; e.y = f; }
    }
    const moved = Math.hypot(e.x - sx, e.z - sz);
    // travou numa parede com um degrau/abertura logo acima: escala
    const want = Math.hypot(dx, dz);
    if (!e.air && !e.climb && want > 0.01 && moved < want * 0.3) this.tryClimb(e, dx / want, dz / want, r, mon);
    return moved;
  }

  // rede de segurança: empurrando e sem sair do lugar por um tempo, desliza até o caminho mais perto
  unstick(e, want, moved, dt) {
    if (e.air || e.climb || want < 0.02 || moved > want * 0.25) { e.stuckT = 0; return; }
    e.stuckT = (e.stuckT || 0) + dt;
    if (e.stuckT < 0.9) return;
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
    e.yaw += inp.dyaw;
    e.pitch = clamp(e.pitch + inp.dpitch, -1.25, 1.25);
    let mx = inp.mx, mz = inp.mz;
    const l = Math.hypot(mx, mz);
    if (l > 1) { mx /= l; mz /= l; }
    let sp;
    if (e.kind === 'ant') {
      // estados em que a formiga não anda de pé
      if (e.state === 'carried') {
        // não dá para se soltar sozinha: só uma colega mordendo o monstro
        return;
      }
      if (e.state === 'buried') {
        e.buryT -= dt;
        if (e.buryT <= 0) this.eliminate(e);
        return;
      }
      if (e.hidden) {
        e.stamina = Math.min(ANT.stamina, e.stamina + dt * ANT.staminaRegen);
        e.exhausted = e.stamina < 1.2 && e.exhausted;
        e.speedNow = 0;
        if (inp.presses) this.leaveHide(e);
        return;
      }
      if (inp.use && e.alive) this.useItem(e);
      e.collecting = null;
      e.action = null;
      if (e.state === 'down') {
        sp = ANT.crawl;
        e.running = false;
        // ninguém veio: depois de um tempo ela se levanta sozinha (se o monstro não estiver em cima)
        e.downT = (e.downT || 0) + dt;
        if (e.downT >= DOWN_RECOVER && hyp(e, this.monster) > 6) { e.downT = 0; this.standUp(e, null); return; }
      } else {
        if (inp.interact || inp.presses) {
          const t = inp.target || this.helpTarget(e) || this.aimEgg(e);
          if (t && t.kind === 'twig') { if (inp.presses) this.dropTwig(t.target, e); }
          else if (t && t.kind === 'pick') { if (inp.presses) this.pickItem(e, t.target); }
          else if (t && t.kind === 'hide') { if (inp.presses) this.enterHide(e, t.target); }
          else if (t && t.kind === 'egg' && !t.taken && (inp.interact || inp.presses)) { e.collecting = t; mx = mz = 0; }
          else if (t && t.kind === 'bite') { if (inp.presses) this.bite(e, t.target); }
          else if (t && t.kind === 'ant') e.action = this.helpFor(e, t);
          else if (t && t.kind && (inp.interact || inp.presses)) e.action = t;
          if (e.action && !inp.interact && !inp.presses) e.action = null;
          if (e.action) mx = mz = 0;
        }
        const moving = Math.hypot(mx, mz) > 0.1;
        const running = inp.sprint && moving && !e.exhausted && e.stamina > 0;
        if (running) {
          e.stamina -= dt;
          if (e.stamina <= 0) {
            e.stamina = 0;
            e.exhausted = true;
            if (e === this.local) this.controls.stopSprint();
          }
          e.revealUntil = Math.max(e.revealUntil, this.now + 0.6);
        } else {
          e.stamina = Math.min(ANT.stamina, e.stamina + dt * ANT.staminaRegen);
          if (e.stamina > 1.2) e.exhausted = false;
        }
        e.running = running;
        sp = running ? ANT.sprint : ANT.walk;
        // deslizar: correndo, aperta C (ou o botão)
        if (inp.slide && running && e.slideT <= 0 && this.now > (e.slideReady || 0) && e.stamina > SLIDE.cost) {
          e.slideT = SLIDE.time;
          e.slideReady = this.now + SLIDE.cd;
          e.slideYaw = e.yaw;
          e.stamina -= SLIDE.cost;
          this.near(e) && this.sfx.noise(0.5, 700, 0.18, 0.8);
        }
        if (e.egg) sp *= EGG_SLOW;
        sp *= this.balAnt;
        if (e.egg && this.atQueen(e)) this.deliverEgg(e);
        if (this.now < e.boostUntil) sp *= ANT.hurtBoost;
        if (this.now < e.stuckUntil) sp *= 0.15;
        if (this.now < e.slowUntil) sp *= 0.5;
        sp *= this.events.slow(e);
        // apertar várias vezes acelera (segurar também funciona, mais devagar)
        const mash = Math.min(inp.presses || 0, 3) * 0.022;
        if (e.collecting) {
          const eg = e.collecting;
          eg.progress += dt / EGG_TIME + mash;
          if (mash && e === this.local) this.sfx.collectTick();
          if (e === this.local && Math.random() < dt * 4) this.sfx.collectTick();
          if (eg.progress >= 1) this.takeEgg(eg, e);
        }
        if (e.action) {
          const { kind, target: t } = e.action;
          if (e === this.local && Math.random() < dt * 4) this.sfx.collectTick();
          if (kind === 'lift' || kind === 'dig') {
            t.rescue += (dt / (kind === 'dig' ? DIG_TIME : LIFT_TIME) + mash * 0.8) * (kind === 'dig' && e.item === 'pa' ? 2 : 1);
            if (t.rescue >= 1) kind === 'dig' ? this.unbury(t, e) : this.standUp(t, e);
          } else if (kind === 'heal') {
            t.heal += dt / HEAL_TIME + mash * 0.8;
            if (t.heal >= 1) this.heal(t, e);
          } else if (kind === 'exitdig') {
            if (!t.open) {
              t.dig += (dt / EXIT_DIG_TIME + mash * 0.5) * (e.item === 'pa' ? 2 : 1);
              t.fx.plug.scale.setScalar(1).multiply(new THREE.Vector3(1.8 * (1 - t.dig * 0.6), 1 - t.dig * 0.6, 1.8 * (1 - t.dig * 0.6)));
              t.fx.plug.position.y = t.y + 4.6 - t.dig * 1.5;
              if (t.dig >= 1) this.openExit(t);
            }
          } else if (kind === 'selfheal') {
            t.heal += dt / SELF_HEAL_TIME;
            if (t.heal >= 1) this.heal(t, null);
          }
        }
      }
    } else {
      sp = e.def.speed * (e.ctrl ? BOT_MONSTER_SPEED : PLAYER_MONSTER_SPEED);
      if (e.carrying) sp *= CARRY_SPEED * (e.type === 'escorpiao' ? 1 : 1 - 0.025 * Math.min(e.bites, 12));
      sp *= (1 + this.fury() * FURY.max) * this.events.slow(e) * this.balMon;
      // correr (Shift): gasta fôlego, não dá carregando
      const run = inp.sprint && (mx || mz) && !e.carrying && !e.exhausted && e.stamina > 0;
      if (run) {
        e.stamina -= dt;
        if (e.stamina <= 0) { e.stamina = 0; e.exhausted = true; }
        sp *= MON_SPRINT.mult;
      } else {
        e.stamina = Math.min(MON_SPRINT.stamina, e.stamina + dt * MON_SPRINT.regen);
        if (e.stamina > 1.2) e.exhausted = false;
      }
      e.running = run;
      if (this.now < e.recoverUntil) sp *= 0.4;
      if (e.camo) sp *= 0.92;
      if (this.now < e.slowUntil) sp *= SAP_SLOW;
      const stunned = this.now < e.stunUntil;
      if (stunned) { sp = 0; if (e.lungeT > 0) this.finishSwing(e, null); }
      if (inp.attack) this.attack(e);
      if (inp.ability && !stunned) this.ability(e);
      if (inp.ability2 && !stunned) this.ability2(e);
      if (this.now < e.sprintUntil) sp *= 1.35;
      if (this.now < e.chargeUntil) {
        // investida: anda sempre para frente, rasga barreiras, atropela
        sp *= 2;
        inp.mz = 1;
        inp.mx = 0;
        mx = 0; mz = 1;
        const b = this.blockerAhead(e, 1.2);
        if (b) { b.hp = 1; b.nextHit = 0; this.hitBlocker(e, b); }
        const a = this.lineTarget(e, e.radius + 0.9, 0.7);
        if (a) { this.damage(a, e); e.chargeUntil = 0; e.recoverUntil = this.now + 1.2; }
      }
      if ((inp.interact || inp.presses) && !stunned) this.monsterAct(e);
      if (e.camo && this.now > e.camoUntil) this.endCamo(e);
      if (e.atkT >= 0) { e.atkT += dt / 0.3; if (e.atkT >= 1) e.atkT = -1; }
      if (e.tongueT >= 0) { e.tongueT += dt / 0.4; if (e.tongueT >= 1) e.tongueT = -1; }
    }
    const fx = fwdX(e.yaw), fz = fwdZ(e.yaw), rx = -fz, rz = fx;
    let vx = (fx * mz + rx * mx) * sp, vz = (fz * mz + rz * mx) * sp;
    if (e.slideT > 0) {
      e.slideT -= dt;
      const k = Math.max(0, e.slideT) / SLIDE.time;
      const ssp = ANT.sprint * (1 + (SLIDE.mult - 1) * k) * (e.egg ? EGG_SLOW : 1);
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
      // bote do ataque: vai na direção da formiga (segue ela) e acerta ao alcançar
      e.lungeT -= dt;
      const t = e.lungeTarget;
      const range = this.reach(e);
      // arranca rápido e vai desacelerando (sem parar seco)
      const p = 1 - Math.max(e.lungeT, 0) / e.lungeDur;
      const ease = Math.min(1, 0.55 + p * 4) * Math.pow(1 - p, 1.4);
      let dx = fwdX(e.yaw), dz = fwdZ(e.yaw), sp2 = 9 * ease;
      if (t) {
        const d = hyp2(t, e);
        dx = (t.x - e.x) / Math.max(d, 0.01);
        dz = (t.z - e.z) / Math.max(d, 0.01);
        // vira suave na direção da formiga
        e.yaw += angDiff(e.yaw, yawTo(dx, dz)) * Math.min(1, dt * 18);
        sp2 = Math.max(LUNGE_SPEED * ease, 3);
        if (d < range * 0.7 + t.radius) e.lungeT = 0;
      }
      vx = dx * sp2;
      vz = dz * sp2;
      if (e.lungeT <= 0) {
        // o embalo continua um pouquinho e some aos poucos
        e.slideVX = vx * 0.8 + dx * 2;
        e.slideVZ = vz * 0.8 + dz * 2;
        vx = vz = 0; // daqui em diante só o embalo
        const hit = t && t.alive && !t.hidden && hyp(t, e) < range + t.radius + 0.3 && this.map.sees(e, t) ? t : this.swingTarget(e, range, 0.35);
        this.finishSwing(e, hit);
      }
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
    const moved = this.move(e, vx * dt, vz * dt);
    this.gravity(e, dt);
    { const vl = Math.hypot(vx, vz) || 1; e.pushX = vx / vl; e.pushZ = vz / vl; }
    this.unstick(e, Math.hypot(vx, vz) * dt, moved, dt);
    e.speedNow = moved / dt;
    e.stepT -= moved;
    if (e.stepT <= 0) {
      e.stepT = e.kind === 'ant' ? 0.6 : 1.1;
      if (e.kind === 'ant' && this.role === 'monster' && !e.hidden && e.alive && e.state !== 'carried' && hyp(e, this.local) < TRACK_RANGE) this.footprint(e);
      const v = this.viewer();
      if (e === v) this.sfx.step(e.kind === 'monster');
      else if ((e.kind === 'monster' && !e.camo && hyp(e, v) < 22) || (e.running && hyp(e, v) < 10)) this.soundAt(e, () => this.sfx.step(e.kind === 'monster'));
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
    a.rescue = 0;
    if (m === this.local) this.ui.toast(`Você largou ${a.name}`);
  }

  // formiga carregada se soltou (se debatendo ou pelas mordidas)
  dropFree(a) {
    const m = this.monster;
    m.carrying = null;
    m.bites = 0;
    m.recoverUntil = this.now + 2;
    m.actReady = this.now + 2;
    this.place(a, m.x + fwdX(m.yaw) * 0.8, m.y, m.z + fwdZ(m.yaw) * 0.8);
    a.yaw = m.yaw + Math.PI;
    this.standUp(a, null);
  }

  // som vindo de onde a coisa está, abafado se tiver terra no meio
  soundAt(p, fn) {
    const v = this.viewer();
    const y = (p.y ?? p.floor ?? 0) + 0.5;
    const clear = this.map.los(v.x, v.y + v.eye, v.z, p.x, y, p.z, 0.05);
    this.sfx.at(p.x, y, p.z, clear ? 0 : 0.8, fn);
  }

  viewer() {
    if (this.local.kind === 'monster' || this.local.inGame) return this.local;
    if (!this.spectate || !this.spectate.inGame) this.spectate = this.ants.find((a) => a.alive) || this.ants.find((a) => a.inGame) || this.local;
    return this.spectate;
  }

  // fúria: muito tempo sem derrubar ninguém deixa o monstro mais rápido (0..1)
  fury() {
    if (this.monster.ctrl) return 0; // só o monstro jogador fica furioso
    return clamp((this.now - this.monster.calmSince - FURY.wait) / FURY.full, 0, 1);
  }

  update(dt) {
    dt = Math.min(dt, 0.05);
    if (this.freezeUntil && performance.now() < this.freezeUntil) dt *= 0.08; // impacto
    this.now += dt;
    this.events.update(dt);
    this.trails.update(dt);
    this.burst.update(dt);
    this.ambience.update(dt, this.map, this.viewer(), this.now);
    this.tut && this.tut.update(dt);
    const fu = this.fury(), step = fu >= 1 ? 2 : fu >= 0.5 ? 1 : 0;
    if (step > this.furyStep) {
      this.furyStep = step;
      if (this.role === 'monster') this.ui.toast(step === 2 ? 'Fúria total: você está bem mais rápido' : 'Fúria: você está ficando mais rápido', 'good', 2.5);
      else this.ui.toast(step === 2 ? 'O monstro está furioso e muito rápido!' : 'O monstro está ficando furioso...', 'bad', 2.5);
    }
    this.chasePoints(dt);
    const inpL = this.controls.read();
    if (!this.local.inGame && this.local.kind === 'ant' && inpL.next) {
      const list = this.ants.filter((a) => a.inGame);
      if (list.length) this.spectate = list[(list.indexOf(this.spectate) + 1) % list.length];
    }
    // de tempos em tempos o monstro sente onde estão todas as formigas
    if (this.now >= this.nextPing) {
      this.nextPing += PING_EVERY;
      let n = 0;
      for (const a of this.ants) if (a.alive && !a.hidden && a.state !== 'carried') { a.pingUntil = this.now + PING_TIME; n++; }
      if (n) {
        if (this.role === 'monster') { this.ui.toast('Você sente onde estão as formigas!', 'good', 2.5); this.sfx.vibrate(); }
        else if (this.local.alive && !this.local.hidden) { this.ui.toast('O monstro sentiu onde vocês estão!', 'bad', 2.5); this.sfx.vibrate(); }
      }
    }
    for (const e of this.entities) {
      if (e.kind === 'ant' && !e.inGame) continue;
      const inp = e === this.local ? inpL : e.ctrl ? e.ctrl.update(e, this, dt) : emptyInput();
      this.step(e, inp, dt);
    }
    // formiga carregada acompanha a boca do monstro
    const m = this.monster;
    if (m.carrying) {
      const a = m.carrying;
      a.x = m.x + fwdX(m.yaw) * (m.radius + 0.15);
      a.z = m.z + fwdZ(m.yaw) * (m.radius + 0.15);
      a.y = m.y + m.eye * 0.55;
    }
    // seiva grudenta
    for (const p of [...this.puddles]) {
      if (this.now > p.until) { this.scene.remove(p.mesh); this.puddles.splice(this.puddles.indexOf(p), 1); continue; }
      if (hyp(m, p) < 1.1 && m.type !== 'vespa') {
        m.slowUntil = this.now + SAP_TIME;
        this.scene.remove(p.mesh);
        this.puddles.splice(this.puddles.indexOf(p), 1);
        this.near(m) && this.sfx.splat();
        this.ui.toast(m === this.local ? 'Seiva! Você está grudado' : 'O monstro pisou na seiva!', m === this.local ? 'bad' : 'good', 2);
      }
    }
    // teias
    for (const w of [...this.webs])
      for (const a of this.ants) {
        if (!a.alive || a.hidden || hyp(a, w) > 0.85) continue;
        a.stuckUntil = this.now + 3.5;
        a.revealUntil = this.now + 4;
        this.removeWeb(w);
        this.near(a) && this.sfx.web();
        this.ui.toast(a === this.local ? 'Você está presa na teia!' : `${a.name} ficou presa na teia`, a === this.local || this.role === 'ant' ? 'bad' : 'good');
        break;
      }
    this.updateEndgame(dt);
    // fim: ninguém mais de pé para salvar ninguém
    // fim: ninguém de pé e ninguém caída que possa levantar
    if (!this.over && !this.ants.some((a) => a.alive || a.state === 'down')) {
      this.over = true;
      setTimeout(() => this.onEnd(this.results()), 2200);
    }
    this.announceArea();
    this.render(dt);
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
    const text = lm ? LANDMARKS[lm.landmark].name : LEVEL_NAMES[lv][0].toUpperCase() + LEVEL_NAMES[lv].slice(1);
    this.ui.place(text);
  }

  // meta de fuga: todas as formigas que ainda estão vivas (de pé ou já fora) precisam escapar
  escapeGoal() {
    const escaped = this.ants.filter((a) => a.state === 'escaped').length;
    const need = escaped + this.ants.filter((a) => a.alive).length;
    return { escaped, need };
  }

  results() {
    const { escaped, need } = this.escapeGoal();
    const caught = this.ants.length - escaped;
    return { points: this.juice.total, cats: this.juice.summary(), escaped, need, caught, eggs: this.eggsTaken, total: this.eggs.length, antsWin: escaped > 0 && escaped >= need, role: this.role, monster: this.monster.def.name, you: this.local.state };
  }

  // marcadores na tela (nome + tempo) para quem precisa de ajuda / onde enterrar
  markers(v) {
    const out = [];
    if (this.role === 'monster') {
      const m = this.local;
      if (m.carrying) for (const s of this.spots) if (!s.ant) out.push({ x: s.x + s.nx * 0.4, y: s.y + 1.3, z: s.z + s.nz * 0.4, text: `enterrar · ${Math.round(hyp(s, m))} m${arrow(s.y - m.y)}`, cls: 'spot' });
      if (this.eggEvent && this.now - this.eggEvent.t < 4) {
        const n = this.eggEvent;
        out.push({ x: n.x, y: n.y + 0.8, z: n.z, text: `barulho · ${Math.round(hyp(n, m))} m${arrow(n.y - m.y)}`, cls: 'spot' });
      }
      for (const a of this.ants) {
        if (this.now < a.pingUntil && a.state !== 'down') out.push({ x: a.x, y: a.y + 0.9, z: a.z, text: `${a.name} · ${Math.round(hyp(a, m))} m${arrow(a.y - m.y)}`, cls: 'spot' });
        if (a.state === 'down') out.push({ x: a.x, y: a.y + 0.6, z: a.z, text: `${a.name} caída`, cls: 'down' });
        if (a.state === 'buried') out.push({ x: a.spot.x, y: a.spot.y + 1.4, z: a.spot.z, text: `${a.name} · ${Math.ceil(a.buryT)} s`, cls: 'buried' });
      }
    } else {
      for (const a of this.ants) {
        if (a === v) continue;
        if (a.state === 'down') out.push({ x: a.x, y: a.y + 0.6, z: a.z, text: `${a.name} caída · ${Math.round(hyp(a, v))} m${arrow(a.y - v.y)}`, cls: 'down' });
        if (a.state === 'carried') out.push({ x: a.x, y: a.y + 0.6, z: a.z, text: `${a.name} carregada${arrow(a.y - v.y)}`, cls: 'down' });
        if (a.state === 'buried') out.push({ x: a.spot.x, y: a.spot.y + 1.4, z: a.spot.z, text: `${a.name} · ${Math.ceil(a.buryT)} s${arrow(a.spot.y - v.y)}`, cls: 'buried' });
      }
    }
    // ovo na mão: mostra a Câmara da Rainha
    if (this.role === 'ant' && v.egg) {
      const h = this.map.hall;
      out.push({ x: h.x, y: h.f + 2.2, z: h.z, text: `rainha · ${Math.round(hyp(h, v))} m${arrow(h.f - v.y)}`, cls: 'exit' });
    }
    out.push(...this.events.markers(v));
    if (this.tut) out.push(...this.tut.markers());
    // saídas e escotilha (os dois lados veem)
    const me = this.role === 'monster' ? this.local : v;
    if (this.exitsPowered)
      for (const ex of this.exits)
        out.push({ x: ex.x, y: ex.y + 2.4, z: ex.z, text: `${ex.open ? 'saída aberta' : `saída · cavada ${Math.round(ex.dig * 100)}%`} · ${Math.round(hyp(ex, me))} m${arrow(ex.y - me.y)}`, cls: 'exit' });
    if (this.hatch.open) out.push({ x: this.hatch.x, y: this.hatch.y + 1, z: this.hatch.z, text: `escotilha · ${Math.round(hyp(this.hatch, me))} m${arrow(this.hatch.y - me.y)}`, cls: 'exit' });
    return out;
  }

  // respiração do monstro e arranhões do outro lado da parede (para quem é formiga)
  monsterSounds(dt, v) {
    const m = this.monster;
    if (!v.inGame || m.camo) return;
    const d = hyp(v, m);
    this.growlT = (this.growlT ?? 2) - dt;
    if (d < 18 && this.growlT <= 0) {
      this.growlT = 2.5 + Math.random() * 2.5;
      this.soundAt(m, () => this.sfx.growl());
    }
    this.scratchT = (this.scratchT ?? 5) - dt;
    if (d > 4 && d < 15 && this.scratchT <= 0 && !this.map.sees(m, v)) {
      this.scratchT = 6 + Math.random() * 6;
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
    for (const l of this.mapLights) {
      const p = l.userData.pos, k = m.camo ? 0 : clamp(1 - Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z) / 14, 0, 1);
      l.intensity = l.userData.base * (k > 0 ? fl(l, k) : 1);
    }
    const lamp = this.lamp;
    if (this.role === 'monster') { lamp.intensity = lamp.userData.base; return; }
    const k = m.camo || !v.inGame ? 0 : clamp(1 - hyp(v, m) / 12, 0, 1);
    if (k > 0.45 && now > this.blackNext) {
      this.blackUntil = now + 0.7 + Math.random() * 1.3;
      this.blackNext = now + 9 + Math.random() * 10;
    }
    lamp.intensity = lamp.userData.base * (now < this.blackUntil ? 0.03 : k > 0 ? fl(lamp, k) : 1);
  }

  render(dt) {
    const v = this.viewer();
    this.stepDirt(dt);
    this.flicker(dt, v);
    const monsterLocal = this.role === 'monster';
    for (const e of this.entities) {
      const mdl = e.model;
      if (e.kind === 'ant' && (!e.inGame || e.state === 'buried')) { mdl.root.visible = false; continue; }
      mdl.root.visible = e !== v && !e.hidden;
      mdl.root.position.set(e.x, e.y + (e.lift || 0), e.z);
      mdl.root.rotation.y = e.yaw;
      mdl.animate(dt, e.speedNow, e.kind === 'ant' ? 9 : 3.5, e.kind === 'ant' ? 0.45 : 0.35);
      if (e.kind === 'ant') {
        setXray(mdl, monsterLocal && ((this.now < e.revealUntil && hyp(e, v) < 30) || this.now < e.pingUntil || e.state === 'down' || (e.alive && !e.hidden && this.senses(v, e))));
        mdl.root.rotation.z = e.state === 'down' ? 1.3 : e.state === 'carried' ? 1.6 + Math.sin(this.now * 14) * 0.25 : e.collecting || e.action ? Math.sin(this.now * 18) * 0.05 : 0;
        if (e.state === 'carried') mdl.root.rotation.y = this.monster.yaw + Math.PI / 2;
      } else {
        setAlpha(mdl, !monsterLocal && e.camo ? 0.06 : 1);
        mdl.root.rotation.z = this.now < e.stunUntil ? Math.sin(this.now * 22) * 0.12 : 0;
        const s = e.atkT >= 0 ? Math.sin(e.atkT * Math.PI) : 0;
        if (mdl.arms) mdl.arms.forEach((a) => (a.rotation.x = s * 1.2));
        mdl.body.rotation.x = -s * 0.15;
        if (mdl.tongue) mdl.tongue.userData.set(e.tongueT >= 0 ? Math.sin(e.tongueT * Math.PI) * e.tongueLen : 0);
        if (mdl.hind) mdl.hind.forEach((h) => (h.rotation.x = e.dashT > 0 ? -0.8 : 0));
        if (mdl.wings) mdl.wings.forEach((w, i) => (w.rotation.z = Math.sin(this.now * 60 + i * Math.PI) * 0.35));
        if (mdl.tail) mdl.tail.rotation.x = e.atkT >= 0 ? -Math.sin(e.atkT * Math.PI) * 0.5 : 0;
      }
    }
    // lugares de enterro: marcação vermelha só para o monstro jogador
    for (const s of this.spots) {
      s.mark.visible = monsterLocal && !s.ant;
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

    // zumbido da vespa: visão escurece
    this.scene.fog.density = this.baseFog * (v.kind === 'ant' && this.now < v.dazeUntil ? 2.6 : 1);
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
      if (v.slideT > 0) eye -= 0.17 * Math.min(1, v.slideT / 0.15);
      cam.position.set(v.x, v.y + (v.lift || 0) + eye + bob, v.z);
      if (this.now < (this.shakeUntil || 0)) { cam.position.x += (Math.random() - 0.5) * 0.08; cam.position.y += (Math.random() - 0.5) * 0.08; }
      if (v.hidden) { cam.position.x += v.hidden.nx * 0.35; cam.position.z += v.hidden.nz * 0.35; }
    }
    // desabamento: a terra treme cada vez mais
    if (this.collapseEnd !== null && this.collapseEnd > this.now) {
      const k = 0.012 + 0.04 * (1 - (this.collapseEnd - this.now) / this.collapseLen);
      cam.position.x += (Math.random() - 0.5) * k;
      cam.position.y += (Math.random() - 0.5) * k;
      cam.position.z += (Math.random() - 0.5) * k;
    }
    cam.rotation.y = v.yaw;
    cam.rotation.x = v === this.local ? v.pitch : 0;
    cam.rotation.z = 0;
    // velocidade: o campo de visão abre correndo e deslizando; impacto treme
    if (this.baseFov === undefined) this.baseFov = cam.fov;
    const fast = v === this.local && v.inGame ? (v.slideT > 0 ? 14 : v.running && v.speedNow > 2 ? 7 : 0) + (this.now < (v.boostUntil || 0) ? 4 : 0) : 0;
    const fov = cam.fov + (this.baseFov + fast - cam.fov) * Math.min(1, dt * 6);
    if (Math.abs(fov - cam.fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
    if (this.freezeUntil && performance.now() < this.freezeUntil + 120) { cam.position.x += (Math.random() - 0.5) * 0.12; cam.position.y += (Math.random() - 0.5) * 0.12; }
    if (this.scareUntil > this.now && v === this.local) {
      // cara a cara com o monstro, bem de perto
      const m = this.monster, k = (this.scareUntil - this.now) / 0.75;
      const hx = m.x + fwdX(m.yaw) * (m.radius + 0.5), hz = m.z + fwdZ(m.yaw) * (m.radius + 0.5);
      cam.position.set(hx + (Math.random() - 0.5) * 0.08, m.y + m.eye * 0.8 + (Math.random() - 0.5) * 0.08, hz);
      cam.lookAt(m.x, m.y + m.eye * 0.75, m.z);
      cam.rotation.z += Math.sin(this.now * 50) * 0.06 * k;
      m.model.root.visible = true;
    }
    const showVm = v === this.local && (v.kind === 'monster' || (v.alive && !v.hidden));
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
      if (v.kind === 'ant') animateViewmodel(this.viewmodel, v.collecting || v.action ? (this.now * 3) % 1 : v.biteReady > this.now ? (v.biteReady - this.now) / BITE_CD : 0, bob * 0.5);
      else {
        animateViewmodel(this.viewmodel, v.atkT >= 0 ? v.atkT : 0, bob * 0.5);
        if (this.viewmodel.userData.tongue) this.viewmodel.userData.tongue.userData.set(v.tongueT >= 0 ? Math.sin(v.tongueT * Math.PI) * v.tongueLen : 0);
      }
    }

    // ovos
    const L = this.local;
    const help = this.role === 'ant' && L.alive ? this.helpTarget(L) : null;
    const aim = this.role === 'ant' && L.alive && (!help || help.kind === 'selfheal') ? this.aimEgg(L) : null;
    for (const egg of this.eggs) {
      if (egg.taken) continue;
      // monstro jogador vê os ovos através das paredes
      const xr = this.role === 'monster';
      egg.outline.visible = egg === aim || xr;
      egg.outline.material.depthTest = !xr;
      egg.outline.renderOrder = xr ? 9 : 0;
      egg.halo.material.depthTest = !xr;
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
    this.sfx.chase(dt, clamp(chase, 0, 1));
    this.sfx.ambient(dt);
    this.sfx.listen(cam);
    // música tensa: sempre tocando, mais alta quanto mais perto
    let dm = 99;
    if (monsterLocal) for (const a of this.ants) { if (a.alive) dm = Math.min(dm, hyp(a, v)); }
    else if (v.inGame) dm = hyp(v, this.monster);
    this.sfx.tension(dt, Math.max(clamp(1 - dm / 45, 0, 1) ** 1.3, this.now < this.events.frenzyUntil ? 0.85 : 0));
    if (!monsterLocal) this.monsterSounds(dt, v);
    this.ui.updateHud(this, { aim, help: aim ? null : help, fear, viewer: v, markers: this.markers(v), camera: cam });
    this.look.render(this.scene, cam, dt, this.now);
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.look.resize();
  }

  dispose() {
    this.scene.traverse((o) => {
      o.geometry && o.geometry.dispose();
      if (o.material) [].concat(o.material).forEach((m) => m.dispose());
    });
    this.look.post.rt.dispose();
  }
}

function leafTexture(fill = '#3f7a24', vein = '#a6d46a') {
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
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const arrow = (dy) => (dy > 2.5 ? ' ↑' : dy < -2.5 ? ' ↓' : '');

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
