// Anatomia das identidades visuais (Claude): cada identidade muda a FORMA dos bichos,
// não só a cor. Troca a geometria das peças (bolhas, segmentos de perna, pontas),
// estica/afina pernas, deforma corpos e acrescenta peças (chifres, costelas, fungos,
// iscas luminosas, espinhos, pavio de vela, varetas de teatro de sombras, olhos...).
// Usado pela vitrine (showcase.js); os modelos precisam ser montados sem mergeStatic.
import * as THREE from 'three';
import { convert } from './styles.js';

const UP = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3(0, 0, -1);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function rng(seed) {
  let s = (Math.imul(seed | 0, 2654435761) >>> 0) || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
const strHash = (t) => [...t].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);
const wave = (x, y, z) => Math.sin(x * 3.1 + y * 1.7 + 0.3) * Math.sin(y * 2.3 + z * 2.9 + 1.1) * Math.sin(z * 2.7 + x * 1.3 + 2.2);

// ---------- geometrias ----------
const G = {};
const cached = (k, f) => G[k] || (G[k] = f());
function displaced(key, fn, w = 24, h = 16, ico = 0) {
  return cached(key, () => {
    const g = ico ? new THREE.IcosahedronGeometry(1, ico) : new THREE.SphereGeometry(1, w, h);
    const p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      fn(v);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  });
}
function mergeGeos(parts) {
  const out = { position: [], normal: [], uv: [] };
  for (const { geo, m } of parts) {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m);
    out.position.push(...g.attributes.position.array);
    out.normal.push(...g.attributes.normal.array);
    if (g.attributes.uv) out.uv.push(...g.attributes.uv.array);
    else out.uv.push(...new Array(g.attributes.position.count * 2).fill(0));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(out.normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  g.computeBoundingSphere();
  return g;
}
const lumpFn = (a) => (v) => v.multiplyScalar(1 + a * (wave(v.x * 2.2, v.y * 2.2, v.z * 2.2) * 0.6 + wave(v.x * 5 + 1, v.y * 5, v.z * 5) * 0.4));

export function blobGeo(kind, an = {}) {
  switch (kind) {
    case 'lumpy': return displaced('lumpy' + (an.lump ?? 0.12), lumpFn(an.lump ?? 0.12));
    case 'lumpyfacet': return displaced('lumpyfacet', lumpFn(0.16), 0, 0, 1);
    case 'ribbed': return displaced('ribbed', (v) => v.multiplyScalar(1 + 0.08 * Math.sin(v.z * 15) + 0.03 * Math.sin(v.x * 11 + v.y * 7)));
    case 'drip': return displaced('drip', (v) => {
      if (v.y < 0.25) {
        const th = Math.atan2(v.z, v.x);
        const d = Math.pow(Math.max(0, Math.cos(th * 5 + 0.7)), 6) + 0.35 * Math.pow(Math.max(0, Math.cos(th * 3 - 1.2)), 8);
        v.y -= d * Math.pow(0.25 - v.y, 2) * 0.85;
      }
    }, 32, 24);
    case 'balloon': return cached('balloon', () => new THREE.SphereGeometry(1, 32, 22));
    case 'crystal': return cached('crystal', () => new THREE.OctahedronGeometry(1.15, 0).scale(1, 1.25, 1));
    case 'facet': return cached('facet', () => new THREE.IcosahedronGeometry(1.05, 0));
    case 'dodeca': return cached('dodeca', () => new THREE.DodecahedronGeometry(1.08, 0));
    case 'box': return cached('box', () => new THREE.BoxGeometry(1.65, 1.65, 1.65));
    case 'voxel': return cached('voxel', () => {
      const parts = [], box = new THREE.BoxGeometry(0.4, 0.4, 0.4), n = 5;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
        const c = V(-0.8 + i * 0.4, -0.8 + j * 0.4, -0.8 + k * 0.4);
        if (c.length() <= 1.02) parts.push({ geo: box, m: new THREE.Matrix4().makeTranslation(c.x, c.y, c.z) });
      }
      return mergeGeos(parts);
    });
    default: return null;
  }
}
// segmentos (cilindro de altura 1, raio 1, eixo Y)
export function limbGeo(kind) {
  switch (kind) {
    case 'box': return cached('lbox', () => new THREE.BoxGeometry(1.6, 1, 1.6));
    case 'hex': return cached('lhex', () => new THREE.CylinderGeometry(1, 1, 1, 6));
    case 'bone': return cached('lbone', () => new THREE.LatheGeometry([
      [0, -0.5], [1.3, -0.49], [1.75, -0.42], [1.3, -0.3], [0.75, -0.2], [0.65, 0], [0.75, 0.2], [1.3, 0.3], [1.75, 0.42], [1.3, 0.49], [0, 0.5],
    ].map(([x, y]) => new THREE.Vector2(x, y)), 8));
    case 'beads': return cached('lbeads', () => {
      const s = new THREE.SphereGeometry(1, 14, 10);
      return mergeGeos([-0.25, 0.25].map((y) => ({ geo: s, m: new THREE.Matrix4().makeTranslation(0, y, 0).multiply(new THREE.Matrix4().makeScale(1.1, 0.29, 1.1)) })));
    });
    case 'twist': return cached('ltwist', () => {
      const g = new THREE.BoxGeometry(1.4, 1, 1.4, 1, 14, 1);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i), a = y * Math.PI * 1.4, x = p.getX(i), z = p.getZ(i);
        p.setXYZ(i, x * Math.cos(a) - z * Math.sin(a), y, x * Math.sin(a) + z * Math.cos(a));
      }
      g.computeVertexNormals();
      return g;
    });
    default: return null;
  }
}
// pontas (cone de altura 1: base em y=-0,5)
export function tipGeo(kind) {
  switch (kind) {
    case 'spike': return cached('tspike', () => new THREE.ConeGeometry(0.85, 1.9, 6).translate(0, 0.45, 0));
    case 'box': return cached('tbox', () => new THREE.BoxGeometry(1.4, 1, 1.4));
    case 'blob': return cached('tblob', () => new THREE.SphereGeometry(1, 12, 8).scale(1.15, 0.62, 1.15));
    default: return null;
  }
}
const SPH = new THREE.SphereGeometry(1, 12, 9);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 7);
const CONE = new THREE.ConeGeometry(1, 1, 7);
const OCT = new THREE.OctahedronGeometry(1, 0);
const DISC = new THREE.CylinderGeometry(1, 1, 1, 18).rotateX(Math.PI / 2); // eixo Z
const BOX = new THREE.BoxGeometry(1, 1, 1);
const TORUS = new THREE.TorusGeometry(1, 0.07, 6, 26);

// ---------- índice das peças de cada boneco ----------
export function indexChar(ch) {
  const { model } = ch;
  model.root.updateMatrixWorld(true);
  const inSet = (list) => {
    const s = new Set();
    (list || []).forEach((x) => (x.g || x).traverse((o) => s.add(o)));
    return s;
  };
  const legs = inSet(model.legs), ants = inSet(model.antennae), arms = inSet(model.arms);
  const parts = [];
  const inv = new THREE.Matrix4().copy(model.body.matrixWorld).invert();
  model.body.traverse((o) => {
    if (!o.isMesh || o.userData.isBlobShadow) return;
    const t = o.geometry.type;
    const kind = t === 'SphereGeometry' ? 'blob' : t === 'CylinderGeometry' ? 'limb' : t === 'ConeGeometry' ? 'tip' : 'other';
    const bp = o.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv); // posição no espaço do corpo
    parts.push({
      o, kind, leg: legs.has(o), ant: ants.has(o), arm: arms.has(o), em: (o.material.emissiveIntensity || 0) >= 1.5,
      inHead: !!model.head && model.head !== model.body && isUnder(o, model.head),
      geo: o.geometry, pos: o.position.clone(), scale: o.scale.clone(), quat: o.quaternion.clone(), bp,
      size: Math.max(o.scale.x, o.scale.y, o.scale.z),
    });
  });
  ch.parts = parts;
  ch.legGroups = (model.legs || []).map((l) => ({ g: l.g, scale: l.g.scale.clone() }));
  ch.bodyPos = model.body.position.clone();
  ch.baseMinY = new THREE.Box3().setFromObject(model.body).min.y;
  const free = parts.filter((p) => p.kind === 'blob' && !p.leg && !p.ant && !p.em);
  ch.maxB = Math.max(...free.map((p) => p.size), 0.01);
}
function isUnder(o, g) {
  for (let p = o.parent; p; p = p.parent) if (p === g) return true;
  return false;
}

export function restoreChar(ch) {
  for (const p of ch.parts) {
    p.o.geometry = p.geo;
    p.o.position.copy(p.pos);
    p.o.scale.copy(p.scale);
    p.o.quaternion.copy(p.quat);
    p.o.visible = true;
  }
  for (const L of ch.legGroups) L.g.scale.copy(L.scale);
  ch.model.body.position.copy(ch.bodyPos);
  ch.model.lift = 0;
}

// ---------- forma: geometria, proporções, pernas ----------
export function shapeChar(ch, an, seed = 1) {
  const R = rng(seed);
  const ant = ch.kind === 'ant';
  const lf = (ant ? an.antLegScale : undefined) ?? an.legScale ?? 1;
  if (lf !== 1) for (const L of ch.legGroups) L.g.scale.copy(L.scale).multiplyScalar(lf);
  for (const p of ch.parts) {
    if (p.em) continue;
    const o = p.o;
    if (p.kind === 'blob') {
      const joint = p.leg || p.ant || p.size < ch.maxB * 0.22;
      let geo = an.blob ? blobGeo(an.blob, an) : null;
      if (an.blobMix && R() < an.blobMix.p) geo = blobGeo(an.blobMix.geo, an);
      if (geo) o.geometry = geo;
      if (joint) {
        if (p.leg && lf !== 1) o.scale.multiplyScalar(1 / lf);
        if (an.limbR) o.scale.multiplyScalar(an.limbR);
      } else if (an.body) o.scale.set(p.scale.x * an.body[0], p.scale.y * an.body[1], p.scale.z * an.body[2]);
    } else if (p.kind === 'limb' || p.kind === 'tip') {
      const geo = p.kind === 'limb' ? limbGeo(an.limb) : tipGeo(an.tip);
      if (geo) o.geometry = geo;
      let r = an.limbR ?? 1;
      if (p.leg && lf !== 1) r /= lf;
      o.scale.x = p.scale.x * r;
      o.scale.z = p.scale.z * r;
    }
    if (an.jitter && !p.leg && R() < 0.5) {
      o.position.x += (R() - 0.5) * 2 * an.jitter;
      o.position.y += (R() - 0.5) * an.jitter;
    }
  }
  // pés no chão: compensa pernas mais longas/curtas e corpos maiores
  const { model } = ch;
  model.root.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(model.body);
  model.body.position.y += ch.baseMinY - b.min.y;
  model.lift = model.body.position.y - ch.bodyPos.y; // o animate do jogo soma isso todo quadro
  model.root.updateMatrixWorld(true);
}

// ---------- peças novas ----------
function onSurf(o, d) {
  const s = o.scale;
  const pos = V(d.x * s.x, d.y * s.y, d.z * s.z).applyQuaternion(o.quaternion).add(o.position);
  const n = V(d.x / s.x, d.y / s.y, d.z / s.z).normalize().applyQuaternion(o.quaternion);
  return { pos, n };
}
function randDir(R, bias = 'any') {
  for (let k = 0; k < 40; k++) {
    const v = V(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1);
    const l = v.length();
    if (l > 1 || l < 0.05) continue;
    v.divideScalar(l);
    if (bias === 'top' && v.y < 0.3) continue;
    if (bias === 'bottom' && v.y > -0.4) continue;
    if (bias === 'front' && v.z > -0.35) continue;
    if (bias === 'side' && Math.abs(v.x) < 0.6) continue;
    if (bias === 'topback' && (v.y < 0.2 || v.z < -0.1)) continue;
    return v;
  }
  return V(0, 1, 0);
}
const pick = (list, max) => {
  if (list.length <= max) return list;
  const out = [];
  for (let i = 0; i < max; i++) out.push(list[Math.floor((i * list.length) / max)]);
  return out;
};
function mesh(geo, mat) {
  const m = new THREE.Mesh(geo, mat);
  m.userData.looked = true;
  m.userData.noLook = true;
  return m;
}
// peça com eixo Y apontando para n, base em pos (afundada um pouco)
function stick(geo, mat, pos, n, len, w, inset = 0.2) {
  const m = mesh(geo, mat);
  m.scale.set(w, len, w);
  m.quaternion.setFromUnitVectors(UP, n.clone().normalize());
  m.position.copy(pos).addScaledVector(n, len * (0.5 - inset));
  return m;
}
function segment(geo, mat, a, b, r) {
  const d = b.clone().sub(a);
  const m = mesh(geo, mat);
  m.scale.set(r, d.length(), r);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  return m;
}
function glowSprite(tex, color, size) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  sp.scale.setScalar(size);
  sp.renderOrder = 4;
  sp.userData.eyeBase = size; // o jogo escala o brilho com a distância
  sp.userData.eyeOpacity = 0.85;
  return sp;
}
const basic = (color, o = {}) => new THREE.MeshBasicMaterial({ color, ...o });

export function adornChar(ch, st, glow, seed = 1) {
  const an = st.anat, out = [];
  const R = rng(seed + 99);
  const role = ch.role;
  const { model } = ch;
  const mk = (color, o = {}) => {
    const b = new THREE.MeshStandardMaterial({ color, emissive: o.em ?? 0, emissiveIntensity: o.ei ?? (o.em ? 1 : 0), roughness: o.rough ?? 0.6, transparent: o.op !== undefined, opacity: o.op ?? 1 });
    b.userData.adorn = true;
    return convert(b, st.chars || 'standard', st, role);
  };
  const add = (obj, parent) => { parent.add(obj); out.push(obj); return obj; };
  const big = ch.parts.filter((p) => p.kind === 'blob' && !p.leg && !p.ant && !p.em && p.size >= ch.maxB * 0.4).sort((a, b) => b.size - a.size);
  const heads = ch.parts.filter((p) => p.kind === 'blob' && !p.leg && !p.ant && !p.arm && !p.em && p.size >= ch.maxB * 0.18);
  let head;
  if (ch.kind === 'ant') head = heads.filter((p) => p.inHead).sort((a, b) => b.size - a.size)[0];
  if (!head) head = heads.slice().sort((a, b) => (a.bp.z - a.o.scale.z) - (b.bp.z - b.o.scale.z))[0] || big[0];
  const hs = head ? Math.min(head.o.scale.x, head.o.scale.y) : 0.1;

  for (const sp of an.adorn || []) {
    const t = sp.t;
    const use = pick(big, sp.max ?? 6);
    const color = () => (sp.colors ? sp.colors[(R() * sp.colors.length) | 0] : sp.color);
    if (t === 'spikes' || t === 'shards' || t === 'hair' || t === 'stalks' || t === 'caps' || t === 'bolts' || t === 'leaves' || t === 'patches') {
      const mats = new Map();
      const M = (c, o) => { const k = c + JSON.stringify(o || {}); if (!mats.has(k)) mats.set(k, mk(c, o)); return mats.get(k); };
      for (const p of use) {
        const k = Math.max(1, Math.round((sp.n ?? 5) * (p.size / ch.maxB)));
        for (let i = 0; i < k; i++) {
          const { pos, n } = onSurf(p.o, randDir(R, sp.bias || (t === 'bolts' || t === 'patches' ? 'any' : 'top')));
          const len = (sp.len ?? 0.3) * p.size * (0.7 + R() * 0.6) * (ch.kind === 'ant' ? 1.6 : 1);
          const par = p.o.parent;
          if (t === 'spikes') add(stick(CONE, M(color(), { em: sp.em, ei: sp.ei }), pos, n, len, len * (sp.w ?? 0.25), 0.15), par);
          else if (t === 'shards') {
            const nn = n.clone().add(V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(0.6)).normalize();
            add(stick(OCT, M(color(), { em: sp.em, ei: sp.ei, rough: 0.1 }), pos, nn, len, len * 0.28, 0.2), par);
          } else if (t === 'hair') add(stick(CYL, M(color()), pos, n.clone().add(V(0, 0.4, 0)).normalize(), len, len * (sp.w ?? 0.05), 0.1), par);
          else if (t === 'stalks') {
            const nn = n.clone().add(V((R() - 0.5) * 0.5, 0.6, (R() - 0.5) * 0.5)).normalize();
            add(stick(CYL, M(color()), pos, nn, len, len * 0.05, 0.1), par);
            const bulb = add(mesh(SPH, M(sp.tip ?? color(), { em: sp.em, ei: sp.ei })), par);
            bulb.position.copy(pos).addScaledVector(nn, len * 0.92);
            bulb.scale.set(len * 0.09, len * 0.16, len * 0.09);
            bulb.quaternion.setFromUnitVectors(UP, nn);
          } else if (t === 'caps') {
            add(stick(CYL, M(sp.stalk ?? 0xe0d8c0), pos, n, len * 0.5, len * 0.1, 0.1), par);
            const cap = add(mesh(SPH, M(color())), par);
            cap.position.copy(pos).addScaledVector(n, len * 0.45);
            cap.scale.set(len * 0.42, len * 0.2, len * 0.42);
            cap.quaternion.setFromUnitVectors(UP, n);
            if (sp.spores) {
              const s = add(glowSprite(glow, sp.spores, len * 0.6), par);
              s.position.copy(cap.position).addScaledVector(n, len * 0.25);
            }
          } else if (t === 'bolts') add(stick(CYL, M(color(), { rough: 0.3 }), pos, n, len * 0.5, len, 0.5), par);
          else if (t === 'patches') add(stick(DISC.clone().rotateX(-Math.PI / 2), M(color()), pos, n, len * 0.12, len, 0.5), par);
          else if (t === 'leaves') {
            const lf = add(mesh(SPH, M(color())), par);
            lf.quaternion.setFromUnitVectors(V(0, 0, 1), n.clone().add(V(0, 0.5, 0)).normalize());
            lf.rotateZ(R() * 3);
            lf.scale.set(len * 0.4, len * 0.06, len);
            lf.position.copy(pos).addScaledVector(n, len * 0.6);
          }
        }
      }
    } else if (t === 'ribs') {
      const mat = mk(sp.color);
      const geo = sp.tube ? new THREE.TorusGeometry(1, sp.tube, 6, 26) : TORUS;
      for (const p of use) {
        const s = p.o.scale, nR = sp.n ?? 3;
        for (let i = 0; i < nR; i++) {
          const tt = nR === 1 ? 0 : -0.6 + (1.2 * i) / (nR - 1);
          const k = Math.sqrt(1 - tt * tt) * 1.03;
          const r = add(mesh(geo, mat), p.o.parent);
          r.quaternion.copy(p.o.quaternion);
          r.position.copy(V(0, 0, tt * s.z).applyQuaternion(p.o.quaternion).add(p.o.position));
          r.scale.set(s.x * k, s.y * k, (s.x + s.y) * 0.5 * k);
        }
      }
    } else if (t === 'veins') {
      const mat = mk(sp.color, { em: sp.em, ei: sp.ei });
      for (const p of use) {
        const k = Math.max(1, Math.round((sp.n ?? 6) * (p.size / ch.maxB)));
        for (let i = 0; i < k; i++) {
          let d = randDir(R), prev = onSurf(p.o, d).pos;
          for (let j = 0; j < 3; j++) {
            d = d.clone().add(V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(0.45)).normalize();
            const nx = onSurf(p.o, d.clone().multiplyScalar(1.01)).pos;
            add(segment(CYL, mat, prev, nx, (sp.r ?? 0.02) * p.size * (1 - j * 0.25)), p.o.parent);
            prev = nx;
          }
        }
      }
    } else if (t === 'drips') {
      const mat = mk(sp.color, { rough: 0.3 });
      for (const p of use) {
        const k = Math.max(1, Math.round((sp.n ?? 3) * (p.size / ch.maxB)));
        for (let i = 0; i < k; i++) {
          const { pos } = onSurf(p.o, randDir(R, 'bottom'));
          const len = (sp.len ?? 0.3) * p.size * (0.6 + R() * 0.8), w = len * 0.22;
          const dr = add(mesh(SPH, mat), p.o.parent);
          dr.scale.set(w, len * 0.5, w);
          dr.position.copy(pos).add(V(0, -len * 0.35, 0));
          const tip = add(mesh(SPH, mat), p.o.parent);
          tip.scale.setScalar(w * 1.25);
          tip.position.copy(pos).add(V(0, -len * 0.8, 0));
        }
      }
    } else if (t === 'stitches') {
      const mat = mk(sp.color);
      for (const p of use) {
        for (let z = -0.75; z <= 0.76; z += 0.25) {
          const { pos, n } = onSurf(p.o, V(0, 1, z * 1.2).normalize());
          const w = p.size * 0.035;
          const b = add(mesh(BOX, mat), p.o.parent);
          b.quaternion.setFromUnitVectors(UP, n);
          b.scale.set(w * 5, w * 1.2, w);
          b.position.copy(pos);
        }
      }
    } else if (t === 'horns' && head) {
      const mat = mk(sp.color);
      for (const s of [-1, 1]) {
        let { pos, n } = onSurf(head.o, V(s * 0.45, 0.85, -0.15).normalize());
        const L = (sp.len ?? 0.5) * hs * (ch.kind === 'ant' ? 2.2 : 2.6);
        let dir = n.clone().add(V(s * 0.3, 0.3, 0)).normalize();
        let r = L * 0.13;
        for (let j = 0; j < 4; j++) {
          const nx = pos.clone().addScaledVector(dir, L / 4);
          add(segment(j === 3 ? CONE : CYL, mat, pos, nx, r), head.o.parent);
          pos = nx;
          dir = dir.clone().add(V(s * 0.15, -0.05, 0.45)).normalize();
          r *= 0.78;
        }
      }
    } else if (t === 'wings' && big[0]) {
      const mat = mk(sp.color);
      const p = big[0];
      for (const s of [-1, 1]) {
        const { pos } = onSurf(p.o, V(s * 0.35, 0.9, 0.2).normalize());
        const L = (sp.len ?? 0.8) * p.size;
        const w = add(mesh(OCT, mat), p.o.parent);
        w.scale.set(L * 0.5, L * 0.04, L * 0.55);
        w.position.copy(pos).add(V(s * L * 0.45, L * 0.3, L * 0.1));
        w.rotation.set(0.2, s * 0.3, s * 0.55);
      }
    } else if (t === 'lure' && head) {
      const mat = mk(sp.color);
      const L = (sp.len ?? 0.8) * hs * (ch.kind === 'ant' ? 3 : 3.2);
      const { pos } = onSurf(head.o, V(0, 0.8, -0.6).normalize());
      const pts = [pos, pos.clone().add(V(0, L * 0.55, -L * 0.1)), pos.clone().add(V(0, L * 0.75, -L * 0.5)), pos.clone().add(V(0, L * 0.55, -L * 0.8))];
      for (let j = 0; j < 3; j++) add(segment(CYL, mat, pts[j], pts[j + 1], L * 0.025 * (1 - j * 0.2)), head.o.parent);
      const bulb = add(mesh(SPH, basic(new THREE.Color(sp.glow).multiplyScalar(2), { fog: false })), head.o.parent);
      bulb.scale.setScalar(L * 0.08);
      bulb.position.copy(pts[3]);
      const s = add(glowSprite(glow, sp.glow, L * 0.4), head.o.parent);
      s.position.copy(pts[3]);
    } else if (t === 'tendrils') {
      const mat = mk(sp.color, { op: 0.85 });
      for (const p of pick(big, sp.max ?? 3)) {
        for (let i = 0; i < (sp.n ?? 3); i++) {
          let { pos } = onSurf(p.o, randDir(R, 'bottom'));
          const L = (sp.len ?? 0.8) * p.size * (0.7 + R() * 0.6), ph = R() * 6;
          let r = L * 0.05;
          for (let j = 0; j < 5; j++) {
            const nx = pos.clone().add(V(Math.sin(ph + j) * L * 0.08, -L / 5, Math.cos(ph + j * 0.7) * L * 0.05));
            add(segment(CYL, mat, pos, nx, r), p.o.parent);
            pos = nx;
            r *= 0.8;
          }
          if (sp.glow) {
            const b = add(mesh(SPH, basic(new THREE.Color(sp.glow).multiplyScalar(2), { fog: false })), p.o.parent);
            b.scale.setScalar(L * 0.04);
            b.position.copy(pos);
            add(glowSprite(glow, sp.glow, L * 0.35), p.o.parent).position.copy(pos);
          }
        }
      }
    } else if (t === 'dots') {
      const mat = basic(new THREE.Color(sp.color).multiplyScalar(1.8), { fog: false });
      for (const p of pick(big, sp.max ?? 3)) {
        for (const s of [-1, 1]) {
          const n = sp.n ?? 5;
          for (let i = 0; i < n; i++) {
            const z = -0.75 + (1.5 * i) / Math.max(1, n - 1);
            const { pos } = onSurf(p.o, V(s, -0.15, z).normalize());
            const d = add(mesh(SPH, mat), p.o.parent);
            d.scale.setScalar(p.size * 0.045);
            d.position.copy(pos);
            if (i % 2 === 0) add(glowSprite(glow, sp.color, p.size * 0.35), p.o.parent).position.copy(pos);
          }
        }
      }
    } else if (t === 'teeth' && head) {
      const mat = mk(sp.color ?? 0xf0e8d0, { rough: 0.3 });
      const n = sp.n ?? 8;
      for (let i = 0; i < n; i++) {
        const x = -0.6 + (1.2 * i) / (n - 1);
        const { pos, n: nn } = onSurf(head.o, V(x, -0.4, -0.85).normalize());
        const len = (sp.len ?? 0.15) * hs * 3 * (0.7 + R() * 0.6);
        add(stick(CONE, mat, pos, nn.clone().add(V(0, -0.9, 0)).normalize(), len, len * 0.22, 0.2), head.o.parent);
      }
    } else if (t === 'flame') {
      const p = big.slice().sort((a, b) => (b.bp.y + b.o.scale.y) - (a.bp.y + a.o.scale.y))[0];
      if (p) {
        const { pos } = onSurf(p.o, V(0, 1, 0));
        const L = p.size * 0.45;
        add(stick(CYL, basic(0x140a04), pos, UP, L * 0.4, L * 0.04, 0.1), p.o.parent);
        const f = add(mesh(CONE, basic(0xffd070, { fog: false })), p.o.parent);
        f.scale.set(L * 0.12, L * 0.42, L * 0.12);
        f.position.copy(pos).add(V(0, L * 0.55, 0));
        add(glowSprite(glow, 0xff9a30, L * 2.2), p.o.parent).position.copy(f.position);
      }
    } else if (t === 'rods' && big[0]) {
      const mat = basic(sp.color ?? 0x080402);
      const p = big[0];
      const a = p.o.position.clone();
      add(segment(CYL, mat, a, a.clone().add(V(0.1, -4, -1.2)), 0.012 + p.size * 0.03), p.o.parent);
      if (head && head !== p) {
        const h = head.o.position.clone();
        add(segment(CYL, mat, h, h.clone().add(V(-0.2, -4, -0.6)), 0.01 + hs * 0.05), head.o.parent);
      }
    } else if (t === 'skeleton') {
      const mat = basic(sp.color ?? 0xe8f4ff, { transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
      for (const p of ch.parts) {
        if (p.em) continue;
        const geo = p.kind === 'blob' ? blobGeo('lumpy', { lump: 0.18 }) : p.kind === 'limb' ? limbGeo('bone') : p.o.geometry;
        const b = add(mesh(geo, mat), p.o);
        b.scale.set(0.42, p.kind === 'blob' ? 0.42 : 0.95, 0.42);
      }
    } else if (t === 'lead') {
      const mat = new THREE.LineBasicMaterial({ color: sp.color ?? 0x080808 });
      for (const p of ch.parts) {
        if (p.em) continue;
        const g = p.o.geometry;
        const e = (g.userData.edges = g.userData.edges || new THREE.EdgesGeometry(g, 25));
        const l = new THREE.LineSegments(e, mat);
        l.userData.noLook = true;
        add(l, p.o);
      }
    } else if (t === 'glitch') {
      const mats = [basic(0xff20c0, { transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }), basic(0x20f0ff, { transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })];
      for (const p of ch.parts) {
        if (R() > (sp.p ?? 0.35)) continue;
        const c = add(mesh(p.o.geometry, mats[(R() * 2) | 0]), p.o.parent);
        c.position.copy(p.o.position).add(V((R() - 0.5) * 0.25 * ch.maxB * 2, (R() - 0.5) * 0.05, 0));
        c.quaternion.copy(p.o.quaternion);
        c.scale.copy(p.o.scale).multiply(V(1 + R() * 0.6, 1, 1));
      }
    }
  }

  // olhos novos, assentados na cabeça como ela ficou
  const ey = an.eyes;
  if (ey && head) {
    const par = head.o.parent;
    const r = (ey.size ?? 0.3) * hs;
    const place = (d, rr = r) => {
      const { pos, n } = onSurf(head.o, d.normalize());
      const g = new THREE.Group();
      g.position.copy(pos);
      g.quaternion.setFromUnitVectors(FWD, n);
      add(g, par);
      return { g, rr };
    };
    const col = new THREE.Color(ey.color ?? 0xffd040);
    const dirs = ey.kind === 'many'
      ? Array.from({ length: ey.n ?? 8 }, () => { const d = randDir(R, 'front'); d.y = Math.abs(d.y) * 0.8 + 0.05; return d; })
      : [V(-0.5, 0.3, -0.8), V(0.5, 0.3, -0.8)];
    for (const d of dirs) {
      const { g, rr } = place(d, ey.kind === 'many' ? r * (0.5 + R() * 0.7) : r);
      const put = (geo, mat, s, z = 0) => { const m = mesh(geo, mat); m.scale.copy(s); m.position.z = z; g.add(m); return m; };
      switch (ey.kind) {
        case 'glow':
          put(SPH, basic(col.clone().multiplyScalar(3), { fog: false }), V(rr, rr, rr) );
          g.add(Object.assign(glowSprite(glow, col, rr * (ey.glow ?? 3)), {}));
          break;
        case 'hollow':
          put(SPH, basic(0x020101), V(rr * 1.25, rr * 1.15, rr * 0.5));
          put(SPH, basic(new THREE.Color(ey.pin ?? 0xff3018).multiplyScalar(2.5), { fog: false }), V(rr * 0.22, rr * 0.22, rr * 0.22), -rr * 0.3);
          g.add(glowSprite(glow, ey.pin ?? 0xff3018, rr * 1.6));
          break;
        case 'button': {
          put(DISC, new THREE.MeshLambertMaterial({ color: ey.color ?? 0x1a0808 }), V(rr * 1.2, rr * 1.2, rr * 0.35), -rr * 0.12);
          const th = basic(0xe8e0d0);
          const a = put(BOX, th, V(rr * 1.3, rr * 0.14, rr * 0.1), -rr * 0.32); a.rotation.z = 0.785;
          const b = put(BOX, th, V(rr * 1.3, rr * 0.14, rr * 0.1), -rr * 0.32); b.rotation.z = -0.785;
          break;
        }
        case 'white':
          put(SPH, basic(ey.bright ? 0xffffff : 0xdde8ee, { fog: !ey.bright }), V(rr * 1.1, rr * 1.1, rr * 0.8));
          if (ey.bright) g.add(glowSprite(glow, 0xffffff, rr * 2.2));
          break;
        case 'slit':
          put(SPH, basic(col.clone().multiplyScalar(1.5), { fog: false }), V(rr, rr * 1.1, rr * 0.7));
          put(BOX, basic(0x050200), V(rr * 0.22, rr * 1.6, rr * 0.2), -rr * 0.62);
          g.add(glowSprite(glow, col, rr * 2));
          break;
        case 'carved':
          put(DISC, basic(0xf4ece0), V(rr * 1.25, rr * 1.25, rr * 0.2), -rr * 0.05);
          put(DISC, basic(0x0a0604), V(rr * 0.55, rr * 0.55, rr * 0.2), -rr * 0.15);
          break;
        case 'drawn':
          put(DISC, basic(0x050505), V(rr * 0.8, rr * 1.15, rr * 0.15), -rr * 0.05);
          put(SPH, basic(0xffffff), V(rr * 0.2, rr * 0.2, rr * 0.1), -rr * 0.15).position.set(-rr * 0.25, rr * 0.4, -rr * 0.15);
          break;
        case 'hole':
          put(DISC, basic(col, { fog: false }), V(rr, rr, rr * 0.2), -rr * 0.05);
          break;
        case 'lens':
          put(DISC, basic(0x101010), V(rr * 1.3, rr * 1.3, rr * 0.5), -rr * 0.15);
          put(DISC, basic(col.clone().multiplyScalar(2), { fog: false }), V(rr * 0.7, rr * 0.7, rr * 0.2), -rr * 0.42);
          g.add(glowSprite(glow, col, rr * 2.4));
          break;
        case 'voxel':
          put(BOX, basic(col.clone().multiplyScalar(2), { fog: false }), V(rr * 1.4, rr * 1.4, rr * 0.6));
          g.add(glowSprite(glow, col, rr * 2.2));
          break;
        case 'many':
          put(SPH, new THREE.MeshPhongMaterial({ color: ey.color ?? 0x050505, shininess: 120, specular: 0xffffff }), V(rr, rr, rr * 0.8));
          put(SPH, basic(0xffffff), V(rr * 0.2, rr * 0.2, rr * 0.2), -rr * 0.75).position.set(-rr * 0.3, rr * 0.35, -rr * 0.75);
          break;
      }
    }
  }
  return out;
}
export const seedOf = (st, i) => strHash(st.id) + i * 131;
