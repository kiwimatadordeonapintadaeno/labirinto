// Eventos no meio da partida: desabamento, água subindo, a rainha chamando, frenesi e ovo dourado.
import * as THREE from 'three';
import { clamp } from './util.js';

const FIRST = 50, EVERY = [45, 65];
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
  }

  update(dt) {
    const g = this.g;
    if (g.now >= this.next && !g.exitsPowered) {
      this.next = g.now + EVERY[0] + g.R() * (EVERY[1] - EVERY[0]);
      const kind = this.order[this.n++ % this.order.length];
      this[kind]();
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

  // ---------- desabamento: pedras fecham um túnel por um tempo ----------
  collapse() {
    const g = this.g, map = g.map;
    const ants = g.ants.filter((a) => a.alive);
    const cands = map.tunnelMids.filter((t) => {
      const y = map.floorNear(t.x, t.z, t.y + 0.5, 1, 1.5);
      if (y === null || map.antOnlyAt(t.x, y, t.z)) return false;
      const p = { x: t.x, y, z: t.z };
      return hyp(p, g.monster) > 6 && ants.some((a) => hyp(a, p) < 26 && hyp(a, p) > 5) && g.blockers.every((b) => hyp(b, p) > 4);
    });
    if (!cands.length) return this.flood();
    const t = cands[(g.R() * cands.length) | 0];
    const y = map.floorNear(t.x, t.z, t.y + 0.5, 1, 1.5);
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
      const s = 0.4 + g.R() * 0.45;
      r.scale.set(s, s * 0.8, s);
      r.position.set((g.R() - 0.5) * 0.5, s * 0.6 + (i % 3) * 0.45, (i / 8 - 0.5) * (w * 2 + 0.4));
      r.rotation.set(g.R() * 3, g.R() * 3, 0);
      group.add(r);
    }
    g.scene.add(group);
    const b = { kind: 'rubble', x: t.x, y, z: t.z, dx: t.dx, dz: t.dz, half: w + 0.4, hp: 4, broken: false, nextHit: 0, group, until: g.now + 45, all: true };
    g.blockers.push(b);
    this.rubble.push(b);
    g.sfx.rumble(0.7);
    g.shakeUntil = g.now + 1.2;
    g.ui.toast(g.role === 'monster' ? 'Desabamento! Um túnel fechou (dá para quebrar com 4 golpes)' : 'Desabamento! Um túnel fechou por uns 45 s', 'bad', 4);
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
    g.sfx.rumble(0.3);
    g.ui.toast('A água está subindo no andar de baixo! Quem estiver lá fica lento', 'bad', 4);
  }

  stepWater() {
    const w = this.water, g = this.g;
    if (!w || !w.mesh.visible) return;
    const t = g.now - w.t0;
    const k = t < 12 ? t / 12 : t < 42 ? 1 : 1 - (t - 42) / 12;
    if (k <= 0 && t > 12) { w.mesh.visible = false; w.y = -99; return; }
    w.y = w.base + (w.top - w.base) * clamp(k, 0, 1);
    w.mesh.position.y = w.y + Math.sin(g.now * 1.3) * 0.02;
  }

  // quanto a água atrasa quem está nela
  slow(e) {
    const f = this.g.now < this.frenzyUntil ? 1.18 : 1;
    const w = this.water;
    if (!w || !w.mesh.visible || e.y > w.y - 0.12) return f;
    if (e.kind === 'monster') return e.type === 'vespa' ? 1 : 0.75;
    return 0.55;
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
    this.jelly.mesh.position.set(o.x, y + 0.45, o.z);
    this.jelly.mesh.visible = true;
    g.sfx.exit();
    g.ui.toast(g.role === 'monster' ? 'A rainha chamou as formigas! Elas vão atrás da geleia real' : 'A rainha chamou! Pegue a geleia real: cura e deixa mais rápida', g.role === 'monster' ? 'bad' : 'good', 4);
  }

  stepJelly() {
    const j = this.jelly, g = this.g;
    if (!j || !j.on) return;
    j.mesh.position.y = j.y + 0.45 + Math.sin(g.now * 3) * 0.08;
    j.mesh.rotation.y += 0.03;
    if (g.now > j.until) { j.on = false; j.mesh.visible = false; return; }
    for (const a of g.ants) {
      if (!a.alive || hyp(a, j) > 1.3 || Math.abs(a.y - j.y) > 1.2) continue;
      j.on = false;
      j.mesh.visible = false;
      if (a.state === 'hurt') { a.state = 'ok'; a.hp = 2; a.heal = 0; }
      a.stamina = Math.max(a.stamina, 5);
      a.exhausted = false;
      a.boostUntil = g.now + 12;
      if (a === g.local) g.sfx.collect();
      g.ui.toast(a === g.local ? 'Geleia real! Curada e mais rápida por 12 s' : `${a.name} pegou a geleia real`, g.role === 'monster' ? 'bad' : 'good', 3);
      break;
    }
  }

  // ---------- frenesi: todo mundo mais rápido e a música no máximo ----------
  frenzy() {
    const g = this.g;
    this.frenzyUntil = g.now + 20;
    g.sfx.exit();
    g.juice.banner('FRENESI!', '#ff5ad8', 'todo mundo 18% mais rápido por 20 s');
  }

  // ---------- ovo dourado: vale um ovo inteiro, entregue na hora ----------
  golden() {
    const g = this.g, map = g.map;
    const rooms = map.rooms.filter((o) => o.role !== 'exit' && o.kind !== 'balcony' && hyp(o, g.monster) > 10);
    if (!rooms.length || g.eggsTaken >= g.eggs.length - 1) return this.frenzy();
    const o = rooms[(g.R() * rooms.length) | 0];
    const y = map.floorNear(o.x, o.z, o.f + 0.5, 1, 2) ?? o.f;
    if (!this.gold) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ color: 0xffd34d, emissive: 0xffa000, emissiveIntensity: 1.1, roughness: 0.15, metalness: 0.6 }));
      mesh.scale.set(0.26, 0.34, 0.26);
      mesh.add(new THREE.PointLight(0xffc030, 4, 8, 1));
      g.scene.add(mesh);
      this.gold = { mesh };
    }
    Object.assign(this.gold, { x: o.x, y, z: o.z, until: g.now + 45, on: true });
    this.gold.mesh.position.set(o.x, y + 0.5, o.z);
    this.gold.mesh.visible = true;
    g.sfx.exit();
    g.juice.banner('OVO DOURADO!', '#ffd34d', g.role === 'monster' ? 'guarde: vale um ovo inteiro para elas' : 'vale um ovo inteiro: corra!');
  }

  stepGold() {
    const o = this.gold, g = this.g;
    if (!o || !o.on) return;
    o.mesh.position.y = o.y + 0.5 + Math.sin(g.now * 4) * 0.1;
    o.mesh.rotation.y += 0.05;
    if (g.now > o.until || g.exitsPowered) { o.on = false; o.mesh.visible = false; return; }
    for (const a of g.ants) {
      if (!a.alive || hyp(a, o) > 1.2 || Math.abs(a.y - o.y) > 1.2) continue;
      o.on = false;
      o.mesh.visible = false;
      g.eggsTaken++;
      g.burst.emit(o.x, o.y + 0.5, o.z, 0xffd34d, 70, 4, 5);
      g.pts(a, 'obj', 600, 'Ovo dourado!');
      if (a === g.local) g.sfx.collect();
      g.ui.toast(`${a === g.local ? 'Você pegou' : a.name + ' pegou'} o ovo dourado! (${g.eggsTaken}/${g.eggs.length})`, g.role === 'monster' ? 'bad' : 'good', 3);
      // o ovo dourado conta como um ovo: um dos normais deixa de ser necessário
      if (g.eggsTaken >= g.eggs.length) g.powerExits();
      break;
    }
  }

  markers(v) {
    const out = [];
    const j = this.jelly, o = this.gold;
    if (j && j.on) out.push({ x: j.x, y: j.y + 1.1, z: j.z, text: `geleia real · ${Math.round(hyp(j, v))} m`, cls: 'exit' });
    if (o && o.on) out.push({ x: o.x, y: o.y + 1.2, z: o.z, text: `ovo dourado · ${Math.round(hyp(o, v))} m`, cls: 'exit' });
    return out;
  }
}
