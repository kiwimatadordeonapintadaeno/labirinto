// A partida: entidades, regras, habilidades dos monstros, ovos, enterro/resgate, saída e câmera.
//
// Estados da formiga:
//   ok -> hurt (1 golpe) -> down (2º golpe, caída) -> carried (monstro carregando)
//   -> buried (enterrada, 30 s para desenterrarem) -> caught (eliminada)
//   escaped = fugiu pela saída
import * as THREE from 'three';
import { AntMap, HC, glowTexture } from './map.js';
import { makeAnt, makeCocoon, makeMound, builders, makeViewmodel, animateViewmodel, setXray, setAlpha } from './models.js';
import {
  ANT, EGGS, EGG_TIME, EGG_REACH, TERROR_RADIUS, ESCAPE_RADIUS, BOT_MONSTER_SPEED, ANT_NAMES, ANT_COLORS, MONSTERS,
  BURY_TIME, MAX_BURIALS, WIGGLE_TIME, LIFT_TIME, DIG_TIME, RESCUE_REACH, CARRY_SPEED, BURIAL_SPOTS, VIEW,
} from './config.js';
import { AntBot, MonsterBot } from './ai.js';
import { clamp, fwdX, fwdZ, rng, canvas } from './util.js';
import { emptyInput } from './controls.js';

const hyp = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Game {
  constructor({ renderer, ui, sfx, controls, role, monsterType, seed, onEnd }) {
    Object.assign(this, { renderer, ui, sfx, controls, role, onEnd });
    this.now = 0;
    this.over = false;
    this.eggsTaken = 0;
    this.exitOpen = false;
    this.webs = [];
    this.eggEvent = null;
    this.R = rng(seed + 99);

    const scene = (this.scene = new THREE.Scene());
    const monsterView = role === 'monster';
    const v = monsterView ? VIEW.monster : VIEW.ant;
    scene.background = new THREE.Color(v.fogColor);
    scene.fog = new THREE.FogExp2(v.fogColor, v.fog);
    scene.add(new THREE.HemisphereLight(0x6a5a50, 0x1a0e08, v.ambient));

    this.map = new AntMap(seed);
    this.map.build(scene);

    this.camera = new THREE.PerspectiveCamera(monsterView ? 80 : 74, innerWidth / innerHeight, 0.03, 90);
    this.camera.rotation.order = 'YXZ';
    scene.add(this.camera);
    const lamp = new THREE.PointLight(v.lampColor, v.lamp, v.lampRange, 1);
    lamp.position.set(0, 0.15, 0);
    this.camera.add(lamp);

    // ---- entidades ----
    const map = this.map, sp = map.chambers[map.antSpawn];
    this.ants = [];
    for (let i = 0; i < 4; i++) {
      const name = role === 'ant' && i === 0 ? 'Você' : ANT_NAMES[i];
      const a = this.makeEntity('ant', { name, color: ANT_COLORS[i], idx: i });
      const ang = (i / 4) * Math.PI * 2;
      this.place(a, sp.x + Math.cos(ang) * 1.5, sp.z + Math.sin(ang) * 1.5);
      a.yaw = this.R() * Math.PI * 2;
      a.model = makeAnt(ANT_COLORS[i]);
      scene.add(a.model.root);
      this.ants.push(a);
    }
    const ms = map.chambers[map.monsterSpawn];
    const m = (this.monster = this.makeEntity('monster', { name: MONSTERS[monsterType].name }));
    m.type = monsterType;
    m.def = MONSTERS[monsterType];
    m.radius = m.def.radius;
    m.eye = m.def.eye;
    m.carrying = null;
    m.actReady = 0;
    this.place(m, ms.x, ms.z);
    m.model = builders[monsterType]();
    scene.add(m.model.root);
    this.entities = [...this.ants, m];

    this.local = role === 'ant' ? this.ants[0] : m;
    for (const e of this.entities) if (e !== this.local) e.ctrl = e.kind === 'ant' ? new AntBot() : new MonsterBot();
    this.viewmodel = makeViewmodel(role === 'ant' ? 'ant' : monsterType);
    this.camera.add(this.viewmodel);
    this.spectate = null;

    this.makeEggs();
    this.makeExit();
    this.makeSpots();
    this.webTex = webTexture();
    ui.setupHud(this);
  }

  makeEntity(kind, o) {
    return {
      kind, ...o, x: 0, z: 0, y: 0, yaw: 0, pitch: 0,
      radius: ANT.radius, eye: ANT.eye, hp: 2, state: 'ok',
      stamina: ANT.stamina, exhausted: false, boostUntil: 0, safeUntil: 0, stuckUntil: 0, revealUntil: 0,
      atkReady: 0, recoverUntil: 0, atkT: -1, abilityReady: 3, camo: false, camoUntil: 0,
      dashT: 0, pullT: 0, tongueT: -1, tongueLen: 0, stepT: 0, speedNow: 0,
      rescue: 0, wiggle: 0, buryT: 0, burials: 0, spot: null, action: null,
      // de pé e jogando (pode andar, coletar, ser atacada)
      get alive() { return this.state === 'ok' || this.state === 'hurt'; },
      // ainda na partida (pode ser salva)
      get inGame() { return this.state !== 'caught' && this.state !== 'escaped'; },
    };
  }

  place(e, x, z) {
    for (let r = 0; r < 4; r += 0.25)
      for (let k = 0; k < 12; k++) {
        const px = x + Math.cos(k) * r, pz = z + Math.sin(k) * r;
        if (this.map.walkable(px, pz, e.radius + 0.1, e.kind === 'monster')) {
          e.x = px; e.z = pz; e.y = this.map.floorAt(px, pz);
          return;
        }
      }
    e.x = x; e.z = z;
  }

  // ---------- ovos ----------
  makeEggs() {
    const map = this.map, R = this.R;
    const cands = [];
    map.chambers.forEach((c, i) => {
      if (i === map.antSpawn || i === map.exitChamber) return;
      cands.push({ x: c.x, z: c.z, r: c.r * 0.6 });
    });
    map.tunnelMids.forEach((t) => cands.push({ x: t.x, z: t.z, r: 0.8 }));
    for (let i = cands.length - 1; i > 0; i--) {
      const j = (R() * (i + 1)) | 0;
      [cands[i], cands[j]] = [cands[j], cands[i]];
    }
    cands.splice(0, cands.length, ...cands.filter((c) => c.r > 1), ...cands.filter((c) => c.r <= 1));
    const eggGeo = new THREE.SphereGeometry(1, 18, 14);
    const glow = glowTexture();
    this.eggs = [];
    for (const c of cands) {
      if (this.eggs.length >= EGGS) break;
      let p = null;
      for (let t = 0; t < 40 && !p; t++) {
        const a = R() * 6.28, d = R() * c.r;
        const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
        if (map.sdfAt(x, z) > 1.2 && this.eggs.every((e) => Math.hypot(e.x - x, e.z - z) > 6)) p = { x, z };
      }
      if (!p) continue;
      const g = new THREE.Group();
      const y = map.floorAt(p.x, p.z);
      g.position.set(p.x, y, p.z);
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
      this.eggs.push({ kind: 'egg', x: p.x, z: p.z, y: y + 0.27, progress: 0, taken: false, group: g, outline, halo, claim: null });
    }
  }

  pickEggFor(e) {
    let best = null, bs = 1e9;
    for (const egg of this.eggs) {
      if (egg.taken) continue;
      let s = hyp(egg, e);
      if (egg.claim && egg.claim !== e && egg.claim.alive) s += 25;
      s += hyp(egg, this.monster) < 8 ? 15 : 0;
      if (s < bs) { bs = s; best = egg; }
    }
    if (best) {
      for (const egg of this.eggs) if (egg.claim === e) egg.claim = null;
      best.claim = e;
    }
    return best;
  }

  patrolPoint() {
    const buried = this.ants.filter((a) => a.state === 'buried');
    if (buried.length && this.R() < 0.4) {
      const b = buried[(this.R() * buried.length) | 0], a = this.R() * 6.28;
      return { x: b.spot.x + Math.cos(a) * 5, z: b.spot.z + Math.sin(a) * 5 };
    }
    if (this.exitOpen && this.R() < 0.6) {
      const a = this.R() * 6.28;
      return { x: this.map.exit.x + Math.cos(a) * 3, z: this.map.exit.z + Math.sin(a) * 3 };
    }
    const left = this.eggs.filter((e) => !e.taken);
    if (left.length && this.R() < 0.65) {
      const e = left[(this.R() * left.length) | 0];
      return { x: e.x, z: e.z };
    }
    return this.map.randomPoint(this.R);
  }

  aimEgg(e) {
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

  // formiga caída ou enterrada perto o bastante para ser salva
  rescueTarget(e) {
    let best = null, bd = RESCUE_REACH;
    for (const a of this.ants) {
      if (a === e || (a.state !== 'down' && a.state !== 'buried')) continue;
      const p = a.state === 'buried' ? a.spot : a;
      const d = hyp(p, e);
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }

  takeEgg(egg, e) {
    egg.taken = true;
    egg.group.visible = false;
    this.eggsTaken++;
    this.eggEvent = { t: this.now, x: egg.x, z: egg.z };
    e.revealUntil = this.now + 3;
    if (e === this.local) this.sfx.collect();
    else this.sfx.collectTick();
    if (this.role === 'monster') this.ui.toast('Um ovo foi roubado! A formiga está revelada.', 'bad');
    else this.ui.toast(e === this.local ? 'Você pegou um ovo!' : `${e.name} pegou um ovo`);
    if (this.eggsTaken >= this.eggs.length) this.openExit();
  }

  // ---------- buracos de enterro ----------
  makeSpots() {
    const map = this.map, R = this.R;
    const cands = [
      ...map.chambers.filter((c, i) => i !== map.antSpawn && i !== map.exitChamber).map((c) => ({ x: c.x, z: c.z, r: c.r * 0.5 })),
      ...map.tunnelMids.map((t) => ({ x: t.x, z: t.z, r: 0.6 })),
    ];
    for (let i = cands.length - 1; i > 0; i--) {
      const j = (R() * (i + 1)) | 0;
      [cands[i], cands[j]] = [cands[j], cands[i]];
    }
    const glow = glowTexture();
    this.spots = [];
    for (const c of cands) {
      if (this.spots.length >= BURIAL_SPOTS) break;
      let p = null;
      for (let t = 0; t < 30 && !p; t++) {
        const a = R() * 6.28, d = R() * c.r;
        const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
        const far = this.spots.every((s) => Math.hypot(s.x - x, s.z - z) > 9) && this.eggs.every((s) => Math.hypot(s.x - x, s.z - z) > 2.5);
        if (map.sdfAt(x, z) > 1.3 && !map.antOnlyAt(x, z) && far) p = { x, z };
      }
      if (!p) continue;
      const y = map.floorAt(p.x, p.z);
      const pit = makeMound(false);
      pit.position.set(p.x, y, p.z);
      const mound = makeMound(true);
      mound.position.set(p.x, y, p.z);
      mound.visible = false;
      // marcação que só o monstro vê (através das paredes)
      const mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xff3a20, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      mark.position.set(p.x, y + 1.2, p.z);
      mark.scale.set(1.6, 1.6, 1.6);
      mark.renderOrder = 20;
      mark.visible = false;
      this.scene.add(pit, mound, mark);
      this.spots.push({ x: p.x, z: p.z, y, pit, mound, mark, ant: null });
    }
  }

  nearestFreeSpot(e, max = Infinity) {
    let best = null, bd = max;
    for (const s of this.spots) {
      if (s.ant) continue;
      const d = hyp(s, e);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  // ---------- saída ----------
  makeExit() {
    const { x, z } = this.map.exit;
    const top = this.map.ceilAt(x, z);
    const sky = new THREE.Mesh(new THREE.CircleGeometry(1.4, 24), new THREE.MeshBasicMaterial({ color: 0xdff0ff, fog: false }));
    sky.rotation.x = Math.PI / 2;
    sky.position.set(x, top - 0.3, z);
    const plug = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 1 }));
    plug.scale.set(1.9, 1.0, 1.9);
    plug.position.set(x, HC + 0.6, z);
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(1.0, 1.7, 9, 20, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xfff4d0, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
    );
    shaft.position.set(x, 4.5, z);
    shaft.visible = false;
    const spot = new THREE.SpotLight(0xfff0d0, 0, 22, 0.55, 0.6, 1);
    spot.position.set(x, top - 0.5, z);
    spot.target.position.set(x, 0, z);
    this.scene.add(sky, plug, shaft, spot, spot.target);
    this.exitFx = { plug, shaft, spot };
  }

  openExit() {
    this.exitOpen = true;
    this.exitFx.plug.visible = false;
    this.exitFx.shaft.visible = true;
    this.exitFx.spot.intensity = 60;
    this.sfx.exit();
    this.ui.toast(this.role === 'monster' ? 'Os 7 ovos foram levados! A saída abriu, vigie-a!' : 'Todos os ovos! A saída para a superfície abriu!', 'good', 4);
  }

  // ---------- combate ----------
  attack(m) {
    if (this.now < m.atkReady || m.carrying) return;
    m.atkT = 0;
    this.near(m) && this.sfx.swing();
    const range = m.def.range + (m.camo ? 0.9 : 0);
    const fx = fwdX(m.yaw), fz = fwdZ(m.yaw);
    let best = null, bd = 1e9;
    for (const a of this.ants) {
      if (!a.alive) continue;
      const d = hyp(a, m);
      if (d > range + a.radius) continue;
      const dot = ((a.x - m.x) * fx + (a.z - m.z) * fz) / Math.max(d, 0.01);
      if (dot < 0.35 || !this.map.los(m.x, m.z, a.x, a.z)) continue;
      if (d < bd) { bd = d; best = a; }
    }
    if (best) {
      this.damage(best, m);
      m.atkReady = this.now + 2.4;
      m.recoverUntil = this.now + 1.8;
    } else {
      m.atkReady = this.now + 0.9;
      m.recoverUntil = this.now + 0.6;
    }
    if (m.camo) this.endCamo(m);
  }

  damage(a, m) {
    if (this.now < a.safeUntil || !a.alive) return;
    a.hp--;
    a.safeUntil = this.now + 3;
    m.atkReady = Math.max(m.atkReady, this.now + 2.6);
    if (a === this.local) this.ui.flash();
    if (this.near(a)) this.sfx.hit();
    if (a.hp <= 0) return this.knockDown(a);
    a.state = 'hurt';
    a.boostUntil = this.now + ANT.hurtBoostTime;
    a.stamina = Math.max(a.stamina, 1.5);
    a.exhausted = false;
    if (a.ctrl) { a.ctrl.flee = 4; a.ctrl.repath = 0; }
    this.ui.toast(a === this.local ? 'Você foi ferida! Mais um golpe e você cai.' : `${a.name} foi ferida`, a === this.local ? 'bad' : '');
  }

  knockDown(a) {
    a.state = 'down';
    a.rescue = 0;
    for (const egg of this.eggs) if (egg.claim === a) egg.claim = null;
    if (a === this.local) {
      this.sfx.caught();
      this.controls.stopSprint();
      this.ui.toast('Você caiu! Rasteje e espere alguém te levantar.', 'bad', 4);
    } else {
      this.sfx.sting();
      this.ui.toast(this.role === 'monster' ? `${a.name} caiu! Carregue até um buraco marcado.` : `${a.name} caiu! Vá levantá-la.`, this.role === 'monster' ? 'good' : 'bad', 3.5);
    }
  }

  // monstro aperta "interagir": pegar formiga caída ou enterrar
  monsterAct(m) {
    if (this.now < m.actReady) return;
    if (!m.carrying) {
      let best = null, bd = RESCUE_REACH;
      for (const a of this.ants) {
        if (a.state !== 'down') continue;
        const d = hyp(a, m);
        if (d < bd) { bd = d; best = a; }
      }
      if (!best) return;
      m.carrying = best;
      best.state = 'carried';
      best.wiggle = 0;
      best.rescue = 0;
      m.actReady = this.now + 0.6;
      if (m.camo) this.endCamo(m);
      this.ui.toast(best === this.local ? 'O monstro te pegou! Se debata (segure E) para escapar.' : m === this.local ? `Carregando ${best.name}. Leve até um buraco vermelho.` : `${best.name} está sendo carregada!`, m === this.local ? 'good' : 'bad', 3.5);
      return;
    }
    const s = this.nearestFreeSpot(m, RESCUE_REACH + 0.4);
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
    a.x = s.x; a.z = s.z;
    s.ant = a;
    s.mound.visible = true;
    s.pit.visible = false;
    this.near(a) && this.sfx.sting();
    this.ui.toast(
      a === this.local ? `Você foi enterrada! ${BURY_TIME} s para alguém te desenterrar.` : this.role === 'monster' ? `${a.name} enterrada!` : `${a.name} foi enterrada! ${BURY_TIME} s para desenterrar.`,
      this.role === 'monster' ? 'good' : 'bad', 4,
    );
  }

  unbury(a, by) {
    const s = a.spot;
    s.ant = null;
    s.mound.visible = false;
    s.pit.visible = true;
    a.spot = null;
    this.standUp(a, by);
  }

  standUp(a, by) {
    a.state = 'hurt';
    a.hp = 1;
    a.rescue = 0;
    a.safeUntil = this.now + 4;
    a.boostUntil = this.now + ANT.hurtBoostTime;
    a.stamina = ANT.stamina;
    a.exhausted = false;
    if (by === this.local) this.sfx.collect();
    this.ui.toast(by ? `${by.name === 'Você' ? 'Você salvou' : by.name + ' salvou'} ${a === this.local ? 'você' : a.name}!` : `${a.name} se soltou!`, this.role === 'monster' ? 'bad' : 'good');
  }

  eliminate(a, msg) {
    a.state = 'caught';
    a.model.root.visible = false;
    if (a.spot) { a.spot.ant = null; a.spot.mound.visible = false; a.spot.pit.visible = true; }
    const c = makeCocoon();
    const p = a.spot || a;
    c.position.set(p.x, this.map.floorAt(p.x, p.z), p.z);
    c.rotation.y = a.yaw;
    this.scene.add(c);
    a.spot = null;
    if (a === this.local) this.sfx.caught();
    else this.sfx.sting();
    this.ui.toast(msg || (a === this.local ? 'Você foi eliminada. Assistindo as outras...' : `${a.name} foi eliminada!`), this.role === 'monster' ? 'good' : 'bad', 4);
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
      if (!this.map.walkable(x, z, 0.5)) { x = m.x; z = m.z; }
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.95, 24), new THREE.MeshBasicMaterial({ map: this.webTex, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, this.map.floorAt(x, z) + 0.04, z);
      this.scene.add(mesh);
      this.webs.push({ x, z, mesh });
      if (this.webs.length > 4) this.removeWeb(this.webs[0]);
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
        if (!a.alive) continue;
        const vx = a.x - m.x, vz = a.z - m.z;
        const along = vx * fx + vz * fz, perp = Math.abs(vx * fz - vz * fx);
        if (along < 0.4 || along > 9.5 || perp > 0.65) continue;
        if (!this.map.los(m.x, m.z, a.x, a.z) || along >= ba) continue;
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
    } else if (m.type === 'grilo') {
      m.dashT = 0.55;
      m.dashVX = fx * 14;
      m.dashVZ = fz * 14;
      this.near(m) && this.sfx.jump();
      m.abilityReady = this.now + cd;
    }
  }

  endCamo(m) {
    m.camo = false;
    m.abilityReady = this.now + m.def.ability.cd;
  }

  land(m) {
    let best = null, bd = 1.9;
    for (const a of this.ants) {
      if (!a.alive) continue;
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
  move(e, dx, dz) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.15));
    const sx = e.x, sz = e.z, r = e.radius, mon = e.kind === 'monster';
    for (let i = 0; i < steps; i++) {
      const nx = e.x + dx / steps;
      if (this.map.walkable(nx, e.z, r, mon)) e.x = nx;
      const nz = e.z + dz / steps;
      if (this.map.walkable(e.x, nz, r, mon)) e.z = nz;
    }
    return Math.hypot(e.x - sx, e.z - sz);
  }

  step(e, inp, dt) {
    e.yaw += inp.dyaw;
    e.pitch = clamp(e.pitch + inp.dpitch, -1.25, 1.25);
    let mx = inp.mx, mz = inp.mz;
    const l = Math.hypot(mx, mz);
    if (l > 1) { mx /= l; mz /= l; }
    let sp;
    if (e.kind === 'ant') {
      // estados em que a formiga não anda de pé
      if (e.state === 'carried') {
        e.wiggle += (dt / WIGGLE_TIME) * (inp.interact || l > 0.5 ? 1.5 : 1);
        if (e.wiggle >= 1) this.dropFree(e);
        return;
      }
      if (e.state === 'buried') {
        e.buryT -= dt;
        if (e.buryT <= 0) this.eliminate(e);
        return;
      }
      e.collecting = null;
      e.action = null;
      if (e.state === 'down') {
        sp = ANT.crawl;
        e.running = false;
      } else {
        if (inp.interact) {
          const t = inp.target || this.rescueTarget(e) || this.aimEgg(e);
          if (t && t.kind === 'egg' && !t.taken) { e.collecting = t; mx = mz = 0; }
          else if (t && t.kind === 'ant' && (t.state === 'down' || t.state === 'buried')) { e.action = t; mx = mz = 0; }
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
        if (this.now < e.boostUntil) sp *= ANT.hurtBoost;
        if (this.now < e.stuckUntil) sp *= 0.15;
        if (e.collecting) {
          const eg = e.collecting;
          eg.progress += dt / EGG_TIME;
          if (e === this.local && Math.random() < dt * 4) this.sfx.collectTick();
          if (eg.progress >= 1) this.takeEgg(eg, e);
        }
        if (e.action) {
          const t = e.action;
          t.rescue += dt / (t.state === 'buried' ? DIG_TIME : LIFT_TIME);
          if (e === this.local && Math.random() < dt * 4) this.sfx.collectTick();
          if (t.rescue >= 1) t.state === 'buried' ? this.unbury(t, e) : this.standUp(t, e);
        }
      }
    } else {
      sp = e.def.speed * (e.ctrl ? BOT_MONSTER_SPEED : 1);
      if (e.carrying) sp *= CARRY_SPEED;
      if (this.now < e.recoverUntil) sp *= 0.4;
      if (e.camo) sp *= 0.92;
      if (inp.attack) this.attack(e);
      if (inp.ability) this.ability(e);
      if (inp.interact) this.monsterAct(e);
      if (e.camo && this.now > e.camoUntil) this.endCamo(e);
      if (e.atkT >= 0) { e.atkT += dt / 0.3; if (e.atkT >= 1) e.atkT = -1; }
      if (e.tongueT >= 0) { e.tongueT += dt / 0.4; if (e.tongueT >= 1) e.tongueT = -1; }
    }
    const fx = fwdX(e.yaw), fz = fwdZ(e.yaw), rx = -fz, rz = fx;
    let vx = (fx * mz + rx * mx) * sp, vz = (fz * mz + rz * mx) * sp;
    let lift = 0;
    if (e.dashT > 0) {
      e.dashT -= dt;
      vx = e.dashVX; vz = e.dashVZ;
      lift = Math.sin(Math.PI * (1 - Math.max(e.dashT, 0) / 0.55)) * 0.9;
      if (e.dashT <= 0) this.land(e);
    }
    if (e.pullT > 0) {
      e.pullT -= dt;
      vx = e.pullVX; vz = e.pullVZ;
    }
    const moved = this.move(e, vx * dt, vz * dt);
    e.speedNow = moved / dt;
    e.y = this.map.floorAt(e.x, e.z) + lift;
    e.stepT -= moved;
    if (e.stepT <= 0) {
      e.stepT = e.kind === 'ant' ? 0.6 : 1.1;
      const v = this.viewer();
      if (e === v || (e.kind === 'monster' && !e.camo && hyp(e, v) < 14) || (e.running && hyp(e, v) < 8)) this.sfx.step(e.kind === 'monster');
    }
  }

  // formiga carregada se soltou
  dropFree(a) {
    const m = this.monster;
    m.carrying = null;
    m.recoverUntil = this.now + 2;
    m.actReady = this.now + 2;
    this.place(a, m.x + fwdX(m.yaw) * 0.8, m.z + fwdZ(m.yaw) * 0.8);
    a.yaw = m.yaw + Math.PI;
    this.standUp(a, null);
  }

  viewer() {
    if (this.local.kind === 'monster' || this.local.inGame) return this.local;
    if (!this.spectate || !this.spectate.inGame) this.spectate = this.ants.find((a) => a.alive) || this.ants.find((a) => a.inGame) || this.local;
    return this.spectate;
  }

  update(dt) {
    dt = Math.min(dt, 0.05);
    this.now += dt;
    const inpL = this.controls.read();
    if (!this.local.inGame && this.local.kind === 'ant' && inpL.next) {
      const list = this.ants.filter((a) => a.inGame);
      if (list.length) this.spectate = list[(list.indexOf(this.spectate) + 1) % list.length];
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
    // teias
    for (const w of [...this.webs])
      for (const a of this.ants) {
        if (!a.alive || Math.hypot(a.x - w.x, a.z - w.z) > 0.85) continue;
        a.stuckUntil = this.now + 2.5;
        a.revealUntil = this.now + 4;
        this.removeWeb(w);
        this.near(a) && this.sfx.web();
        this.ui.toast(a === this.local ? 'Você está presa na teia!' : `${a.name} ficou presa na teia`, a === this.local || this.role === 'ant' ? 'bad' : 'good');
        break;
      }
    // fuga
    if (this.exitOpen)
      for (const a of this.ants) {
        if (!a.alive || Math.hypot(a.x - this.map.exit.x, a.z - this.map.exit.z) > ESCAPE_RADIUS) continue;
        a.state = 'escaped';
        a.model.root.visible = false;
        if (a === this.local) this.controls.stopSprint();
        this.ui.toast(a === this.local ? 'Você escapou para a superfície!' : `${a.name} escapou!`, this.role === 'ant' ? 'good' : 'bad');
      }
    // fim: ninguém mais de pé para salvar ninguém
    if (!this.over && !this.ants.some((a) => a.alive)) {
      this.over = true;
      setTimeout(() => this.onEnd(this.results()), 2200);
    }
    this.render(dt);
  }

  results() {
    const escaped = this.ants.filter((a) => a.state === 'escaped').length;
    const caught = this.ants.length - escaped;
    return { escaped, caught, eggs: this.eggsTaken, total: this.eggs.length, antsWin: escaped >= 2, role: this.role, monster: this.monster.def.name, you: this.local.state };
  }

  // marcadores na tela (nome + tempo) para quem precisa de ajuda / onde enterrar
  markers(v) {
    const out = [];
    if (this.role === 'monster') {
      const m = this.local;
      if (m.carrying) for (const s of this.spots) if (!s.ant) out.push({ x: s.x, y: s.y + 1.2, z: s.z, text: `enterrar · ${Math.round(hyp(s, m))} m`, cls: 'spot' });
      for (const a of this.ants) {
        if (a.state === 'down') out.push({ x: a.x, y: a.y + 0.6, z: a.z, text: `${a.name} caída`, cls: 'down' });
        if (a.state === 'buried') out.push({ x: a.spot.x, y: a.spot.y + 0.8, z: a.spot.z, text: `${a.name} · ${Math.ceil(a.buryT)} s`, cls: 'buried' });
      }
    } else {
      for (const a of this.ants) {
        if (a === v) continue;
        if (a.state === 'down') out.push({ x: a.x, y: a.y + 0.6, z: a.z, text: `${a.name} caída · ${Math.round(hyp(a, v))} m`, cls: 'down' });
        if (a.state === 'carried') out.push({ x: a.x, y: a.y + 0.6, z: a.z, text: `${a.name} carregada`, cls: 'down' });
        if (a.state === 'buried') out.push({ x: a.spot.x, y: a.spot.y + 0.8, z: a.spot.z, text: `${a.name} · ${Math.ceil(a.buryT)} s`, cls: 'buried' });
      }
    }
    return out;
  }

  render(dt) {
    const v = this.viewer();
    const monsterLocal = this.role === 'monster';
    for (const e of this.entities) {
      const mdl = e.model;
      if (e.kind === 'ant' && (!e.inGame || e.state === 'buried')) { mdl.root.visible = false; continue; }
      mdl.root.visible = e !== v;
      mdl.root.position.set(e.x, e.y, e.z);
      mdl.root.rotation.y = e.yaw;
      mdl.animate(dt, e.speedNow, e.kind === 'ant' ? 9 : 3.5, e.kind === 'ant' ? 0.45 : 0.35);
      if (e.kind === 'ant') {
        setXray(mdl, monsterLocal && ((this.now < e.revealUntil && hyp(e, v) < 30) || e.state === 'down'));
        mdl.root.rotation.z = e.state === 'down' ? 1.3 : e.state === 'carried' ? 1.6 + Math.sin(this.now * 14) * 0.25 : e.collecting || e.action ? Math.sin(this.now * 18) * 0.05 : 0;
        if (e.state === 'carried') mdl.root.rotation.y = this.monster.yaw + Math.PI / 2;
      } else {
        setAlpha(mdl, !monsterLocal && e.camo ? 0.06 : 1);
        const s = e.atkT >= 0 ? Math.sin(e.atkT * Math.PI) : 0;
        if (mdl.arms) mdl.arms.forEach((a) => (a.rotation.x = s * 1.2));
        mdl.body.rotation.x = -s * 0.15;
        if (mdl.tongue) mdl.tongue.userData.set(e.tongueT >= 0 ? Math.sin(e.tongueT * Math.PI) * e.tongueLen : 0);
        if (mdl.hind) mdl.hind.forEach((h) => (h.rotation.x = e.dashT > 0 ? -0.8 : 0));
      }
    }
    // buracos: marcação vermelha só para o monstro jogador
    for (const s of this.spots) {
      s.mark.visible = monsterLocal && !s.ant;
      s.mark.material.opacity = this.local.carrying ? 0.75 + Math.sin(this.now * 6) * 0.2 : 0.25;
    }

    // câmera
    const cam = this.camera;
    const bob = v.model ? Math.sin(v.model.walk) * (v.kind === 'ant' ? 0.025 : 0.05) * Math.min(v.speedNow / 3, 1) : 0;
    let eye = v.eye;
    if (v.state === 'down') eye = 0.18;
    if (v.state === 'buried') eye = 0.12;
    if (v.state === 'carried') eye = 0.15;
    const vp = v.state === 'buried' ? v.spot : v;
    cam.position.set(vp.x, (v.state === 'buried' ? v.spot.y : v.y) + eye + bob, vp.z);
    cam.rotation.y = v.yaw;
    cam.rotation.x = v === this.local ? v.pitch : 0;
    const showVm = v === this.local && (v.kind === 'monster' || v.alive);
    this.viewmodel.visible = showVm;
    if (showVm) {
      if (v.kind === 'ant') animateViewmodel(this.viewmodel, v.collecting || v.action ? (this.now * 3) % 1 : 0, bob * 0.5);
      else {
        animateViewmodel(this.viewmodel, v.atkT >= 0 ? v.atkT : 0, bob * 0.5);
        if (this.viewmodel.userData.tongue) this.viewmodel.userData.tongue.userData.set(v.tongueT >= 0 ? Math.sin(v.tongueT * Math.PI) * v.tongueLen : 0);
      }
    }

    // ovos
    const L = this.local;
    const help = this.role === 'ant' && L.alive ? this.rescueTarget(L) : null;
    const aim = this.role === 'ant' && L.alive && !help ? this.aimEgg(L) : null;
    for (const egg of this.eggs) {
      if (egg.taken) continue;
      egg.outline.visible = egg === aim;
      egg.halo.material.opacity = 0.35 + Math.sin(this.now * 2 + egg.x) * 0.15;
    }

    // medo
    let fear = 0;
    if (!monsterLocal && v.inGame && v.state !== 'carried') {
      const d = hyp(v, this.monster);
      fear = this.monster.camo ? 0 : clamp(1 - d / TERROR_RADIUS, 0, 1);
    }
    if (v.state === 'buried') fear = Math.max(fear, 1 - v.buryT / BURY_TIME);
    this.sfx.heart(dt, fear);
    this.ui.updateHud(this, { aim, help, fear, viewer: v, markers: this.markers(v), camera: cam });
    this.renderer.render(this.scene, cam);
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    this.scene.traverse((o) => {
      o.geometry && o.geometry.dispose();
      if (o.material) [].concat(o.material).forEach((m) => m.dispose());
    });
  }
}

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
