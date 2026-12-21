// Eventos no meio da partida: desabamento avisado, água subindo, a rainha chamando,
// frenesi leve e ovo dourado pesado (precisa carregar e entregar; não é ovo grátis).
import * as THREE from 'three';
import { clamp } from './util.js';
import { ANT } from './config.js';

const FIRST = 70, EVERY = [60, 90];
const distLabel = (d) => (d < 8 ? 'perto' : d < 20 ? 'longe' : 'muito longe');
const hyp = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class MatchEvents {
  constructor(g) {
    this.g = g;
    this.next = FIRST;
    this.order = ['collapse', 'flood', 'queen', 'frenzy', 'golden'].sort(() => g.R() - 0.5);
    this.frenzyUntil = 0;
    this.gold = null;
    this.n = 0;
    this.water = null;
    this.jelly = null;
    this.rubble = [];
    this.pendingCollapse = null; // { at, t } desabamento avisado, cai 5 s depois
  }

  update(dt) {
    const g = this.g;
    if (g.now >= this.next && !g.exitsPowered) {
      this.next = g.now + EVERY[0] + g.R() * (EVERY[1] - EVERY[0]);
      const kind = this.order[this.n++ % this.order.length];
      this[kind]();
    }
    if (this.pendingCollapse && g.now >= this.pendingCollapse.at) {
      const t = this.pendingCollapse.t;
      this.pendingCollapse = null;
      this.dropRubble(t);
    }
    this.stepWater(dt);
    this.stepJelly(dt);
    this.stepGold(dt);
    for (const b of this.rubble) {
      if (!b.broken && g.now > b.until) {
        b.broken = true;
        b.group.visible = false;
      }
    }
  }

  // ---------- desabamento: avisado 5 s antes, fecha um túnel por 25 s ----------
  // Nunca fecha a única rota por muito tempo: dura pouco e formigas/monstro quebram segurando/golpeando.
  collapse() {
    const g = this.g, map = g.map;
    const ants = g.ants.filter((a) => a.alive);
    const keepClear = [...g.exits, g.hatch, { x: map.hall.x, y: map.hall.f, z: map.hall.z }, { x: map.spawnRoom.x, y: map.spawnRoom.f, z: map.spawnRoom.z }];
    const cands = map.tunnelMids.filter((t) => {
      const y = map.floorNear(t.x, t.z, t.y + 0.5, 1, 1.5);
      if (y === null || map.antOnlyAt(t.x, y, t.z)) return false;
      const p = { x: t.x, y, z: t.z };
      return hyp(p, g.monster) > 8 && ants.every((a) => hyp(a, p) > 5) && keepClear.every((q) => hyp(q, p) > 10) && g.blockers.every((b) => hyp(b, p) > 5);
    });
    if (!cands.length) return this.flood();
    const t = cands[(g.R() * cands.length) | 0];
    this.pendingCollapse = { at: g.now + 5, t };
    g.netEvent?.('collapseWarn', { x: t.x, y: t.y, z: t.z, dx: t.dx, dz: t.dz, at: g.now + 5 });
    g.sfx.rumble(0.35);
    g.ui.toast('Túnel desabando · 5 s', 'bad', 3);
    g.caption?.('[estrondo: um túnel vai desabar]');
  }

  dropRubble(t) {
    const g = this.g, map = g.map;
    const y = map.floorNear(t.x, t.z, t.y + 0.5, 1, 1.5);
    if (y === null) return;
    const px = -t.dz, pz = t.dx;
    let w = 0;
    for (const sgn of [-1, 1]) {
      let d = 0;
      while (d < 3 && map.field(t.x + px * d * sgn, y + 0.8, t.z + pz * d * sgn) > 0) d += 0.1;
      w = Math.max(w, d);
    }
    const group = new THREE.Group();
    group.position.set(t.x, y, t.z);
    group.rotation.y = Math.atan2(t.dx, t.dz);
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x6a4a30, roughness: 1, flatShading: true });
    for (let i = 0; i < 9; i++) {
      const r = new THREE.Mesh(rockGeo, mat);
      const sc = 0.4 + g.R() * 0.45;
      r.scale.set(sc, sc * 0.8, sc);
      r.position.set((g.R() - 0.5) * 0.5, sc * 0.6 + (i % 3) * 0.45, (i / 8 - 0.5) * (w * 2 + 0.4));
      r.rotation.set(g.R() * 3, g.R() * 3, 0);
      group.add(r);
    }
    g.scene.add(group);
    const b = { kind: 'rubble', x: t.x, y, z: t.z, dx: t.dx, dz: t.dz, half: w + 0.4, hp: 3, maxHp: 3, broken: false, nextHit: 0, group, until: g.now + 25, all: true };
    g.blockers.push(b);
    this.rubble.push(b);
    g.sfx.rumble(0.7);
    if (!g.reduceFx()) g.shakeUntil = g.now + 0.8;
    g.ui.toast('Túnel desabou · 25 s', 'bad', 3);
    g.caption?.('[desabamento]');
  }

  // ---------- água sobe no andar de baixo ----------
  flood() {
    const g = this.g;
    const low = g.map.rooms.filter((o) => g.map.levelOf(o.f + 0.1) === 0).map((o) => o.f).sort((a, b) => a - b);
    if (!low.length) return;
    const top = low[(low.length * 0.6) | 0] + 0.5;
    if (!this.water) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshLambertMaterial({ color: 0x3a7aa0, emissive: 0x0a2638, transparent: true, opacity: 0.62, depthWrite: false }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.userData.looked = true;
      g.scene.add(mesh);
      this.water = { mesh };
    }
    Object.assign(this.water, { t0: g.now, base: low[0] - 0.4, top, y: low[0] - 0.4 });
    this.water.mesh.visible = true;
    g.netEvent?.('flood', { base: low[0] - 0.4, top });
    g.sfx.rumble(0.3);
    g.ui.toast('Água subindo embaixo!', 'bad', 3);
  }

  stepWater() {
    const w = this.water, g = this.g;
    if (!w || !w.mesh.visible) return;
    const t = g.now - w.t0;
    const k = t < 8 ? t / 8 : t < 26 ? 1 : 1 - (t - 26) / 8;
    if (k <= 0 && t > 8) { w.mesh.visible = false; w.y = -99; return; }
    w.y = w.base + (w.top - w.base) * clamp(k, 0, 1);
    w.mesh.position.y = w.y + Math.sin(g.now * 1.3) * 0.02;
  }

  // quanto a água atrasa quem está nela
  slow(e) {
    const f = this.g.now < this.frenzyUntil ? 1.08 : 1; // frenesi leve: +8%
    const w = this.water;
    if (!w || !w.mesh.visible || e.y > w.y - 0.12) return f;
    if (e.kind === 'monster') return e.type === 'vespa' ? 1 : 0.85;
    return 0.7;
  }

  // ---------- a rainha chama: geleia real num lugar do mapa ----------
  queen() {
    const g = this.g, map = g.map;
    const rooms = map.rooms.filter((o) => o.role !== 'exit' && o.kind !== 'balcony' && hyp(o, g.monster) > 14);
    if (!rooms.length) return;
    const o = rooms[(g.R() * rooms.length) | 0];
    const y = map.floorNear(o.x, o.z, o.f + 0.5, 1, 2) ?? o.f;
    if (!this.jelly) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), new THREE.MeshStandardMaterial({ color: 0xfff1a0, emissive: 0xffc030, emissiveIntensity: 1.2, roughness: 0.2 }));
      const light = new THREE.PointLight(0xffd060, 3, 7, 1);
      mesh.add(light);
      g.scene.add(mesh);
      this.jelly = { mesh };
    }
    Object.assign(this.jelly, { x: o.x, y, z: o.z, until: g.now + 40, on: true });
    g.netEvent?.('queen', { x: o.x, y, z: o.z });
    this.jelly.mesh.position.set(o.x, y + 0.45, o.z);
    this.jelly.mesh.visible = true;
    g.sfx.exit();
    g.ui.toast('A rainha chamou! 🍯', g.role === 'monster' ? 'bad' : 'good', 3);
  }

  stepJelly() {
    const j = this.jelly, g = this.g;
    if (!j || !j.on) return;
    j.mesh.position.y = j.y + 0.45 + Math.sin(g.now * 3) * 0.08;
    j.mesh.rotation.y += 0.03;
    if (g.now > j.until) { j.on = false; j.mesh.visible = false; return; }
    if (g.netClient) return; // online: quem pega é decidido no host
    for (const a of g.ants) {
      if (!a.alive || hyp(a, j) > 1.3 || Math.abs(a.y - j.y) > 1.2) continue;
      j.on = false;
      j.mesh.visible = false;
      if (a.state === 'hurt') { a.state = 'ok'; a.hp = ANT.hp; a.heal = 0; }
      a.stamina = Math.max(a.stamina, 5);
      a.exhausted = false;
      a.boostUntil = g.now + 10;
      if (a === g.local) g.sfx.collect();
      g.netEvent?.('jellyTaken', { by: g.ants.indexOf(a) });
      g.ui.toast(a === g.local ? 'Geleia real! 🍯' : `${a.name} pegou a geleia`, g.role === 'monster' ? 'bad' : 'good', 2.5);
      break;
    }
  }

  // ---------- frenesi: todo mundo mais rápido e a música no máximo ----------
  frenzy() {
    const g = this.g;
    this.frenzyUntil = g.now + 10;
    g.netEvent?.('frenzy', {});
    g.sfx.exit();
    g.ui.toast('Frenesi!', '', 2);
    g.caption?.('[frenesi: todos mais rápidos]');
  }

  // ---------- ovo dourado: pesado e barulhento, precisa carregar até a rainha ----------
  golden() {
    const g = this.g, map = g.map;
    const carried = g.ants.filter((a) => a.egg).length;
    const rooms = map.rooms.filter((o) => o.role !== 'exit' && o.kind !== 'balcony' && hyp(o, g.monster) > 12);
    if (!rooms.length || g.exitsPowered || g.eggsTaken + carried >= g.eggs.length) return this.queen();
    const o = rooms[(g.R() * rooms.length) | 0];
    const y = map.floorNear(o.x, o.z, o.f + 0.5, 1, 2) ?? o.f;
    if (!this.gold) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ color: 0xffd34d, emissive: 0xffa000, emissiveIntensity: 1.1, roughness: 0.15, metalness: 0.6 }));
      mesh.scale.set(0.3, 0.4, 0.3);
      mesh.add(new THREE.PointLight(0xffc030, 4, 8, 1));
      const group = new THREE.Group();
      group.add(mesh);
      g.scene.add(group);
      // objeto-ovo carregável (mesma interface dos ovos normais, sem entrar na contagem do mapa)
      this.gold = { kind: 'egg', heavy: true, mesh, group, progress: 0, taken: false, claim: null };
    }
    Object.assign(this.gold, { x: o.x, y: y + 0.4, floor: y, z: o.z, until: g.now + 50, on: true, taken: false });
    g.netEvent?.('golden', { x: o.x, y, z: o.z });
    this.gold.group.position.set(o.x, y + 0.1, o.z);
    this.gold.group.visible = true;
    g.sfx.exit();
    g.ui.toast('Ovo dourado! ✨', g.role === 'monster' ? 'bad' : 'good', 3);
    g.caption?.('[ovo dourado apareceu]');
  }

  stepGold() {
    const o = this.gold, g = this.g;
    if (!o || !o.on) return;
    o.mesh.position.y = 0.4 + Math.sin(g.now * 4) * 0.08;
    o.mesh.rotation.y += 0.03;
    if (g.now > o.until || g.exitsPowered) { o.on = false; o.group.visible = false; return; }
    if (g.netClient) return; // online: quem pega é decidido no host
    for (const a of g.ants) {
      if (!a.alive || a.egg || hyp(a, o) > 1.2 || Math.abs(a.y - o.floor) > 1.2) continue;
      o.on = false;
      o.taken = true;
      o.group.visible = false;
      a.egg = o;
      a.heavyEgg = true;
      g.eggEvent = { t: g.now, x: o.x, y: o.floor, z: o.z, noise: true };
      if (a === g.local) g.sfx.collect();
      if (!a.model.eggMesh) g.makeEggMesh(a);
      a.model.eggMesh.visible = true;
      g.netEvent?.('goldTaken', { by: g.ants.indexOf(a) });
      g.ui.toast(a === g.local ? 'Ovo dourado pesado!' : `${a.name} pegou o ovo dourado`, g.role === 'monster' ? 'bad' : 'good', 2.5);
      break;
    }
  }

  // derrubada com o ovo dourado: ele volta para o chão, pegável de novo
  dropGold(a) {
    const o = this.gold;
    if (!o) return;
    const f = this.g.map.floorNear(a.x, a.z, a.y + 0.3, 1, 2) ?? a.y;
    Object.assign(o, { x: a.x, z: a.z, floor: f, y: f + 0.4, on: true, taken: false, until: this.g.now + 50 });
    o.group.position.set(a.x, f + 0.1, a.z);
    o.group.visible = true;
    this.g.netEvent?.('goldDrop', { x: a.x, y: f, z: a.z });
  }

  // online cliente: só o relógio visual dos eventos (host manda o começo/fim)
  updateClient(dt) {
    const g = this.g;
    if (this.pendingCollapse && g.now >= this.pendingCollapse.at) {
      const t = this.pendingCollapse.t;
      this.pendingCollapse = null;
      this.dropRubble(t);
    }
    this.stepWater(dt);
    this.stepJelly(dt);
    this.stepGold(dt);
    for (const b of this.rubble)
      if (!b.broken && g.now > b.until) { b.broken = true; b.group.visible = false; }
  }

  // online cliente: replay do evento que o host disparou (src/netevents.js)
  applyRemote(kind, d) {
    const g = this.g;
    if (kind === 'collapseWarn') {
      this.pendingCollapse = { at: Math.max(g.now + 0.5, d.at), t: { x: d.x, y: d.y, z: d.z, dx: d.dx, dz: d.dz } };
      g.sfx.rumble(0.35);
      g.ui.toast('Túnel desabando · 5 s', 'bad', 3);
      g.caption?.('[estrondo: um túnel vai desabar]');
    } else if (kind === 'flood') {
      if (!this.water) {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshLambertMaterial({ color: 0x3a7aa0, emissive: 0x0a2638, transparent: true, opacity: 0.62, depthWrite: false }));
        mesh.rotation.x = -Math.PI / 2;
        mesh.userData.looked = true;
        g.scene.add(mesh);
        this.water = { mesh };
      }
      Object.assign(this.water, { t0: g.now, base: d.base, top: d.top, y: d.base });
      this.water.mesh.visible = true;
      g.sfx.rumble(0.3);
      g.ui.toast('Água subindo embaixo!', 'bad', 3);
    } else if (kind === 'queen') {
      if (!this.jelly) {
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), new THREE.MeshStandardMaterial({ color: 0xfff1a0, emissive: 0xffc030, emissiveIntensity: 1.2, roughness: 0.2 }));
        mesh.add(new THREE.PointLight(0xffd060, 3, 7, 1));
        g.scene.add(mesh);
        this.jelly = { mesh };
      }
      Object.assign(this.jelly, { x: d.x, y: d.y, z: d.z, until: g.now + 40, on: true });
      this.jelly.mesh.position.set(d.x, d.y + 0.45, d.z);
      this.jelly.mesh.visible = true;
      g.sfx.exit();
      g.ui.toast('A rainha chamou! 🍯', g.role === 'monster' ? 'bad' : 'good', 3);
    } else if (kind === 'golden') {
      if (!this.gold) {
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ color: 0xffd34d, emissive: 0xffa000, emissiveIntensity: 1.1, roughness: 0.15, metalness: 0.6 }));
        mesh.scale.set(0.3, 0.4, 0.3);
        mesh.add(new THREE.PointLight(0xffc030, 4, 8, 1));
        const group = new THREE.Group();
        group.add(mesh);
        g.scene.add(group);
        this.gold = { kind: 'egg', heavy: true, mesh, group, progress: 0, taken: false, claim: null };
      }
      Object.assign(this.gold, { x: d.x, y: d.y + 0.4, floor: d.y, z: d.z, until: g.now + 50, on: true, taken: false });
      this.gold.group.position.set(d.x, d.y + 0.1, d.z);
      this.gold.group.visible = true;
      g.sfx.exit();
      g.ui.toast('Ovo dourado! ✨', g.role === 'monster' ? 'bad' : 'good', 3);
      g.caption?.('[ovo dourado apareceu]');
    } else if (kind === 'jellyTaken') {
      const a = g.ants[d.by];
      if (this.jelly) { this.jelly.on = false; this.jelly.mesh.visible = false; }
      if (a === g.local) g.sfx.collect();
      if (a) g.ui.toast(a === g.local ? 'Geleia real! 🍯' : `${a.name} pegou a geleia`, g.role === 'monster' ? 'bad' : 'good', 2.5);
    } else if (kind === 'frenzy') {
      this.frenzyUntil = g.now + 10;
      g.sfx.exit();
      g.ui.toast('Frenesi!', '', 2);
      g.caption?.('[frenesi: todos mais rápidos]');
    } else if (kind === 'goldTaken') {
      const a = g.ants[d.by];
      if (this.gold) { this.gold.on = false; this.gold.taken = true; this.gold.group.visible = false; }
      if (a) {
        a.heavyEgg = true;
        if (a.model && !a.model.eggMesh) g.makeEggMesh(a);
        if (a.model?.eggMesh) a.model.eggMesh.visible = true;
        if (a === g.local) g.sfx.collect();
        g.ui.toast(a === g.local ? 'Ovo dourado pesado!' : `${a.name} pegou o ovo dourado`, g.role === 'monster' ? 'bad' : 'good', 2.5);
      }
    } else if (kind === 'goldDrop' && this.gold) {
      const o = this.gold;
      Object.assign(o, { x: d.x, z: d.z, floor: d.y, y: d.y + 0.4, on: true, taken: false, until: g.now + 50 });
      o.group.position.set(d.x, d.y + 0.1, d.z);
      o.group.visible = true;
    }
  }

  markers(v) {
    const out = [];
    const j = this.jelly, o = this.gold;
    if (j && j.on) out.push({ x: j.x, y: j.y + 1.1, z: j.z, text: `geleia real · ${distLabel(hyp(j, v))}`, cls: 'exit' });
    if (o && o.on) out.push({ x: o.x, y: o.y + 1.2, z: o.z, text: `ovo dourado · ${distLabel(hyp(o, v))}`, cls: 'exit' });
    return out;
  }
}
