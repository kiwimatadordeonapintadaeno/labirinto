// Modelos 3D feitos de primitivas: formiga, aranha, louva-a-deus, sapo, grilo, lacraia, vespa, escorpião,
// e as "mãos" de primeira pessoa (antenas, presas, garras...). Todos olham para -Z.
import * as THREE from 'three';
import { mergeStatic } from './batch.js'; // v1.9.6: 1 chamada de desenho por material/grupo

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
const SHADOW_MAT = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });

// easing natural do golpe: antecipação rápida, golpe que acelera, retorno suave
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInQuad = (t) => t * t;
export function attackCurve(t) {
  if (t < 0 || t > 1) return { wind: 0, strike: 0 };
  // v1.4.0: antecipação curta (0,18) e varredura rápida — golpe, não aceno
  if (t < 0.18) return { wind: easeOutCubic(t / 0.18), strike: 0 };
  const u = (t - 0.18) / 0.82;
  // sobe acelerando até ~45% e volta desacelerando (sem seno linear)
  const strike = u < 0.38 ? easeInQuad(u / 0.38) : 1 - easeOutCubic((u - 0.38) / 0.62);
  return { wind: 1 - easeOutCubic(Math.min(u / 0.3, 1)), strike };
}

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
    root, body, legs, antennae, walk: 0, time: 0, attackT: -1, ...extra, shadow, // v1.4.0: extra.shadow é o raio; o mesh tem que vencer
    // pose de ataque legível: t 0..1 (prepara puxando p/ trás, golpeia, volta)
    setAttack(t) { this.attackT = t; },
    animate(dt, speed, stride = 7, amp = 0.4, attackT, attackSide = -1, reduceFx = false, combo = 0) {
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
      body.position.y = Math.abs(Math.sin(this.walk)) * 0.02 * moving + br * 0.008 * idle + (extra.hover ? Math.sin(this.time * 3.2) * 0.05 : 0) + (this.lift || 0); // lift: identidade com pernas de outro tamanho
      body.scale.set(1 + br * 0.012 * idle, 1 - br * 0.01 * idle, 1);
      for (const a of antennae) {
        a.g.rotation.z = a.side * (Math.sin(this.time * 2.6 + a.phase) * 0.09 * (0.4 + idle) - moving * 0.12);
        a.g.rotation.x = Math.cos(this.time * 2.2 + a.phase) * 0.07 * (0.4 + idle) + moving * 0.18;
      }
      if (extra.head) {
        extra.head.rotation.y = Math.sin(this.time * 0.9 + (extra.phase || 0)) * 0.14 * idle;
        extra.head.rotation.x = Math.sin(this.time * 1.7) * 0.05 * idle - moving * 0.06;
      }
      // ataque em combo (v1.3.0): lado alterna a cada golpe; braço ativo
      // golpeia, o outro faz contrapeso; corpo gira/inclina para o lado.
      const { wind, strike } = attackCurve(this.attackT);
      const side = attackSide < 0 ? -1 : 1;
      const finisher = combo >= 2; // 3º golpe do combo: os dois lados juntos
      const ampFx = (reduceFx ? 0.45 : 1) * (finisher ? 1.35 : 1);
      const pose = strike - wind * 0.55;
      // v1.4.0: amplitude MUITO maior — o corpo inteiro varre junto
      body.rotation.x = -pose * 0.3 * ampFx;
      body.rotation.y = side * (strike * 0.38 - wind * 0.16) * ampFx;
      body.rotation.z = side * pose * 0.18 * ampFx;
      body.position.z = -pose * 0.22;
      body.position.x = side * strike * 0.12 * ampFx;
      if (extra.arms) extra.arms.forEach((a, i) => {
        const armSide = i ? 1 : -1;
        const active = armSide === side;
        const k = finisher ? 1 : active ? 1 : 0.32; // contrapeso; no finalizador os dois golpeiam
        // pinça/foice/garra varre de verdade (escorpião: era quase parado)
        a.rotation.x = (-wind * 1.0 + strike * (active || finisher ? 2.05 : 0.7)) * ampFx;
        a.rotation.y = armSide * (wind * 0.35 - strike * (finisher ? 0.95 : active ? 0.8 : 0.15)) * ampFx; // cruza para dentro
        a.rotation.z = armSide * strike * 0.35 * k * ampFx;
      });
      if (extra.tail) { extra.tail.rotation.x = wind * 0.5 - strike * 0.85; extra.tail.rotation.y = side * strike * 0.45 * ampFx; }
      if (extra.hind) extra.hind.forEach((h, i) => { const k = (i ? 1 : -1) === side ? 1 : 0.5; h.rotation.x = wind * 0.45 - strike * 1.25 * k * ampFx; });
      if (extra.head) { extra.head.rotation.x += wind * 0.3 - strike * 0.5; extra.head.rotation.y += side * strike * 0.3 * ampFx; }
      // tempero por espécie (combo próprio de cada monstro)
      if (extra.kind === 'sapo') { body.position.y -= strike * (finisher ? 0.3 : 0.18) * ampFx; body.rotation.z += side * strike * 0.14 * ampFx; body.position.z -= strike * 0.15 * ampFx; }
      else if (extra.kind === 'vespa') { body.position.y -= strike * (finisher ? 0.5 : 0.32) * ampFx; body.rotation.x -= strike * 0.25 * ampFx; }
      else if (extra.kind === 'grilo' && finisher && extra.hind) extra.hind.forEach((h) => { h.rotation.x -= strike * 0.7 * ampFx; });
      else if (extra.kind === 'escorpiao' && finisher && extra.tail) extra.tail.rotation.x -= strike * 0.8 * ampFx; // ferrão desce junto
      else if (extra.kind === 'aranha') { body.position.y -= strike * 0.16 * ampFx; }
      // lacraia (v2.3.1): follow-the-leader estilo cobrinha — a cabeça deixa um
      // rastro (x, y, z) a cada 5 cm e cada gomo fica num ponto desse rastro, a
      // `back` metros atrás, apontado para o gomo da frente. Curva, rampa e
      // zigue-zague passam pelo corpo inteiro, gomo a gomo.
      if (extra.segments) {
        const px = root.position.x, py = root.position.y, pz = root.position.z, yaw = root.rotation.y;
        const T = 240, STEP = 0.05;
        if (!this.trail) {
          this.trail = Array.from({ length: T }, () => ({ x: px, y: py, z: pz }));
          this.trailHead = 0; this.trailN = 1;
          // rastro inicial reto para trás: nasce esticada, não enrolada num ponto
          const bx = Math.sin(yaw), bz = Math.cos(yaw);
          for (let k = 0; k < T; k++) { const t = this.trail[(T - k) % T]; t.x = px + bx * k * STEP; t.z = pz + bz * k * STEP; }
          this.trailN = T;
        }
        let last = this.trail[this.trailHead];
        const movedD = Math.hypot(px - last.x, pz - last.z);
        if (movedD > 3 || Math.abs(py - last.y) > 2.5) { // teleporte/respawn: estica de novo para trás
          const bx = Math.sin(yaw), bz = Math.cos(yaw);
          for (let k = 0; k < T; k++) { const t = this.trail[(this.trailHead - k + T) % T]; t.x = px + bx * k * STEP; t.y = py; t.z = pz + bz * k * STEP; }
          this.trailN = T;
        } else {
          // amostras em passo fixo: a distância ao longo do rastro fica estável
          let d = movedD;
          while (d >= STEP) {
            const u = STEP / d;
            const nx = last.x + (px - last.x) * u, ny = last.y + (py - last.y) * u, nz = last.z + (pz - last.z) * u;
            this.trailHead = (this.trailHead + 1) % T;
            last = this.trail[this.trailHead];
            last.x = nx; last.y = ny; last.z = nz;
            this.trailN = Math.min(this.trailN + 1, T);
            d -= STEP;
          }
        }
        // ponto do rastro a `back` m atrás (a ponta viva é a posição atual)
        const H = this.trail[this.trailHead], frac = Math.hypot(px - H.x, pz - H.z);
        const at = (back, out) => {
          let b = back - frac;
          if (b <= 0) { const u = frac > 0 ? -b / frac : 0; out.x = H.x + (px - H.x) * u; out.y = H.y + (py - H.y) * u; out.z = H.z + (pz - H.z) * u; return out; }
          const k = Math.min(Math.floor(b / STEP), this.trailN - 2), u = Math.min((b - k * STEP) / STEP, 1);
          const p = this.trail[(this.trailHead - k + T) % T], q = this.trail[(this.trailHead - k - 1 + T) % T];
          out.x = p.x + (q.x - p.x) * u; out.y = p.y + (q.y - p.y) * u; out.z = p.z + (q.z - p.z) * u;
          return out;
        };
        const P = this._segP || (this._segP = { x: 0, y: 0, z: 0 }), F = this._segF || (this._segF = { x: 0, y: 0, z: 0 });
        const cy = Math.cos(yaw), sy = Math.sin(yaw), fx = reduceFx ? 0.4 : 1; // local = Ry(-yaw)·d
        for (let si = 0; si < extra.segments.length; si++) {
          const seg = extra.segments[si];
          if (seg.head) {
            seg.g.position.x = side * strike * 0.26 * ampFx; // varredura da cabeça no golpe
            seg.g.rotation.y = side * strike * 0.6 * ampFx;
            continue;
          }
          at(seg.back, P);
          at(Math.max(seg.back - 0.22, 0), F); // um pouco à frente: dá a direção do gomo
          const dx = P.x - px, dz = P.z - pz;
          const lx = dx * cy - dz * sy, lz = dx * sy + dz * cy;
          // ondulação que corre da cabeça p/ o rabo (mais solta no fim do corpo)
          const wave = Math.sin(this.walk * 1.5 - si * 0.62) * (0.03 + 0.05 * seg.t) * moving * fx;
          seg.g.position.x = lx + wave + side * strike * 0.1 * Math.sin(si * 0.7) * ampFx;
          seg.g.position.z = lz;
          seg.g.position.y = P.y - py;
          let dy = Math.atan2(F.x - P.x, F.z - P.z) + Math.PI - yaw; // -Z é a frente
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          if (Math.hypot(F.x - P.x, F.z - P.z) < 0.02) dy = 0;
          seg.g.rotation.y = dy;
          seg.g.rotation.x = Math.atan2(F.y - P.y, 0.22) * 0.8; // inclina na rampa
          seg.g.rotation.z = wave * 1.6; // rola um tico na onda
        }
      }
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
  const eye = mat(0x080404, { roughness: 0.1 }); // compartilhado entre os olhos p/ mesclar (instância por formiga)
  const legs = [], antennae = [];
  for (const s of [-1, 1]) {
    blob(eye, V(s * 0.1, 0.03, -0.05), [0.04, 0.05, 0.05], head);
    seg(dark, V(s * 0.06, -0.05, -0.1), V(-s * 0.01, -0.06, -0.22), 0.022, head, true);
    antenna(dark, [V(s * 0.05, 0.08, -0.06), V(s * 0.13, 0.26, -0.05), V(s * 0.22, 0.3, -0.28)], 0.014, head, antennae, s);
    [-0.1, 0, 0.1].forEach((k, i) => {
      leg(dark, V(s * 0.07, 0.22, -0.04 + k), [V(s * 0.2, 0.12, k * 1.2), V(s * 0.36, -0.22, k * 2)], 0.023, body, legs, ((i + (s > 0 ? 1 : 0)) % 2) * Math.PI);
    });
  }
  // v1.9.6 desempenho: mescla dentro de cada grupo animado (perna/antena
  // 3->1) e as peças paradas por material, sem achatar a hierarquia nem
  // compartilhar material entre formigas (setAlpha é por instância).
  for (const l of legs) mergeStatic(l.g);
  for (const a of antennae) mergeStatic(a.g);
  mergeStatic(head); // olhos 2->1, mandíbulas 2->1
  mergeStatic(body); // abdômen+tórax (shell) 2->1; faixa e pescoço ficam
  return finish(root, body, legs, { head, antennae, shadow: 0.34, shadowZ: 1.4 });
}

export function makeCocoon() {
  const g = new THREE.Group();
  const silk = mat(0xe6dfd0, { roughness: 0.9 });
  blob(silk, V(0, 0.22, 0), [0.24, 0.22, 0.42], g);
  const ring = mat(0xcfc6b2, { roughness: 1 });
  for (let i = -2; i <= 2; i++) blob(ring, V(0, 0.22, i * 0.14), [0.25, 0.23, 0.03], g);
  mergeStatic(g); // anéis 5->1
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
  mergeStatic(g); // v1.9.6: terra 6->1 (vazio) / antenas+perninha 9->1 (cheio)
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
  const legs = [], arms = [];
  for (const s of [-1, 1]) {
    const fang = new THREE.Group();
    fang.position.set(s * 0.1, 0.62, -0.42);
    seg(black, V(0, 0, 0), V(-s * 0.02, -0.27, -0.18), 0.07, fang);
    seg(mat(0x0a0806), V(-s * 0.02, -0.26, -0.18), V(-s * 0.06, -0.42, -0.2), 0.04, fang, true);
    body.add(fang);
    arms.push(fang);
    for (let i = 0; i < 4; i++) {
      const dz = -0.95 + i * 0.62;
      leg(hair, V(s * 0.3, 0.7, -0.25 + i * 0.16), [V(s * 0.75, 0.75, dz * 0.6), V(s * 1.4, -0.7, dz * 1.3)], 0.072, body, legs, ((i + (s > 0 ? 1 : 0)) % 2) * Math.PI);
    }
  }
  return finish(root, body, legs, { arms, kind: 'aranha', shadow: 0.95, shadowZ: 1.15 });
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
  const eye = mat(0xff2812, { emissive: 0xff1806, emissiveIntensity: 2.4, roughness: 0.15 }); // v1.3.0: olho vermelho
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
  return finish(root, body, legs, { arms, head, antennae, kind: 'louva', shadow: 0.55, shadowZ: 1.3 });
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
  const iris = mat(0xff2812, { emissive: 0xff1806, emissiveIntensity: 2.4, roughness: 0.1 }); // v1.3.0: olho vermelho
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
  return finish(root, body, legs, { tongue, kind: 'sapo', shadow: 0.85, shadowZ: 1.2 });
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
    blob(mat(0xff2812, { roughness: 0.05, emissive: 0xff1806, emissiveIntensity: 2.2 }), V(s * 0.22, 0.78, -0.85), [0.07, 0.09, 0.07], body);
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
  return finish(root, body, legs, { hind, antennae, kind: 'grilo', shadow: 0.62, shadowZ: 1.5 });
}

// ---------- LACRAIA ----------
// Corpo segmentado de verdade: cada segmento é um grupo próprio e, no
// animate(), segue o caminho que a cabeça fez (follow-the-leader com
// histórico circular de posições — sem alocação por frame).
function makeCentipede() {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const shell = mat(0x8a2a14, { roughness: 0.3, metalness: 0.2 });
  const band = mat(0x2a0e06, { roughness: 0.4 });
  const legM = mat(0xd88a3a, { roughness: 0.5 });
  const legs = [], segments = [];
  const N = 22, GAP = 0.27; // v2.3.1: o dobro de gomos, corpo de ~6 m
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1), z = -0.7 + i * GAP;
    const k = i < 2 ? 0.92 + i * 0.04 : 1 - Math.pow(t, 1.6) * 0.55; // afina no rabo
    const g = new THREE.Group();
    g.position.set(0, 0, z); g.rotation.order = 'YXZ';
    body.add(g);
    blob(i % 2 ? band : shell, V(0, 0.32 * Math.max(k, 0.8), 0), [0.3 * k, 0.15 * k, 0.19], g);
    for (const s of [-1, 1]) leg(legM, V(s * 0.24 * k, 0.3 * Math.max(k, 0.8), 0), [V(s * 0.33 * k + s * 0.04, 0.05, -0.05), V(s * 0.52 * k + s * 0.06, -0.3, -0.1)], 0.032, g, legs, i * 0.9 + (s > 0 ? Math.PI : 0)); // onda metacronal: a passada corre pelo corpo
    if (i === N - 1) for (const s of [-1, 1]) chain(legM, [V(s * 0.06, 0.3, 0.1), V(s * 0.22, 0.36, 0.5), V(s * 0.34, 0.3, 0.85)], 0.014, g); // pernas-rabo (parecem antenas)
    if (i % 3 === 1) { const sh = new THREE.Mesh(SHADOW_GEO, SHADOW_MAT); sh.scale.set(0.42 * k, 1, 0.55); sh.position.y = 0.02; sh.renderOrder = 1; sh.userData.isBlobShadow = true; sh.userData.noLook = true; g.add(sh); }
    segments.push({ g, z, t, back: 0.3 + i * GAP });
  }
  // cabeça com garras venenosas e antenas (guia o corpo)
  const head = new THREE.Group();
  head.position.set(0, 0, -1.0);
  body.add(head);
  blob(shell, V(0, 0.34, 0), [0.3, 0.15, 0.22], head);
  const arms = [], antennae = [];
  for (const s of [-1, 1]) {
    const f = new THREE.Group();
    f.position.set(s * 0.16, 0.26, -0.15);
    chain(mat(0x1a0804, { roughness: 0.2 }), [V(0, 0, 0), V(s * 0.12, 0, -0.18), V(-s * 0.06, 0, -0.32)], 0.04, f, true);
    head.add(f);
    arms.push(f);
    antenna(mat(0xe8a34a, { roughness: 0.5 }), [V(s * 0.08, 0.42, -0.15), V(s * 0.3, 0.72, -0.5), V(s * 0.52, 0.62, -1.0)], 0.015, head, antennae, s); // material próprio: antena acende no Buraco
    blob(mat(0xff2812, { emissive: 0xff1806, emissiveIntensity: 2.4 }), V(s * 0.17, 0.42, -0.12), [0.045, 0.045, 0.045], head);
  }
  segments.unshift({ g: head, z: -1.0, back: 0, head: true });
  return finish(root, body, legs, { arms, antennae, head, segments, kind: 'lacraia', shadow: 0.45, shadowZ: 1.5 });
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
  const eye = mat(0xff2812, { emissive: 0xff1806, emissiveIntensity: 2.4, roughness: 0.1 }); // v1.3.0: olho vermelho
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
  return finish(root, body, legs, { wings, antennae, hover: true, kind: 'vespa', shadow: 0.5, shadowZ: 1.4 });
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
  return finish(root, body, legs, { arms, tail, kind: 'escorpiao', shadow: 0.7, shadowZ: 1.5 });
}

// ---------- FORMIGA-LEÃO (Claude) ----------
// larva gorda, cor de areia, rente ao chão, com duas mandíbulas em foice
function makeAntlion() {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const sand = mat(0x9a7a4c, { roughness: 0.95 });
  const dark = mat(0x4a3420, { roughness: 0.8 });
  const jaw = mat(0x2a1a0c, { roughness: 0.25, metalness: 0.2 });
  // abdômen enorme e segmentado
  for (let i = 0; i < 4; i++) blob(i % 2 ? dark : sand, V(0, 0.42 - i * 0.02, 0.2 + i * 0.28), [0.5 - i * 0.07, 0.34 - i * 0.04, 0.3], body);
  // pelos espetados
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2, r = 0.42;
    seg(dark, V(Math.cos(a) * r, 0.5 + Math.sin(a) * 0.12, 0.45 + Math.sin(a * 2) * 0.2), V(Math.cos(a) * (r + 0.18), 0.62 + Math.sin(a) * 0.15, 0.5 + Math.sin(a * 2) * 0.25), 0.015, body, true);
  }
  blob(sand, V(0, 0.42, -0.25), [0.34, 0.22, 0.26], body); // tórax
  blob(dark, V(0, 0.4, -0.58), [0.26, 0.15, 0.22], body);  // cabeça chata
  const eye = mat(0xff3010, { emissive: 0xff2000, emissiveIntensity: 2.2, roughness: 0.1 });
  const legs = [], arms = [];
  for (const s of [-1, 1]) {
    blob(eye, V(s * 0.17, 0.5, -0.68), [0.045, 0.045, 0.045], body);
    // mandíbula em foice com dentes
    const a = new THREE.Group();
    a.position.set(s * 0.14, 0.4, -0.72);
    chain(jaw, [V(0, 0, 0), V(s * 0.22, 0.02, -0.35), V(s * 0.12, 0.03, -0.7), V(-s * 0.1, 0.03, -0.85)], 0.05, a, true);
    for (let k = 0; k < 3; k++) seg(jaw, V(s * (0.17 - k * 0.03), 0.02, -0.3 - k * 0.15), V(s * (0.05 - k * 0.03), 0.02, -0.34 - k * 0.15), 0.018, a, true);
    body.add(a);
    arms.push(a);
    for (let i = 0; i < 3; i++) leg(dark, V(s * 0.28, 0.35, -0.35 + i * 0.18), [V(s * 0.35, 0.1, -0.1 + i * 0.05), V(s * 0.55, -0.35, -0.15 + i * 0.1)], 0.04, body, legs, ((i + (s > 0 ? 1 : 0)) % 2) * Math.PI);
  }
  return finish(root, body, legs, { arms, kind: 'leao', shadow: 0.75, shadowZ: 1.3 });
}

export const builders = { aranha: makeSpider, louva: makeMantis, sapo: makeFrog, grilo: makeCricket, lacraia: makeCentipede, vespa: makeWasp, escorpiao: makeScorpion, leao: makeAntlion };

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
    // v2.2: o ferrão aparece no alto da tela, vindo de trás por cima da cabeça;
    // o pivô fica atrás da câmera e o jogo gira ele (rotation.x) no golpe
    const tail = new THREE.Group();
    tail.position.set(0.2, 0.3, 0);
    tail.rotation.order = 'YXZ';
    tail.scale.setScalar(0.62);
    blob(sh, V(0, 0.02, -0.18), [0.07, 0.06, 0.1], tail);
    blob(sh, V(0, 0.05, -0.36), [0.065, 0.055, 0.09], tail);
    blob(sh, V(0, 0.03, -0.52), [0.06, 0.05, 0.085], tail);
    blob(sh, V(0, -0.04, -0.66), [0.055, 0.05, 0.08], tail);
    blob(mat(0x7a2a2a, { roughness: 0.35 }), V(0, -0.13, -0.74), [0.07, 0.07, 0.09], tail);
    seg(mat(0x100808, { roughness: 0.2, metalness: 0.4 }), V(0, -0.17, -0.78), V(0, -0.33, -0.7), 0.03, tail, true);
    g.add(tail);
    g.userData.stinger = tail;
  } else if (kind === 'leao') {
    const jw = mat(0x2a1a0c, { roughness: 0.25, metalness: 0.2 });
    for (const s of [-1, 1]) {
      const f = new THREE.Group();
      f.position.set(s * 0.34, -0.36, -0.38);
      chain(jw, [V(0, 0, 0), V(s * 0.08, 0, -0.25), V(-s * 0.08, 0, -0.5)], 0.035, f, true);
      g.add(f);
      parts.push(f);
    }
  }
  g.userData.parts = parts;
  g.userData.kind = kind;
  return g;
}

// animação de ataque da primeira pessoa (t de 0 a 1)
export function animateViewmodel(vm, t, bob, side = -1, reduceFx = false, combo = 0) {
  const k = vm.userData.kind;
  const { wind, strike: hit } = attackCurve(t <= 0 ? -1 : t);
  const strike = hit - wind * 0.55;
  const finisher = combo >= 2;
  const ampFx = (reduceFx ? 0.45 : 1) * (finisher ? 1.35 : 1);
  vm.position.y = bob - wind * 0.04 * ampFx;
  vm.position.x = side * hit * 0.07 * ampFx;
  vm.rotation.z = side * strike * 0.1 * ampFx;
  vm.rotation.y = side * hit * 0.13 * ampFx;
  vm.userData.parts.forEach((p, i) => {
    const s = i % 2 ? 1 : -1;
    const active = vm.userData.parts.length < 2 || s === side;
    const kSide = finisher ? 1 : active ? 1 : 0.3; // contrapeso; finalizador usa os dois lados
    // v1.4.0: membros varrem a tela — golpe grande em primeira pessoa também
    if (k === 'louva') {
      p.rotation.x = strike * 2.0 * kSide * ampFx;
      p.rotation.y = -s * strike * 0.6 * kSide * ampFx;
      p.position.z = -0.3 - strike * 0.55 * kSide;
      p.position.x = (s * 0.3) - side * hit * 0.12 * kSide;
    } else if (k === 'aranha') {
      p.rotation.x = -strike * 1.7 * kSide * ampFx;
      p.position.z = -0.34 - strike * 0.45 * kSide;
    } else if (k === 'lacraia' || k === 'vespa' || k === 'escorpiao' || k === 'leao') {
      p.rotation.y = s * strike * 1.25 * kSide * ampFx;
      p.rotation.x = strike * 0.7 * kSide * ampFx;
      p.position.z = -0.34 - strike * 0.5 * kSide;
      if (k === 'escorpiao') p.position.x = (s * 0.36) - side * hit * 0.16 * kSide; // pinça cruza a tela
    } else if (k === 'grilo') {
      p.rotation.x = strike * 1.5 * kSide * ampFx;
      p.position.z = -0.36 - strike * 0.5 * kSide;
    } else if (k === 'sapo') {
      p.position.y = -0.62 - strike * (finisher ? 0.34 : 0.22) * ampFx; p.rotation.z = side * strike * 0.16 * ampFx;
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
