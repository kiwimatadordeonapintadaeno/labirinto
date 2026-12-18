// Modelos 3D feitos de primitivas: formiga, aranha, louva-a-deus, sapo, grilo, lacraia, vespa, escorpião,
// e as "mãos" de primeira pessoa (antenas, presas, garras...). Todos olham para -Z.
import * as THREE from 'three';

const Y = new THREE.Vector3(0, 1, 0);
const SPH = new THREE.SphereGeometry(1, 14, 10); // compartilhada por todos os corpos
const CYL = new THREE.CylinderGeometry(1, 1, 1, 7);
const CONE = new THREE.ConeGeometry(1, 1, 7);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, ...o });

function blob(m, p, s, parent) {
  const o = new THREE.Mesh(SPH, m);
  o.position.copy(p);
  o.scale.set(s[0], s[1], s[2]);
  parent && parent.add(o);
  return o;
}
function seg(m, a, b, r, parent, cone = false) {
  const o = new THREE.Mesh(cone ? CONE : CYL, m);
  const d = b.clone().sub(a);
  o.scale.set(r, d.length(), r);
  o.position.copy(a).add(b).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(Y, d.normalize());
  parent && parent.add(o);
  return o;
}
function chain(m, pts, r, parent, tipCone = false) {
  r *= 1.3; // antena/perna fina some no breu: engrossa tudo um pouco
  for (let i = 0; i < pts.length - 1; i++) {
    const rr = r * (1 - i * 0.22);
    const last = i === pts.length - 2;
    seg(m, pts[i], pts[i + 1], rr, parent, tipCone && last);
    if (!last) blob(m, pts[i + 1], [rr * 1.2, rr * 1.2, rr * 1.2], parent);
  }
}
// antena com grupo próprio na base, para o idle balançar
function antenna(m, pts, r, parent, list, side) {
  const g = new THREE.Group();
  g.position.copy(pts[0]);
  chain(m, pts.map((q) => q.clone().sub(pts[0])), r, g);
  parent.add(g);
  list && list.push({ g, side: side ?? (Math.sign(pts[0].x) || 1), phase: list.length * 1.7 });
  return g;
}
// perna: grupo preso no quadril, pontos relativos ao quadril
function leg(m, hip, pts, r, parent, list, phase) {
  const g = new THREE.Group();
  g.position.copy(hip);
  chain(m, [V(0, 0, 0), ...pts], r, g, true);
  parent.add(g);
  list && list.push({ g, phase, side: Math.sign(pts[0].x) || 1 });
  return g;
}

// sombra de contato barata: disco translúcido compartilhado sob o personagem
const SHADOW_GEO = new THREE.CircleGeometry(1, 20);
SHADOW_GEO.rotateX(-Math.PI / 2);
const SHADOW_MAT = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });

function finish(root, body, legs, extra = {}) {
  const shadow = new THREE.Mesh(SHADOW_GEO, SHADOW_MAT);
  const sr = extra.shadow ?? 0.5;
  shadow.scale.set(sr, 1, sr * (extra.shadowZ ?? 1.25));
  shadow.position.y = 0.02;
  shadow.renderOrder = 1;
  shadow.userData.isBlobShadow = true;
  shadow.userData.noLook = true;
  root.add(shadow);
  root.traverse((o) => {
    if (o.isMesh && !o.userData.isBlobShadow) o.userData.baseMat = o.material;
  });
  const antennae = extra.antennae || [];
  return {
    root, body, legs, antennae, shadow, walk: 0, time: 0, attackT: -1, ...extra,
    // pose de ataque legível: t 0..1 (prepara puxando p/ trás, golpeia, volta)
    setAttack(t) { this.attackT = t; },
    animate(dt, speed, stride = 7, amp = 0.4, attackT) {
      if (attackT !== undefined) this.attackT = attackT;
      this.time += dt;
      this.walk += dt * speed * stride;
      const moving = Math.min(speed / 2, 1);
      const idle = 1 - moving;
      for (const l of this.legs) {
        const sn = Math.sin(this.walk + l.phase);
        l.g.rotation.y = sn * amp * moving;
        l.g.rotation.z = Math.max(0, Math.cos(this.walk + l.phase)) * 0.25 * moving * l.side;
      }
      // respiração + balanço: parado não é estátua
      const br = Math.sin(this.time * 2.1 + (extra.phase || 0));
      body.position.y = Math.abs(Math.sin(this.walk)) * 0.02 * moving + br * 0.008 * idle + (extra.hover ? Math.sin(this.time * 3.2) * 0.05 : 0);
      body.scale.set(1 + br * 0.012 * idle, 1 - br * 0.01 * idle, 1);
      for (const a of antennae) {
        a.g.rotation.z = a.side * (Math.sin(this.time * 2.6 + a.phase) * 0.09 * (0.4 + idle) - moving * 0.12);
        a.g.rotation.x = Math.cos(this.time * 2.2 + a.phase) * 0.07 * (0.4 + idle) + moving * 0.18;
      }
      if (extra.head) {
        extra.head.rotation.y = Math.sin(this.time * 0.9 + (extra.phase || 0)) * 0.14 * idle;
        extra.head.rotation.x = Math.sin(this.time * 1.7) * 0.05 * idle - moving * 0.06;
      }
      // ataque: windup (0..0.35 puxa p/ trás/cima), golpe (0.35..0.6), volta
      const t = this.attackT;
      let wind = 0, strike = 0;
      if (t >= 0 && t <= 1) {
        if (t < 0.35) wind = Math.sin((t / 0.35) * Math.PI * 0.5);
        else strike = Math.sin(((t - 0.35) / 0.65) * Math.PI);
      }
      const pose = strike - wind * 0.55; // negativo = preparando
      body.rotation.x = -pose * 0.16;
      body.position.z = -pose * 0.09;
      if (extra.arms) extra.arms.forEach((a, i) => { a.rotation.x = -wind * 0.75 + strike * 1.15; a.rotation.y = (i ? -1 : 1) * wind * 0.18; });
      if (extra.tail) extra.tail.rotation.x = wind * 0.4 - strike * 0.55;
      if (extra.hind) extra.hind.forEach((h) => { h.rotation.x = wind * 0.35 - strike * 0.7; });
      if (extra.head) extra.head.rotation.x += wind * 0.22 - strike * 0.3;
    },
  };
}

// ---------- FORMIGA ----------
export function makeAnt(band) {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const shell = mat(0x4a2216, { roughness: 0.32, metalness: 0.2 });
  const dark = mat(0x2a120a, { roughness: 0.5 });
  blob(shell, V(0, 0.27, 0.35), [0.2, 0.17, 0.27], body);
  blob(mat(band, { emissive: band, emissiveIntensity: 0.55 }), V(0, 0.29, 0.3), [0.21, 0.17, 0.07], body);
  blob(dark, V(0, 0.24, 0.1), [0.05, 0.05, 0.07], body);
  blob(shell, V(0, 0.25, -0.04), [0.1, 0.09, 0.17], body);
  const head = new THREE.Group();
  head.position.set(0, 0.29, -0.27);
  body.add(head);
  blob(shell, V(0, 0, 0), [0.13, 0.115, 0.13], head);
  const legs = [], antennae = [];
  for (const s of [-1, 1]) {
    blob(mat(0x080404, { roughness: 0.1 }), V(s * 0.1, 0.03, -0.05), [0.04, 0.05, 0.05], head);
    seg(dark, V(s * 0.06, -0.05, -0.1), V(-s * 0.01, -0.06, -0.22), 0.022, head, true);
    antenna(dark, [V(s * 0.05, 0.08, -0.06), V(s * 0.13, 0.26, -0.05), V(s * 0.22, 0.3, -0.28)], 0.014, head, antennae, s);
    [-0.1, 0, 0.1].forEach((k, i) => {
      leg(dark, V(s * 0.07, 0.22, -0.04 + k), [V(s * 0.2, 0.12, k * 1.2), V(s * 0.36, -0.22, k * 2)], 0.023, body, legs, ((i + (s > 0 ? 1 : 0)) % 2) * Math.PI);
    });
  }
  return finish(root, body, legs, { head, antennae, shadow: 0.34, shadowZ: 1.4 });
}

export function makeCocoon() {
  const g = new THREE.Group();
  const silk = mat(0xe6dfd0, { roughness: 0.9 });
  blob(silk, V(0, 0.22, 0), [0.24, 0.22, 0.42], g);
  for (let i = -2; i <= 2; i++) blob(mat(0xcfc6b2, { roughness: 1 }), V(0, 0.22, i * 0.14), [0.25, 0.23, 0.03], g);
  return g;
}

// lugar de enterro na parede (a frente do modelo é +Z, saindo da parede):
// vazio = buraco escuro com borda de terra; cheio = terra remexida com a formiga presa dentro
export function makeWallMound(filled) {
  const g = new THREE.Group();
  const dirt = mat(0x4a2e1a, { roughness: 1 });
  const dark = mat(0x0a0503, { roughness: 1 });
  if (!filled) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.13, 8, 18), dirt);
    ring.scale.y = 1.25;
    ring.position.set(0, 0.62, 0.05);
    g.add(ring);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.4, 18), dark);
    hole.scale.y = 1.25;
    hole.position.set(0, 0.62, 0.03);
    g.add(hole);
    for (let i = 0; i < 5; i++) blob(dirt, V((i - 2) * 0.22, 0.06, 0.25 + (i % 2) * 0.1), [0.12, 0.07, 0.1], g);
  } else {
    blob(dirt, V(0, 0.62, 0), [0.55, 0.62, 0.35], g);
    blob(mat(0x5a3a22, { roughness: 1 }), V(0.12, 0.8, 0.18), [0.3, 0.3, 0.2], g);
    blob(dirt, V(0, 0.1, 0.3), [0.5, 0.14, 0.3], g);
    const ant = mat(0x2a120a, { roughness: 0.5 });
    // antenas e uma perninha para fora da terra
    chain(ant, [V(-0.06, 0.95, 0.25), V(-0.14, 1.12, 0.42), V(-0.28, 1.15, 0.5)], 0.015, g);
    chain(ant, [V(0.06, 0.95, 0.25), V(0.16, 1.14, 0.4), V(0.3, 1.2, 0.46)], 0.015, g);
    chain(ant, [V(0.25, 0.45, 0.28), V(0.42, 0.38, 0.45), V(0.5, 0.2, 0.55)], 0.018, g);
  }
  return g;
}

// ---------- ARANHA ----------
function makeSpider() {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const black = mat(0x1a1310, { roughness: 0.65 });
  const hair = mat(0x2e221a, { roughness: 1 });
  blob(black, V(0, 0.85, 0.75), [0.62, 0.52, 0.72], body);
  blob(mat(0xc22418, { emissive: 0x6a0a06, emissiveIntensity: 0.8 }), V(0, 1.3, 0.72), [0.24, 0.11, 0.4], body);
  blob(hair, V(0, 0.7, -0.05), [0.42, 0.3, 0.48], body);
  const eye = mat(0xff3020, { emissive: 0xff2010, emissiveIntensity: 2.2, roughness: 0.1 });
  [[0.07, 0.92, 0.05], [0.18, 0.88, 0.04], [0.1, 0.8, 0.035], [0.22, 0.78, 0.03]].forEach(([x, y, r]) => {
    for (const s of [-1, 1]) blob(eye, V(s * x, y, -0.47), [r, r, r], body);
  });
  const legs = [];
  for (const s of [-1, 1]) {
    seg(black, V(s * 0.1, 0.62, -0.42), V(s * 0.08, 0.35, -0.6), 0.07, body);
    seg(mat(0x0a0806), V(s * 0.08, 0.36, -0.6), V(s * 0.04, 0.2, -0.62), 0.04, body, true);
    for (let i = 0; i < 4; i++) {
      const dz = -0.95 + i * 0.62;
      leg(hair, V(s * 0.3, 0.7, -0.25 + i * 0.16), [V(s * 0.75, 0.75, dz * 0.6), V(s * 1.4, -0.7, dz * 1.3)], 0.072, body, legs, ((i + (s > 0 ? 1 : 0)) % 2) * Math.PI);
    }
  }
  return finish(root, body, legs, { shadow: 0.95, shadowZ: 1.15 });
}

// ---------- LOUVA-A-DEUS ----------
function makeMantis() {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const green = mat(0x4f7d2a, { roughness: 0.45 });
  const dark = mat(0x45722a, { roughness: 0.5 });
  const abd = blob(green, V(0, 0.78, 0.55), [0.2, 0.18, 0.68], body);
  abd.rotation.x = -0.15;
  const wing = blob(mat(0xa8d878, { transparent: true, opacity: 0.55 }), V(0, 0.95, 0.45), [0.23, 0.04, 0.62], body);
  wing.rotation.x = -0.12;
  seg(green, V(0, 0.75, 0.02), V(0, 1.45, -0.42), 0.085, body);
  const head = new THREE.Group();
  head.position.set(0, 1.58, -0.5);
  body.add(head);
  blob(green, V(0, 0, 0), [0.2, 0.12, 0.1], head);
  seg(green, V(0, -0.02, -0.02), V(0, -0.2, -0.06), 0.07, head, true);
  const eye = mat(0xd8f080, { emissive: 0x88a020, emissiveIntensity: 1.2, roughness: 0.15 });
  const legs = [], arms = [], antennae = [];
  for (const s of [-1, 1]) {
    blob(eye, V(s * 0.17, 0.04, 0), [0.09, 0.1, 0.09], head);
    antenna(dark, [V(s * 0.05, 0.08, -0.05), V(s * 0.2, 0.42, -0.3), V(s * 0.36, 0.58, -0.82)], 0.013, head, antennae, s);
    const arm = new THREE.Group();
    arm.position.set(s * 0.08, 1.3, -0.35);
    chain(dark, [V(0, 0, 0), V(s * 0.06, -0.12, -0.42), V(s * 0.05, 0.22, -0.5)], 0.058, arm, true);
    for (let k = 0; k < 4; k++) seg(dark, V(s * 0.06, -0.12 + k * 0.08, -0.42 - k * 0.02), V(s * 0.06, -0.08 + k * 0.08, -0.33 - k * 0.02), 0.012, arm, true);
    body.add(arm);
    arms.push(arm);
    [-0.05, 0.18].forEach((k, i) => {
      const dz = i ? 0.5 : -0.35;
      leg(dark, V(s * 0.07, 0.78, k), [V(s * 0.45, 0.25, dz * 0.6), V(s * 0.78, -0.78, dz)], 0.04, body, legs, ((i + (s > 0 ? 1 : 0)) % 2) * Math.PI);
    });
  }
  return finish(root, body, legs, { arms, head, antennae, shadow: 0.55, shadowZ: 1.3 });
}

// ---------- SAPO ----------
function tongueMesh() {
  const g = new THREE.Group();
  const geo = new THREE.CylinderGeometry(0.05, 0.07, 1, 8);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, -0.5);
  const pink = mat(0xe06a7a, { roughness: 0.25, emissive: 0x401018 });
  const t = new THREE.Mesh(geo, pink);
  const tip = blob(pink, V(0, 0, -1), [0.13, 0.1, 0.13]);
  g.add(t);
  g.userData.set = (len) => {
    t.scale.z = Math.max(len, 0.01);
    tip.position.z = -Math.max(len, 0.01);
    g.visible = len > 0.02;
  };
  g.add(tip);
  g.visible = false;
  return g;
}
function makeFrog() {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const skin = mat(0x587d2c, { roughness: 0.3, metalness: 0.1 });
  const belly = mat(0xc4bb86, { roughness: 0.6 });
  const dark = mat(0x2c4314, { roughness: 0.4 });
  const b = blob(skin, V(0, 0.65, 0.15), [0.75, 0.55, 0.9], body);
  b.rotation.x = -0.25;
  blob(skin, V(0, 0.85, -0.55), [0.66, 0.38, 0.52], body);
  blob(belly, V(0, 0.48, -0.15), [0.6, 0.38, 0.78], body);
  blob(dark, V(0, 0.76, -1.0), [0.5, 0.025, 0.07], body);
  [[0.2, 1.05, 0.3, 0.15], [-0.3, 1.0, 0.55, 0.12], [0.35, 0.95, 0.75, 0.1], [-0.1, 1.15, -0.05, 0.11]].forEach(([x, y, z, r]) => blob(dark, V(x, y, z), [r, r * 0.4, r], body));
  const iris = mat(0xe8b030, { emissive: 0x8a5a00, emissiveIntensity: 1.3, roughness: 0.1 });
  const legs = [];
  for (const s of [-1, 1]) {
    blob(skin, V(s * 0.36, 1.12, -0.62), [0.2, 0.2, 0.2], body);
    blob(iris, V(s * 0.42, 1.17, -0.74), [0.13, 0.13, 0.1], body);
    blob(mat(0x050505, { roughness: 0.05 }), V(s * 0.44, 1.17, -0.83), [0.09, 0.035, 0.03], body);
    blob(skin, V(s * 0.65, 0.42, 0.55), [0.24, 0.2, 0.48], body);
    blob(skin, V(s * 0.78, 0.08, 0.2), [0.18, 0.06, 0.35], body);
    leg(skin, V(s * 0.45, 0.5, -0.6), [V(s * 0.15, -0.2, -0.15), V(s * 0.28, -0.5, -0.3)], 0.1, body, legs, s > 0 ? Math.PI : 0);
  }
  const tongue = tongueMesh();
  tongue.position.set(0, 0.76, -1.0);
  body.add(tongue);
  return finish(root, body, legs, { tongue, shadow: 0.85, shadowZ: 1.2 });
}

// ---------- GRILO ----------
function makeCricket() {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const brown = mat(0x3a2414, { roughness: 0.35, metalness: 0.15 });
  const wingM = mat(0x22150b, { roughness: 0.4 });
  const leg2 = mat(0x4a2e18, { roughness: 0.5 });
  blob(brown, V(0, 0.65, 0.15), [0.36, 0.33, 0.8], body);
  blob(wingM, V(0, 0.88, 0.35), [0.34, 0.13, 0.72], body);
  blob(mat(0xc07a28, { emissive: 0x3a1c04, emissiveIntensity: 0.6 }), V(0, 0.99, 0.3), [0.07, 0.05, 0.66], body);
  blob(brown, V(0, 0.68, -0.72), [0.3, 0.3, 0.27], body);
  const legs = [], hind = [], antennae = [];
  for (const s of [-1, 1]) {
    blob(mat(0x0a0604, { roughness: 0.05, emissive: 0x201000 }), V(s * 0.22, 0.78, -0.85), [0.07, 0.09, 0.07], body);
    antenna(leg2, [V(s * 0.08, 0.9, -0.92), V(s * 0.5, 1.42, -1.6), V(s * 0.92, 1.12, -2.6)], 0.015, body, antennae, s);
    seg(leg2, V(s * 0.06, 0.55, 0.9), V(s * 0.25, 0.75, 1.5), 0.02, body, true);
    const h = new THREE.Group();
    h.position.set(s * 0.3, 0.6, 0.25);
    seg(leg2, V(0, 0, 0), V(s * 0.15, 0.65, 0.6), 0.14, h);
    seg(leg2, V(s * 0.15, 0.65, 0.6), V(s * 0.2, -0.6, 1.0), 0.045, h, true);
    body.add(h);
    hind.push(h);
    [-0.5, -0.2].forEach((k, i) => {
      leg(leg2, V(s * 0.25, 0.55, k), [V(s * 0.3, 0.1, -0.2 + i * 0.2), V(s * 0.5, -0.55, -0.35 + i * 0.4)], 0.045, body, legs, ((i + (s > 0 ? 1 : 0)) % 2) * Math.PI);
    });
  }
  return finish(root, body, legs, { hind, antennae, shadow: 0.62, shadowZ: 1.5 });
}

// ---------- LACRAIA ----------
function makeCentipede() {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const shell = mat(0x8a2a14, { roughness: 0.3, metalness: 0.2 });
  const band = mat(0x2a0e06, { roughness: 0.4 });
  const legM = mat(0xd88a3a, { roughness: 0.5 });
  const legs = [];
  const N = 11;
  for (let i = 0; i < N; i++) {
    const z = -0.7 + i * 0.32, k = 1 - i / (N * 1.6);
    blob(i % 2 ? band : shell, V(0, 0.32, z), [0.32 * k, 0.16 * k, 0.2], body);
    for (const s of [-1, 1]) leg(legM, V(s * 0.25 * k, 0.3, z), [V(s * 0.35, 0.05, -0.05), V(s * 0.55, -0.3, -0.1)], 0.034, body, legs, (i % 2) * Math.PI + (s > 0 ? Math.PI / 2 : 0));
  }
  // cabeça com garras venenosas e antenas
  blob(shell, V(0, 0.34, -1.0), [0.3, 0.15, 0.22], body);
  const arms = [], antennae = [];
  for (const s of [-1, 1]) {
    const f = new THREE.Group();
    f.position.set(s * 0.16, 0.26, -1.15);
    chain(mat(0x1a0804, { roughness: 0.2 }), [V(0, 0, 0), V(s * 0.12, 0, -0.18), V(-s * 0.06, 0, -0.32)], 0.04, f, true);
    body.add(f);
    arms.push(f);
    antenna(legM, [V(s * 0.08, 0.42, -1.15), V(s * 0.3, 0.72, -1.5), V(s * 0.52, 0.62, -2.0)], 0.015, body, antennae, s);
    blob(mat(0x000000, { emissive: 0x401000 }), V(s * 0.17, 0.42, -1.12), [0.04, 0.04, 0.04], body);
  }
  return finish(root, body, legs, { arms, antennae, shadow: 0.55, shadowZ: 2.6 });
}

// ---------- VESPA ----------
function makeWasp() {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const yellow = mat(0xe8b818, { roughness: 0.35 });
  const black = mat(0x14100a, { roughness: 0.4 });
  // corpo flutua (ela voa)
  for (let i = 0; i < 4; i++) blob(i % 2 ? black : yellow, V(0, 1.15 - i * 0.03, 0.35 + i * 0.2), [0.3 - i * 0.04, 0.28 - i * 0.04, 0.16], body);
  seg(black, V(0, 1.06, 1.0), V(0, 0.98, 1.3), 0.05, body, true);
  blob(black, V(0, 1.25, -0.15), [0.24, 0.22, 0.3], body);
  blob(yellow, V(0, 1.3, -0.62), [0.22, 0.24, 0.18], body);
  const eye = mat(0x301008, { emissive: 0x501000, emissiveIntensity: 0.8, roughness: 0.1 });
  const legs = [], wings = [], antennae = [];
  const wingM = mat(0xd8e8ff, { transparent: true, opacity: 0.35, roughness: 0.1, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    blob(eye, V(s * 0.16, 1.33, -0.68), [0.08, 0.15, 0.09], body);
    seg(black, V(s * 0.08, 1.14, -0.76), V(s * 0.02, 1.0, -0.82), 0.03, body, true);
    antenna(black, [V(s * 0.06, 1.45, -0.7), V(s * 0.2, 1.67, -0.9), V(s * 0.32, 1.62, -1.15)], 0.013, body, antennae, s);
    const w = new THREE.Group();
    w.position.set(s * 0.15, 1.42, -0.15);
    const wm = blob(wingM, V(s * 0.45, 0, 0.2), [0.5, 0.02, 0.18], w);
    wm.rotation.y = s * 0.35;
    body.add(w);
    wings.push(w);
    [-0.3, -0.1, 0.1].forEach((k, i) => leg(black, V(s * 0.12, 1.05, k), [V(s * 0.25, -0.3, -0.05), V(s * 0.3, -0.7, 0.15)], 0.028, body, legs, ((i + (s > 0 ? 1 : 0)) % 2) * Math.PI));
  }
  return finish(root, body, legs, { wings, antennae, hover: true, shadow: 0.5, shadowZ: 1.4 });
}

// ---------- ESCORPIÃO ----------
function makeScorpion() {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const shell = mat(0x5a3a5a, { roughness: 0.3, metalness: 0.25 });
  const dark = mat(0x2a1a2a, { roughness: 0.4 });
  blob(shell, V(0, 0.42, 0), [0.45, 0.2, 0.7], body);
  blob(dark, V(0, 0.48, -0.55), [0.35, 0.16, 0.25], body);
  // cauda curvada por cima com ferrão
  const tail = new THREE.Group();
  body.add(tail);
  const pts = [V(0, 0.45, 0.6), V(0, 0.7, 1.0), V(0, 1.1, 1.2), V(0, 1.5, 1.05), V(0, 1.7, 0.7), V(0, 1.6, 0.4)];
  for (let i = 0; i < pts.length - 1; i++) {
    seg(i % 2 ? dark : shell, pts[i], pts[i + 1], 0.13 - i * 0.015, tail);
    blob(shell, pts[i + 1], [0.12 - i * 0.012, 0.12 - i * 0.012, 0.12 - i * 0.012], tail);
  }
  seg(mat(0xd0a020, { emissive: 0x402000 }), V(0, 1.6, 0.4), V(0, 1.35, 0.25), 0.05, tail, true);
  const legs = [], arms = [];
  for (const s of [-1, 1]) {
    blob(mat(0x000000, { emissive: 0x300030 }), V(s * 0.08, 0.6, -0.68), [0.04, 0.04, 0.04], body);
    const a = new THREE.Group();
    a.position.set(s * 0.3, 0.45, -0.6);
    chain(shell, [V(0, 0, 0), V(s * 0.3, 0.05, -0.35), V(s * 0.15, 0.08, -0.75)], 0.09, a);
    blob(dark, V(s * 0.15, 0.08, -0.95), [0.15, 0.1, 0.25], a);
    seg(dark, V(s * 0.2, 0.08, -1.1), V(s * 0.08, 0.08, -1.35), 0.05, a, true);
    seg(dark, V(s * 0.08, 0.08, -1.1), V(s * 0.0, 0.08, -1.3), 0.04, a, true);
    body.add(a);
    arms.push(a);
    for (let i = 0; i < 4; i++) leg(dark, V(s * 0.35, 0.4, -0.3 + i * 0.22), [V(s * 0.45, 0.15, -0.1 + i * 0.05), V(s * 0.75, -0.4, -0.2 + i * 0.12)], 0.047, body, legs, ((i + (s > 0 ? 1 : 0)) % 2) * Math.PI);
  }
  return finish(root, body, legs, { arms, tail, shadow: 0.7, shadowZ: 1.5 });
}

export const builders = { aranha: makeSpider, louva: makeMantis, sapo: makeFrog, grilo: makeCricket, lacraia: makeCentipede, vespa: makeWasp, escorpiao: makeScorpion };

// ---------- PRIMEIRA PESSOA ----------
export function makeViewmodel(kind) {
  const g = new THREE.Group();
  const parts = [];
  if (kind === 'ant') {
    const dark = mat(0x3a1a0e, { roughness: 0.4 });
    for (const s of [-1, 1]) {
      chain(dark, [V(s * 0.2, 0.24, -0.55), V(s * 0.34, 0.36, -0.8), V(s * 0.46, 0.3, -1.3)], 0.009, g);
      const m = new THREE.Group();
      m.position.set(s * 0.22, -0.3, -0.38);
      seg(dark, V(0, 0, 0), V(-s * 0.14, 0.02, -0.24), 0.035, m, true);
      g.add(m);
      parts.push(m);
    }
  } else if (kind === 'aranha') {
    const black = mat(0x1a1310, { roughness: 0.6 });
    const hair = mat(0x2e221a, { roughness: 1 });
    for (const s of [-1, 1]) {
      const f = new THREE.Group();
      f.position.set(s * 0.15, -0.24, -0.34);
      seg(black, V(0, 0, 0), V(-s * 0.03, -0.16, -0.18), 0.055, f);
      seg(mat(0x080604), V(-s * 0.03, -0.16, -0.18), V(-s * 0.07, -0.26, -0.2), 0.03, f, true);
      g.add(f);
      parts.push(f);
      chain(hair, [V(s * 0.5, -0.28, -0.3), V(s * 0.68, 0.02, -0.8), V(s * 0.55, -0.45, -1.35)], 0.04, g, true);
    }
  } else if (kind === 'louva') {
    const dark = mat(0x4f8030, { roughness: 0.45 });
    for (const s of [-1, 1]) {
      const a = new THREE.Group();
      a.position.set(s * 0.3, -0.32, -0.3);
      chain(dark, [V(0, 0, 0), V(-s * 0.04, -0.16, -0.4), V(-s * 0.08, 0.14, -0.48)], 0.04, a, true);
      for (let k = 0; k < 4; k++) seg(dark, V(-s * 0.05, -0.15 + k * 0.07, -0.42 + k * 0.01), V(-s * 0.05, -0.11 + k * 0.07, -0.34), 0.01, a, true);
      g.add(a);
      parts.push(a);
    }
  } else if (kind === 'sapo') {
    const skin = mat(0x587d2c, { roughness: 0.3 });
    const lip = blob(skin, V(0, -0.62, -0.55), [0.75, 0.2, 0.42], g);
    parts.push(lip);
    const t = tongueMesh();
    t.position.set(0, -0.38, -0.45);
    g.add(t);
    g.userData.tongue = t;
  } else if (kind === 'grilo') {
    const l = mat(0x4a2e18, { roughness: 0.5 });
    for (const s of [-1, 1]) {
      chain(l, [V(s * 0.1, 0.12, -0.25), V(s * 0.45, 0.45, -1.2), V(s * 0.9, 0.3, -2.6)], 0.01, g);
      const f = new THREE.Group();
      f.position.set(s * 0.32, -0.34, -0.36);
      chain(l, [V(0, 0, 0), V(s * 0.04, 0.08, -0.3), V(-s * 0.04, -0.12, -0.5)], 0.03, f, true);
      g.add(f);
      parts.push(f);
    }
  } else if (kind === 'lacraia') {
    const d = mat(0x1a0804, { roughness: 0.2 });
    const l = mat(0xd88a3a, { roughness: 0.5 });
    for (const s of [-1, 1]) {
      const f = new THREE.Group();
      f.position.set(s * 0.2, -0.3, -0.34);
      chain(d, [V(0, 0, 0), V(s * 0.12, 0, -0.2), V(-s * 0.1, 0.02, -0.36)], 0.035, f, true);
      g.add(f);
      parts.push(f);
      chain(l, [V(s * 0.1, 0.1, -0.3), V(s * 0.4, 0.4, -1.0), V(s * 0.7, 0.3, -2.0)], 0.01, g);
    }
  } else if (kind === 'vespa') {
    const b = mat(0x14100a, { roughness: 0.4 });
    for (const s of [-1, 1]) {
      const f = new THREE.Group();
      f.position.set(s * 0.28, -0.32, -0.32);
      chain(b, [V(0, 0, 0), V(s * 0.05, -0.1, -0.3), V(-s * 0.04, -0.2, -0.45)], 0.025, f, true);
      g.add(f);
      parts.push(f);
      chain(b, [V(s * 0.08, 0.2, -0.3), V(s * 0.25, 0.45, -0.9), V(s * 0.4, 0.4, -1.4)], 0.01, g);
    }
  } else if (kind === 'escorpiao') {
    const sh = mat(0x5a3a5a, { roughness: 0.3, metalness: 0.25 });
    const dk = mat(0x2a1a2a, { roughness: 0.4 });
    for (const s of [-1, 1]) {
      const f = new THREE.Group();
      f.position.set(s * 0.36, -0.36, -0.4);
      blob(sh, V(0, 0, -0.1), [0.12, 0.08, 0.2], f);
      seg(dk, V(s * 0.05, 0, -0.25), V(-s * 0.05, 0, -0.45), 0.045, f, true);
      seg(dk, V(-s * 0.05, 0, -0.25), V(-s * 0.1, 0, -0.4), 0.035, f, true);
      g.add(f);
      parts.push(f);
    }
  }
  g.userData.parts = parts;
  g.userData.kind = kind;
  return g;
}

// animação de ataque da primeira pessoa (t de 0 a 1)
export function animateViewmodel(vm, t, bob) {
  const k = vm.userData.kind;
  // prepara (puxa p/ trás, strike negativo) e só depois golpeia: dá p/ ler o ataque
  const strike = t <= 0 ? 0 : t < 0.35 ? -Math.sin((t / 0.35) * Math.PI * 0.5) * 0.55 : Math.sin(((t - 0.35) / 0.65) * Math.PI);
  vm.position.y = bob;
  vm.userData.parts.forEach((p, i) => {
    const s = i % 2 ? 1 : -1;
    if (k === 'louva') {
      p.rotation.x = strike * 1.1;
      p.position.z = -0.3 - strike * 0.35;
    } else if (k === 'aranha') {
      p.rotation.x = -strike * 0.9;
      p.position.z = -0.34 - strike * 0.25;
    } else if (k === 'lacraia' || k === 'vespa' || k === 'escorpiao') {
      p.rotation.y = s * strike * 0.6;
      p.position.z = -0.34 - strike * 0.25;
    } else if (k === 'grilo') {
      p.rotation.x = strike * 0.8;
      p.position.z = -0.36 - strike * 0.3;
    } else if (k === 'sapo') {
      p.position.y = -0.62 - strike * 0.12;
    } else if (k === 'ant') {
      p.rotation.y = s * strike * 0.5;
    }
  });
}

// Destaque de "revelado" (monstro sente a formiga): vermelho vivo, mas SÓ
// onde há linha de visão — depthTest ligado, nada de enxergar através da
// parede. Quem decide revelar é o gameplay; aqui é só o material.
const revealMat = new THREE.MeshBasicMaterial({ color: 0xff3a24, transparent: true, opacity: 0.88, depthTest: true, depthWrite: true });
export function setXray(model, on) {
  if (model.xray === on) return;
  model.xray = on;
  model.root.traverse((o) => {
    if (!o.isMesh || o.userData.isBlobShadow || o.userData.noLook) return;
    if (on) {
      if (o.userData.preReveal === undefined) o.userData.preReveal = o.material;
      o.material = revealMat;
      o.renderOrder = 2;
    } else if (o.userData.preReveal !== undefined) {
      o.material = o.userData.preReveal;
      o.userData.preReveal = undefined;
      o.renderOrder = 0;
    }
  });
}
export function setAlpha(model, a) {
  if (model.alpha === a) return;
  model.alpha = a;
  model.root.traverse((o) => {
    if (o.isMesh && o.userData.baseMat && !o.userData.isBlobShadow && !o.userData.noLook) {
      const m = o.userData.baseMat;
      if (m.userData.op === undefined) m.userData.op = m.opacity;
      m.transparent = a < 1 || m.userData.op < 1;
      m.opacity = m.userData.op * a;
      m.depthWrite = a >= 1;
    }
  });
}
