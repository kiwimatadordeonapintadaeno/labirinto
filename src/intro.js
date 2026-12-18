// Abertura cinematográfica (pulável).
// Monstro: câmera nas formigas paradas -> recua de costas pelo caminho até a
//   câmara do monstro -> o teto treme, racha e ele invade -> entra na visão dele.
// Formiga: câmara do monstro, poeira caindo, tremor, o teto quebra e ele
//   invade -> a câmera recua de costas pelo caminho até a sua formiga -> entra nela.
import * as THREE from 'three';
import { settings } from './settings.js';
import { yawTo, angDiff, clamp } from './util.js';
import { setAlpha } from './models.js';

const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const lerp = (a, b, k) => a + (b - a) * k;

export class Intro {
  constructor(g) {
    this.g = g;
    this.t = 0;
    this.done = false;
    this.role = g.role;
    const map = g.map, m = g.monster, ant = g.ants[0];
    this.m = m;
    this.ant = ant;
    this.reduce = !!settings.reduceEffects;

    // ---- caminho formiga -> monstro, na altura de "olho de câmera" ----
    const raw = map.findPath({ x: ant.x, y: ant.y, z: ant.z }, { x: m.x, y: m.y, z: m.z }, true, true) || [];
    const floorPts = [{ x: ant.x, y: ant.y, z: ant.z }, ...raw, { x: m.x, y: m.y, z: m.z }];
    const pts = [];
    for (const p of floorPts) {
      const last = pts[pts.length - 1];
      if (last && Math.hypot(p.x - last.x, p.z - last.z, p.y - last.y) < 0.9) continue;
      const room = map.ceilAbove(p.x, p.y, p.z, 6) - p.y;
      const h = clamp(Math.min(1.0, room - 0.35), 0.3, 1.0);
      pts.push(new THREE.Vector3(p.x, p.y + h, p.z));
    }
    if (pts.length < 2) pts.push(new THREE.Vector3(m.x, m.y + 1, m.z));
    this.curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    this.len = Math.max(this.curve.getLength(), 1);

    // ponto onde a câmera assiste a invasão (uns 4,5 m antes do monstro)
    this.uWatch = clamp(1 - 4.5 / this.len, 0.35, 0.97);
    // o monstro nasce olhando para o caminho que leva às formigas
    const w = this.curve.getPointAt(this.uWatch);
    m.yaw = yawTo(w.x - m.x, w.z - m.z);
    m.pitch = 0;
    // a formiga termina olhando de volta pelo túnel, na direção da ameaça
    const a0 = this.curve.getPointAt(0), a1 = this.curve.getPointAt(Math.min(1, 2.5 / this.len));
    ant.yaw = yawTo(a1.x - a0.x, a1.z - a0.z);
    ant.pitch = 0;

    // ---- teto que quebra ----
    this.cy = Math.min(map.ceilAbove(m.x, m.y + 0.5, m.z, 14), m.y + 9);
    this.holeR = Math.max(0.9, (m.radius || 0.7) * 1.4 + 0.4);

    // ---- linha do tempo ----
    // ~4,5 s no total: caminho rápido, devagar só na hora do monstro
    const travel = clamp(this.len / 45, 1.1, 1.6);
    if (this.role === 'monster') {
      this.T = { hold: 0.45, travel, arrive: 0.45 + travel };
      this.T.look = this.T.arrive;            // inclina para o teto
      this.T.brk = this.T.arrive + 0.45;      // teto quebra
      this.T.roar = this.T.brk + 0.45;
      this.T.enter = this.T.roar + 0.95;      // entra no monstro
      this.T.end = this.T.enter + 0.45;
    } else {
      this.T = { brk: 0.8 };
      this.T.roar = this.T.brk + 0.45;
      this.T.retreat = this.T.roar + 0.9;
      this.T.travel = travel;
      this.T.enter = this.T.retreat + travel;
      this.T.end = this.T.enter + 0.4;
    }

    this.build();
    // estado da câmera suavizado
    this.yaw = null;
    this.pitch = 0;

    // pular: qualquer tecla/toque depois de meio segundo
    this.onSkip = (ev) => {
      if (this.t < 0.5 || this.done) return;
      if (ev.type === 'keydown' && (ev.repeat || ev.key === 'Escape')) return;
      this.finish(true);
    };
    addEventListener('keydown', this.onSkip);
    addEventListener('pointerdown', this.onSkip);

    const cine = document.getElementById('cine');
    if (cine) {
      cine.hidden = false;
      document.getElementById('cineT').textContent = g.theme?.name || '';
      document.getElementById('cineB').textContent = '';
    }
    document.body.classList.add('intro');
    g.sfx.rumble?.(0.15);
  }

  build() {
    const g = this.g, m = this.m, scene = g.scene;
    const th = g.theme || {};
    this.group = new THREE.Group();
    this.group.userData.looked = true;
    scene.add(this.group);

    // buraco recortado no teto (aparece na quebra)
    const shape = new THREE.Shape();
    const N = 14;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, r = this.holeR * (0.75 + Math.random() * 0.45);
      if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const holeGeo = new THREE.ShapeGeometry(shape);
    holeGeo.rotateX(Math.PI / 2);
    this.hole = new THREE.Mesh(holeGeo, new THREE.MeshBasicMaterial({ color: 0x050302, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6 }));
    this.hole.position.set(m.x, this.cy - 0.04, m.z);
    this.hole.scale.setScalar(0.01);
    this.hole.visible = false;
    this.hole.userData.looked = true;
    this.group.add(this.hole);

    // facho de luz/poeira saindo do buraco
    const H = Math.max(this.cy - m.y, 1);
    const shaftGeo = new THREE.CylinderGeometry(this.holeR * 0.8, this.holeR * 1.6, H, 16, 1, true);
    this.shaft = new THREE.Mesh(shaftGeo, new THREE.MeshBasicMaterial({ color: 0xffd8a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true }));
    this.shaft.position.set(m.x, m.y + H / 2, m.z);
    this.shaft.userData.looked = true;
    this.group.add(this.shaft);
    this.flash = new THREE.PointLight(0xffc890, 0, 12, 1.5);
    this.flash.position.set(m.x, this.cy - 0.6, m.z);
    this.group.add(this.flash);

    // pedras: algumas pingam antes, a maioria despenca na quebra
    const RN = 30;
    this.rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: th.rock ?? 0x5f4c38, flatShading: true }), RN);
    this.rocks.userData.looked = true;
    this.rocks.frustumCulled = false;
    this.rockS = [];
    for (let i = 0; i < RN; i++) {
      const pre = i < 6;
      const a = Math.random() * Math.PI * 2, r = Math.random() * this.holeR * (pre ? 1.2 : 0.95);
      this.rockS.push({
        x: m.x + Math.cos(a) * r, y: this.cy - 0.1, z: m.z + Math.sin(a) * r,
        vx: Math.cos(a) * (0.5 + Math.random() * 1.5), vy: 0, vz: Math.sin(a) * (0.5 + Math.random() * 1.5),
        s: pre ? 0.05 + Math.random() * 0.06 : 0.1 + Math.random() * 0.22,
        at: pre ? i * 0.07 : 0, rx: Math.random() * 6, ry: Math.random() * 6, rest: false, live: false, pre,
      });
    }
    this.mtx = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.v = new THREE.Vector3();
    this.sc = new THREE.Vector3();
    this.updateRocks(0);
    this.group.add(this.rocks);

    // poeira escorrendo do teto
    const DN = 160;
    this.dustPos = new Float32Array(DN * 3);
    this.dustV = new Float32Array(DN);
    for (let i = 0; i < DN; i++) this.dustPos[i * 3 + 1] = -999;
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(this.dustPos, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: th.particle?.color ?? 0xd8b888, size: 0.05, transparent: true, opacity: 0.85, depthWrite: false }));
    this.dust.frustumCulled = false;
    this.dust.userData.looked = true;
    this.group.add(this.dust);
    this.dustI = 0;
    this.dustAcc = 0;
  }

  spawnDust(n, spread) {
    const m = this.m;
    for (let k = 0; k < n; k++) {
      const i = this.dustI;
      this.dustI = (this.dustI + 1) % this.dustV.length;
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
      this.dustPos.set([m.x + Math.cos(a) * r, this.cy - 0.05, m.z + Math.sin(a) * r], i * 3);
      this.dustV[i] = 0.4 + Math.random() * 0.8;
    }
  }

  updateRocks(dt) {
    const floor = this.m.y;
    for (let i = 0; i < this.rockS.length; i++) {
      const r = this.rockS[i];
      if (r.live && !r.rest) {
        r.vy -= 18 * dt;
        r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt;
        r.rx += dt * 6; r.ry += dt * 4;
        if (r.y <= floor + r.s * 0.6) {
          r.y = floor + r.s * 0.6;
          if (Math.abs(r.vy) > 2.5) { r.vy = -r.vy * 0.3; r.vx *= 0.5; r.vz *= 0.5; }
          else { r.rest = true; }
        }
      }
      this.e.set(r.rx, r.ry, 0);
      this.q.setFromEuler(this.e);
      this.v.set(r.x, r.live ? r.y : -999, r.z);
      this.sc.setScalar(r.s);
      this.mtx.compose(this.v, this.q, this.sc);
      this.rocks.setMatrixAt(i, this.mtx);
    }
    this.rocks.instanceMatrix.needsUpdate = true;
  }

  // relógio "do monstro": quando o teto quebra (tempo da intro)
  get brkT() { return this.T.brk; }

  tick(dt) {
    if (this.done) return;
    const g = this.g, T = this.T;
    const prev = this.t;
    this.t += dt;
    const t = this.t;
    const crossed = (x) => prev < x && t >= x;

    // antes da quebra: tremor e poeira crescendo
    const preStart = this.role === 'monster' ? T.look : 0;
    const k = clamp((t - preStart) / (T.brk - preStart), 0, 1);
    if (t >= preStart && t < T.brk) {
      this.dustAcc += dt * (40 + k * 140);
      const n = Math.floor(this.dustAcc);
      this.dustAcc -= n;
      this.spawnDust(n, this.holeR * (0.6 + k));
      for (const r of this.rockS) if (r.pre && !r.live && t - preStart >= r.at) r.live = true;
      this.shake = 0.01 + k * k * 0.06;
      this.flash.intensity = k * k * 2.2 * (0.8 + Math.random() * 0.4); // racha brilhando
      if (crossed(preStart + 0.05)) g.sfx.rumble?.(0.4);
    }
    // a quebra
    if (crossed(T.brk)) {
      this.hole.visible = true;
      for (const r of this.rockS) if (!r.pre) { r.live = true; r.vy = -Math.random() * 2; }
      this.spawnDust(80, this.holeR * 1.3);
      g.sfx.rumble?.(0.8);
      g.sfx.clack?.();
      g.burst?.emit(this.m.x, this.cy - 0.3, this.m.z, this.g.theme?.particle?.color ?? 0xd8b888, 40, 3, -1);
      this.shake = 0.14;
      this.flash.intensity = 6;
      const cb = document.getElementById('cineB');
      if (cb) cb.textContent = `${this.m.def.name.toUpperCase()} INVADIU!`;
    }
    if (t >= T.brk) {
      this.hole.scale.setScalar(Math.min(1, 0.3 + (t - T.brk) * 4));
      this.shaft.material.opacity = 0.09 * Math.exp(-(t - T.brk) * 0.9) + 0.02;
      this.flash.intensity = Math.max(0.8, this.flash.intensity - dt * 10);
      this.shake = Math.max(0, (this.shake || 0) - dt * 0.25);
    }
    // monstro despencando
    this.drop = null;
    if (t >= T.brk) {
      const ft = t - T.brk;
      const y0 = this.cy + 0.6;
      const y = y0 - 0.5 * 26 * ft * ft;
      if (y > this.m.y) this.drop = y;
      else if (!this.landed) {
        this.landed = true;
        g.sfx.rumble?.(0.6);
        g.burst?.emit(this.m.x, this.m.y + 0.2, this.m.z, this.g.theme?.particle?.color ?? 0xd8b888, 50, 5, 1.5);
        this.shake = Math.max(this.shake, 0.12);
      }
    }
    if (crossed(T.roar)) {
      g.sfx.growl?.();
      this.shake = Math.max(this.shake, 0.05);
    }

    // poeira cai
    for (let i = 0; i < this.dustV.length; i++) {
      const o = i * 3;
      if (this.dustPos[o + 1] < -900) continue;
      this.dustPos[o + 1] -= this.dustV[i] * dt;
      this.dustV[i] += dt * 1.5;
      this.dustPos[o] += Math.sin(t * 3 + i) * dt * 0.08;
      if (this.dustPos[o + 1] < this.m.y) this.dustPos[o + 1] = -999;
    }
    this.dust.geometry.attributes.position.needsUpdate = true;
    this.updateRocks(dt);
    g.burst?.update(dt);
    g.ambience?.update(dt, g.map, this.camPos || g.viewer(), g.now);

    const tr0 = this.role === 'monster' ? T.hold : T.retreat;
    if (crossed(tr0)) g.sfx.swing?.();
    this.fovKick = t > tr0 && t < tr0 + T.travel ? Math.sin(((t - tr0) / T.travel) * Math.PI) * (this.reduce ? 6 : 22) : 0;
    if (t >= T.end) { this.finish(false); return; }
    g.render(dt);
  }

  // posição/rotação da câmera e poses — chamado por Game.render antes de desenhar
  frame(cam) {
    const t = this.t, T = this.T, m = this.m, ant = this.ant, c = this.curve;
    const mdl = m.model;
    let pos, look, targetFov = null;
    const mEye = new THREE.Vector3(m.x, m.y + m.eye, m.z);
    const ceil = new THREE.Vector3(m.x, this.cy - 0.2, m.z);
    const watch = c.getPointAt(this.uWatch);
    const mHead = new THREE.Vector3(m.x, (this.drop ?? m.y) + m.eye * 0.8, m.z);

    if (this.role === 'monster') {
      const d0 = 1.2, d1 = this.uWatch * this.len;
      if (t < T.arrive) {
        const k = t < T.hold ? 0 : ease((t - T.hold) / T.travel);
        const d = lerp(d0, d1, k);
        const u = clamp(d / this.len, 0, 1);
        pos = c.getPointAt(u);
        const back = c.getPointAt(clamp((d - 2.5) / this.len, 0, 1));
        const antHead = new THREE.Vector3(ant.x, ant.y + 0.35, ant.z);
        look = antHead.lerp(back, ease((t - T.hold * 0.5) / 0.6));
      } else if (t < T.enter) {
        pos = watch.clone();
        const up = ease((t - T.look) / 0.3);
        const back = c.getPointAt(clamp((d1 - 2.5) / this.len, 0, 1));
        look = back.clone().lerp(ceil, up);
        if (t >= T.brk) look = ceil.clone().lerp(mHead, ease((t - T.brk - 0.1) / 0.35));
      } else {
        const k = ease((t - T.enter) / (T.end - T.enter));
        pos = watch.clone().lerp(mEye, k);
        const f = new THREE.Vector3(m.x - Math.sin(m.yaw) * 4, m.y + m.eye, m.z - Math.cos(m.yaw) * 4);
        look = mHead.clone().lerp(f, k);
      }
    } else {
      const dW = this.uWatch * this.len;
      if (t < T.retreat) {
        pos = watch.clone();
        look = ceil.clone();
        if (t >= T.brk) look = ceil.clone().lerp(mHead, ease((t - T.brk - 0.15) / 0.5));
      } else if (t < T.enter) {
        const k = ease((t - T.retreat) / T.travel);
        const d = lerp(dW, 0, k);
        pos = c.getPointAt(clamp(d / this.len, 0, 1));
        const ahead = c.getPointAt(clamp((d + 2.5) / this.len, 0, 1));
        // no começo ainda encara o monstro, depois olha pelo túnel
        look = mHead.clone().lerp(ahead, ease((t - T.retreat) / 0.45));
      } else {
        const k = ease((t - T.enter) / (T.end - T.enter));
        const eye = new THREE.Vector3(ant.x, ant.y + ant.eye, ant.z);
        pos = c.getPointAt(0).lerp(eye, k);
        const f = new THREE.Vector3(ant.x - Math.sin(ant.yaw) * 4, ant.y + ant.eye, ant.z - Math.cos(ant.yaw) * 4);
        look = c.getPointAt(Math.min(1, 2.5 / this.len)).lerp(f, k);
      }
    }

    // poses dos modelos
    if (mdl) {
      const fallen = t >= T.brk;
      const insideCam = this.role === 'monster' && t >= T.enter + 0.25;
      mdl.root.visible = fallen && !insideCam;
      mdl.root.position.y = this.drop ?? m.y;
      mdl.root.rotation.y = m.yaw;
      const r = t - T.roar;
      mdl.root.rotation.x = r > 0 && r < 1 ? -Math.sin((r / 1) * Math.PI) * 0.28 : 0;
      if (this.role === 'ant') setAlpha(mdl, 1);
      if (mdl.eyeSprites) for (const sp of mdl.eyeSprites) sp.material.opacity = 1;
    }
    if (ant.model && this.role === 'ant') ant.model.root.visible = t < T.enter + 0.2;

    // câmera
    const dx = look.x - pos.x, dy = look.y - pos.y, dz = look.z - pos.z;
    const yaw = yawTo(dx, dz), pitch = Math.atan2(dy, Math.hypot(dx, dz));
    if (this.yaw === null) { this.yaw = yaw; this.pitch = pitch; }
    this.yaw += angDiff(this.yaw, yaw) * 0.4;
    this.pitch += (pitch - this.pitch) * 0.4;
    cam.position.copy(pos);
    if (this.baseFov === undefined) this.baseFov = cam.fov;
    const fov = this.baseFov + (this.fovKick || 0);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
    const s = this.reduce ? 0 : this.shake || 0;
    if (s > 0) { cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s; cam.position.z += (Math.random() - 0.5) * s; }
    cam.rotation.set(this.pitch, this.yaw, s > 0 ? (Math.random() - 0.5) * s * 0.4 : 0, 'YXZ');
    this.camPos = { x: pos.x, y: pos.y - 0.5, z: pos.z };
    // nome da região por onde a câmera passa
    const th = this.g.map.themeAt?.(pos.x, pos.y, pos.z);
    if (th && th !== this.lastTh) {
      this.lastTh = th;
      const el = document.getElementById('cineT');
      if (el) el.textContent = th.name;
    }
    this.g.viewmodel.visible = false;
    if (this.g.vmEgg) this.g.vmEgg.visible = false;
    void targetFov;
  }

  finish(skipped) {
    if (this.done) return;
    this.done = true;
    removeEventListener('keydown', this.onSkip);
    removeEventListener('pointerdown', this.onSkip);
    const m = this.m;
    if (m.model) { m.model.root.rotation.x = 0; m.model.root.position.y = m.y; }
    // fica o buraco no teto e as pedras no chão
    this.hole.visible = true;
    this.hole.scale.setScalar(1);
    for (const r of this.rockS) {
      if (!r.live || !r.rest) { r.live = !r.pre || r.live; r.y = m.y + r.s * 0.6; r.rest = true; }
    }
    this.updateRocks(0);
    this.group.remove(this.shaft, this.flash, this.dust);
    this.shaft.geometry.dispose(); this.shaft.material.dispose();
    this.dust.geometry.dispose(); this.dust.material.dispose();
    const cine = document.getElementById('cine');
    if (cine) cine.hidden = true;
    document.body.classList.remove('intro');
    this.g.introDone?.(skipped);
  }

  dispose() {
    if (!this.done) {
      this.done = true;
      removeEventListener('keydown', this.onSkip);
      removeEventListener('pointerdown', this.onSkip);
      const cine = document.getElementById('cine');
      if (cine) cine.hidden = true;
      document.body.classList.remove('intro');
    }
  }
}
