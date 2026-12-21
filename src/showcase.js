// Vitrine dos estilos: todos os bonecos na mesma pose, no salão da rainha.
// O padrão do jogo é o "terror limpo"; o PS1 aqui é a prévia da qualidade retro.
import * as THREE from 'three';
import { AntMap, glowTexture } from './map.js';
import { makeAnt, builders } from './models.js';
import { ANT_COLORS } from './config.js';
import { STYLES, convert, outlineMaterial, makeEyes } from './styles.js';
import { Post } from './post.js';
import { MERGE } from './batch.js';
import { indexChar, restoreChar, shapeChar, adornChar, seedOf } from './anatomy.js';

const ICO = [new THREE.IcosahedronGeometry(1, 0), new THREE.IcosahedronGeometry(1, 1)];

export class Showcase {
  constructor(canvas, w, h, seed = 11) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true }));
    r.setPixelRatio(1);
    r.setSize(w, h, false);
    r.toneMapping = THREE.NoToneMapping;
    this.post = new Post(r, w, h);
    this.glow = glowTexture();

    const scene = (this.scene = new THREE.Scene());
    scene.fog = new THREE.FogExp2(0x000000, 0.03);
    const map = (this.map = new AntMap(seed));
    // sem os pilares do salão, para a cena ficar limpa
    map.solids = map.solids.filter((o) => Math.hypot(o.ax - map.hall.x, o.az - map.hall.z) > map.hall.r + 1);
    map.finalize();
    this.mapMesh = map.buildMesh();
    this.mapBase = this.mapMesh.material;
    scene.add(this.mapMesh);
    const before = new Set(scene.children);
    map.decorate(scene);
    this.props = [];
    this.sprites = [];
    this.mapLights = [];
    for (const o of scene.children) {
      if (before.has(o)) continue;
      o.traverse((m) => {
        if (m.isMesh) { m.userData.orig = m.material; this.props.push(m); }
        if (m.isSprite) this.sprites.push(m);
        if (m.isLight) { m.userData.orig = m.intensity; this.mapLights.push(m); }
      });
    }

    // luzes do estilo
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
    this.key = new THREE.SpotLight(0xffffff, 0, 0, 0.8, 0.6, 1.6);
    this.back = new THREE.DirectionalLight(0xffffff, 0);
    scene.add(this.hemi, this.key, this.key.target, this.back, this.back.target);

    // câmera na borda do salão: testa várias direções e fica com a que mostra todos os bonecos
    const hall = map.hall;
    const SPOTS = [[2.6, -1.05], [2.75, -0.35], [2.6, 0.35], [2.75, 1.05], [5.2, -2.3], [5, 0.15], [5, 2.4], [8.2, -3.3], [8.4, -1], [8.4, 1.15], [8, 3.6]];
    let bestA = 0, bestS = -1;
    for (let a = 0; a < Math.PI * 2; a += 0.12) {
      const ux = Math.cos(a), uz = Math.sin(a), vx = -uz, vz = ux;
      const ox = hall.x - ux * (hall.r - 1.0), oz = hall.z - uz * (hall.r - 1.0);
      const oy = map.floorNear(ox, oz, hall.f + 0.8, 1.5, 2);
      if (oy === null) continue;
      let sc = 0;
      for (const [d, l] of SPOTS) {
        const x = ox + ux * d + vx * l, z = oz + uz * d + vz * l;
        const y = map.floorNear(x, z, hall.f + 1, 2, 3);
        if (y === null || Math.abs(y - hall.f) > 0.9) continue;
        if (map.los(ox, oy + 1.15, oz, x, y + 0.5, z, 0.15) && map.field(x, y + 1.2, z) > 0.8) sc += d > 7 ? 1.2 : 1;
      }
      if (sc > bestS) { bestS = sc; bestA = a; }
    }
    let fx = Math.cos(bestA), fz = Math.sin(bestA);
    const rx = -fz, rz = fx;
    const cam = (this.camera = new THREE.PerspectiveCamera(52, w / h, 0.05, 90));
    const cx = hall.x - fx * (hall.r - 1.0), cz = hall.z - fz * (hall.r - 1.0);
    const cy = map.floorNear(cx, cz, hall.f + 0.8, 1.5, 2) ?? hall.f;
    cam.position.set(cx, cy + 1.4, cz);
    scene.add(cam);
    this.lamp = new THREE.PointLight(0xffffff, 0, 26, 1);
    cam.add(this.lamp);
    const at = (d, l) => {
      const x = cx + fx * d + rx * l, z = cz + fz * d + rz * l;
      return new THREE.Vector3(x, map.floorNear(x, z, hall.f + 0.9, 0.9, 1.5) ?? hall.f, z);
    };
    this.center = at(5, 0);
    cam.lookAt(this.center.x, this.center.y + 0.9, this.center.z);
    this.fwd = new THREE.Vector3(fx, 0, fz);
    this.right = new THREE.Vector3(rx, 0, rz);

    // tira raízes grossas que ficariam na frente dos bonecos
    const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3();
    for (const m of this.props) {
      if (!m.isInstancedMesh) continue;
      for (let i = 0; i < m.count; i++) {
        m.getMatrixAt(i, M);
        M.decompose(P, Q, S);
        const dx = P.x - cx, dz = P.z - cz, d = dx * fx + dz * fz, l = dx * rx + dz * rz;
        if (d > -0.5 && d < 10 && Math.abs(l) < 6 && P.y > hall.f - 1 && P.y < hall.f + 3.5) {
          M.compose(P, Q, S.set(0, 0, 0));
          m.setMatrixAt(i, M);
        }
      }
      m.instanceMatrix.needsUpdate = true;
    }
    if (map.queenModel) map.queenModel.root.visible = false;
    const W = new THREE.Vector3();
    for (const m of this.props) {
      if (m.isInstancedMesh) continue;
      m.getWorldPosition(W);
      const dx = W.x - cx, dz = W.z - cz, d = dx * fx + dz * fz, l = dx * rx + dz * rz;
      if (d > -0.5 && d < 10 && Math.abs(l) < 6 && W.y < hall.f + 3.5) m.visible = false;
    }

    // bonecos (montados sem mescla: as identidades trocam a forma de cada peça)
    MERGE.on = false;
    const camYaw = (p) => Math.atan2(-(cx - p.x), -(cz - p.z));
    const R = (k) => Math.sin(k * 12.9898) * 0.5;
    this.chars = [];
    const add = (model, kind, p, turn = 0) => {
      model.root.position.copy(p);
      model.root.rotation.y = camYaw(p) + turn;
      model.animate(0.22, 2, 7, 0.45);
      scene.add(model.root);
      model.root.traverse((m) => {
        if (m.isMesh) m.userData.origGeo = m.geometry;
      });
      this.chars.push({ model, kind, role: kind === 'ant' ? 'ant' : 'mon' });
    };
    [-1.05, -0.35, 0.35, 1.05].forEach((l, i) => add(makeAnt(ANT_COLORS[i]), 'ant', at(2.6 + (i % 2) * 0.15, l), R(i + 1) * 0.6));
    const pose = (type) => {
      const m = builders[type]();
      if (m.arms && type === 'louva') m.arms.forEach((a) => (a.rotation.x = 0.9));
      if (m.arms && type === 'escorpiao') m.arms.forEach((a, i) => (a.rotation.y = (i ? -1 : 1) * 0.25));
      if (m.tail) m.tail.rotation.x = -0.15;
      if (m.wings) m.wings.forEach((w, i) => (w.rotation.z = (i ? -1 : 1) * 0.35));
      if (m.hind) m.hind.forEach((h) => (h.rotation.x = -0.25));
      return m;
    };
    add(pose('lacraia'), 'lacraia', at(5.2, -2.3), 1.0);
    add(pose('escorpiao'), 'escorpiao', at(5.0, 0.15), 0);
    add(pose('vespa'), 'vespa', at(5.0, 2.4), -0.5);
    add(pose('aranha'), 'aranha', at(8.2, -3.3), 0.35);
    add(pose('louva'), 'louva', at(8.4, -1.0), 0.15);
    add(pose('sapo'), 'sapo', at(8.4, 1.15), -0.15);
    add(pose('grilo'), 'grilo', at(8.0, 3.6), -0.7);
    add(pose('leao'), 'leao', at(6.6, 1.3), -0.3);
    MERGE.on = true;
    for (const c of this.chars) c.baseScale = c.model.body.scale.clone();
    for (const c of this.chars) indexChar(c);
    this.extras = [];
  }

  apply(st) {
    const scene = this.scene;
    scene.fog.color.set(st.fog[0]);
    scene.fog.density = st.fog[1];
    scene.background = new THREE.Color(st.fog[0]);
    this.hemi.color.set(st.hemi[0]);
    this.hemi.groundColor.set(st.hemi[1]);
    this.hemi.intensity = st.hemi[2];
    const lamp = st.lamp || [0xffffff, 0, 1];
    this.lamp.color.set(lamp[0]);
    this.lamp.intensity = lamp[1];
    this.lamp.distance = lamp[2];
    for (const l of this.mapLights) l.intensity = l.userData.orig * (st.lampScale ?? 1);
    for (const s of this.sprites) s.visible = !st.noSprites;

    const c = this.center, cam = this.camera.position;
    if (st.key) {
      const k = st.key;
      this.key.color.set(k.color);
      this.key.intensity = k.intensity;
      this.key.angle = k.angle || 0.8;
      const up = new THREE.Vector3(0, 1, 0);
      const p = k.pos === 'side' ? c.clone().addScaledVector(this.right, 5).addScaledVector(up, 3.2).addScaledVector(this.fwd, -1.5)
        : k.pos === 'top' ? c.clone().addScaledVector(up, 6).addScaledVector(this.fwd, -1.5)
        : cam.clone().addScaledVector(up, 1.8).addScaledVector(this.right, 1.2);
      this.key.position.copy(p);
      this.key.target.position.copy(c).add(new THREE.Vector3(0, 0.6, 0));
    } else this.key.intensity = 0;
    if (st.back) {
      this.back.color.set(st.back.color);
      this.back.intensity = st.back.intensity;
      this.back.position.copy(c).addScaledVector(this.fwd, 8).add(new THREE.Vector3(0, 4, 0));
      this.back.target.position.copy(c);
    } else this.back.intensity = 0;

    // cenário
    const mp = st.map || { type: 'standard', tex: true };
    const mo = { vertexColors: true, color: new THREE.Color(mp.tint ?? 0xffffff), map: mp.tex ? this.mapBase.map : null };
    if (mp.type !== 'toon') mo.flatShading = !!mp.flat;
    let mm;
    if (mp.type === 'toon') mm = new THREE.MeshToonMaterial({ ...mo, gradientMap: convert(new THREE.MeshStandardMaterial(), 'toon', { steps: mp.steps || 3 }).gradientMap });
    else if (mp.type === 'lambert') mm = new THREE.MeshLambertMaterial(mo);
    else if (mp.type === 'clay') mm = new THREE.MeshStandardMaterial({ ...mo, roughness: 1, bumpMap: this.mapBase.map, bumpScale: 6 });
    else mm = new THREE.MeshStandardMaterial({ ...mo, roughness: mp.rough ?? 0.95, metalness: 0, bumpMap: mp.tex ? this.mapBase.map : null, bumpScale: mp.bump ?? 2.5 });
    this.mapMesh.material = mm;
    for (const m of this.props) m.material = convert(m.userData.orig, st.props || 'standard', st, 'prop');

    // bonecos
    for (const e of this.extras) e.parent && e.parent.remove(e);
    this.extras = [];
    this.chars.forEach((ch, ci) => {
      const { model } = ch;
      restoreChar(ch);
      model.body.scale.copy(ch.baseScale);
      if (st.chunky) model.body.scale.set(st.chunky[0], st.chunky[1], st.chunky[2]);
      if (model.head) model.head.scale.setScalar(ch.kind === 'ant' ? st.antHead || 1 : 1);
      if (st.anat) shapeChar(ch, st.anat, seedOf(st, ci));
      const meshes = [];
      model.root.traverse((m) => m.isMesh && meshes.push(m));
      for (const m of meshes) {
        if (m.userData.isBlobShadow) continue;
        if (!st.anat) m.geometry = st.lowPoly !== undefined && m.userData.origGeo.type === 'SphereGeometry' ? ICO[st.lowPoly] : m.userData.origGeo;
        m.material = convert(m.userData.baseMat, st.chars || 'standard', st, ch.role);
        if (st.outline && !m.userData.baseMat.transparent) {
          const o = new THREE.Mesh(m.geometry, outlineMaterial(st.outline.color, ch.kind === 'ant' ? st.outline.ant : st.outline.mon));
          m.add(o);
          this.extras.push(o);
        }
      }
      if (st.anat) this.extras.push(...adornChar(ch, st, this.glow, seedOf(st, ci)));
      if (st.eyes && !(ch.kind === 'ant' && st.antEyes === false)) {
        const eyes = makeEyes(ch.kind, st, this.glow);
        if (ch.kind === 'ant' && st.antHead) {
          // olhos acompanham a cabeça maior
          const hp = model.head.position;
          eyes.children.forEach((e) => e.position.sub(hp).multiplyScalar(st.antHead).add(hp));
        }
        model.body.add(eyes);
        this.extras.push(eyes);
        if (st.outline) {
          const em = [];
          eyes.traverse((m) => m.isMesh && em.push(m));
          for (const m of em) m.add(new THREE.Mesh(m.geometry, outlineMaterial(st.outline.color, ch.kind === 'ant' ? st.outline.ant * 0.7 : st.outline.mon * 0.7)));
        }
      }
    });
    // retro na vitrine também desenha em 300 linhas sem suavizar
    const retro = st.id === 'ps1';
    this.post.setResolution(retro ? 300 : 0, retro, retro ? 0 : 4);
    this.post.set({ exposure: st.exposure ?? 1.15, ...(st.post || {}) });
  }

  render(time = 0.37) {
    this.post.render(this.scene, this.camera, time);
  }

  shot(i) {
    this.apply(STYLES[i]);
    this.render();
    this.render();
    return this.renderer.domElement;
  }
}
