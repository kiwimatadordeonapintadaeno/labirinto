// Junta peças estáticas de um grupo em 1 malha por material (Claude, desempenho).
// Cada Mesh é uma chamada de desenho; um esconderijo tinha 28 folhas = 28
// chamadas. Juntando, vira 1 por material. Só mexe em filhos DIRETOS do grupo,
// sem filhos próprios e com material único. O grupo continua podendo girar/tremer.
import * as THREE from 'three';

function okGeo(geo) {
  const p = geo && geo.attributes && geo.attributes.position;
  return !!(p && p.array && p.array.length && p.itemSize === 3);
}

// a vitrine de estilos desliga a mescla para poder trocar a forma de cada peça
export const MERGE = { on: true };

export function mergeStatic(group, { min = 2, keep = null } = {}) {
  if (!MERGE.on) return 0;
  const buckets = new Map();
  for (const o of group.children) {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.children.length) continue;
    if (keep && keep(o)) continue;
    if (!okGeo(o.geometry)) return 0; // ambiente sem geometria real (testes): não mexe
    const list = buckets.get(o.material) || [];
    list.push(o);
    buckets.set(o.material, list);
  }
  let saved = 0;
  if (![...buckets.values()].some((l) => l.length >= min)) return 0;
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const [mat, list] of buckets) {
    if (list.length < min) continue;
    let nv = 0, ni = 0;
    for (const o of list) {
      const g = o.geometry;
      nv += g.attributes.position.count;
      ni += g.index ? g.index.count : g.attributes.position.count;
    }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let vo = 0, io = 0;
    for (const o of list) {
      o.updateMatrix();
      nm.getNormalMatrix(o.matrix);
      const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(o.matrix);
        pos[(vo + i) * 3] = v.x; pos[(vo + i) * 3 + 1] = v.y; pos[(vo + i) * 3 + 2] = v.z;
        if (N) {
          v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
          nor[(vo + i) * 3] = v.x; nor[(vo + i) * 3 + 1] = v.y; nor[(vo + i) * 3 + 2] = v.z;
        }
        if (U) { uv[(vo + i) * 2] = U.getX(i); uv[(vo + i) * 2 + 1] = U.getY(i); }
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx[io++] = g.index.getX(i) + vo;
      else for (let i = 0; i < P.count; i++) idx[io++] = vo + i;
      vo += P.count;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    const merged = new THREE.Mesh(geo, mat);
    merged.userData.merged = list.length;
    for (const o of list) group.remove(o);
    group.add(merged);
    saved += list.length - 1;
  }
  return saved;
}
