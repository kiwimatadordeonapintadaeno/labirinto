// Geração do formigueiro: câmaras ligadas por túneis, campo de distância (SDF),
// malhas de chão/teto, decoração, colisão, linha de visão e caminhos (A*).
import * as THREE from 'three';
import { rng, noise2, fbm, clamp, canvas } from './util.js';

export const N = 64;      // tamanho da grade (1 célula = 1 unidade)
export const HC = 3.2;    // altura máxima dos túneis
const R0 = 1.4;           // quão rápido o túnel "abre" a partir da parede
const PASS = 1.2;         // distância da parede para a célula entrar no A*

export class AntMap {
  constructor(seed) {
    this.seed = seed;
    const R = (this.R = rng(seed));
    const open = (this.open = new Uint8Array(N * N));
    const antOnly = (this.antOnly = new Uint8Array(N * N)); // passagens estreitas: só formiga passa
    const set = (x, z, narrow) => {
      if (x < 3 || z < 3 || x >= N - 3 || z >= N - 3) return;
      const i = z * N + x;
      if (narrow) { if (!open[i]) antOnly[i] = 1; }
      else antOnly[i] = 0;
      open[i] = 1;
    };
    const disc = (cx, cz, r, narrow = false) => {
      const r2 = r * r;
      for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++)
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
          const dx = x + 0.5 - cx, dz = z + 0.5 - cz;
          if (dx * dx + dz * dz <= r2) set(x, z, narrow);
        }
    };

    // câmaras
    const ch = [];
    for (let t = 0; ch.length < 11 && t < 3000; t++) {
      const r = 3.6 + R() * 2.4;
      const x = 8 + R() * (N - 16), z = 8 + R() * (N - 16);
      if (ch.every((c) => Math.hypot(c.x - x, c.z - z) > c.r + r + 5)) ch.push({ x, z, r });
    }
    this.chambers = ch;
    for (const c of ch) {
      disc(c.x, c.z, c.r * 0.8);
      for (let a = 0; a < 5; a++) {
        const ang = R() * Math.PI * 2, d = R() * c.r * 0.45;
        disc(c.x + Math.cos(ang) * d, c.z + Math.sin(ang) * d, c.r * (0.55 + R() * 0.3));
      }
    }

    // túneis: árvore mínima + alguns laços extras (bom para perseguição)
    const dist = (i, j) => Math.hypot(ch[i].x - ch[j].x, ch[i].z - ch[j].z);
    const edges = [];
    const inT = [0];
    while (inT.length < ch.length) {
      let best = null;
      for (const i of inT)
        for (let j = 0; j < ch.length; j++) {
          if (inT.includes(j)) continue;
          const d = dist(i, j);
          if (!best || d < best.d) best = { i, j, d };
        }
      inT.push(best.j);
      edges.push([best.i, best.j]);
    }
    for (let extra = 0, t = 0; extra < 5 && t < 200; t++) {
      const i = (R() * ch.length) | 0, j = (R() * ch.length) | 0;
      if (i === j || dist(i, j) > 32) continue;
      if (edges.some((e) => (e[0] === i && e[1] === j) || (e[0] === j && e[1] === i))) continue;
      edges.push([i, j]);
      extra++;
    }
    this.tunnelMids = [];
    for (const [i, j] of edges) {
      const a = ch[i], b = ch[j];
      const len = dist(i, j);
      const px = -(b.z - a.z) / len, pz = (b.x - a.x) / len;
      const off = (R() - 0.5) * len * 0.6;
      const mx = clamp((a.x + b.x) / 2 + px * off, 7, N - 7), mz = clamp((a.z + b.z) / 2 + pz * off, 7, N - 7);
      const steps = Math.ceil(len * 2.5);
      for (let s = 0; s <= steps; s++) {
        const t = s / steps, u = 1 - t;
        const x = u * u * a.x + 2 * u * t * mx + t * t * b.x;
        const z = u * u * a.z + 2 * u * t * mz + t * t * b.z;
        disc(x, z, 2.15 + Math.sin(t * 9 + i) * 0.2);
      }
      this.tunnelMids.push({ x: 0.25 * a.x + 0.5 * mx + 0.25 * b.x, z: 0.25 * a.z + 0.5 * mz + 0.25 * b.z });
    }

    // garantir que tudo se conecta: câmara sem caminho ganha um túnel reto até a mais próxima alcançada
    for (let round = 0; round < 12; round++) {
      this.computeSdf();
      this.makePass();
      const reach = this.flood(this.nearestPass(ch[0].x, ch[0].z));
      const cell = (c) => this.nearestPass(c.x, c.z);
      const lost = ch.filter((c) => { const k = cell(c); return k < 0 || !reach[k]; });
      if (!lost.length) break;
      const c = lost[0];
      let best = null;
      for (const o of ch) {
        const k = cell(o);
        if (k < 0 || !reach[k]) continue;
        if (!best || Math.hypot(o.x - c.x, o.z - c.z) < Math.hypot(best.x - c.x, best.z - c.z)) best = o;
      }
      const len = Math.hypot(best.x - c.x, best.z - c.z), steps = Math.ceil(len * 2.5);
      for (let s = 0; s <= steps; s++) disc(c.x + ((best.x - c.x) * s) / steps, c.z + ((best.z - c.z) * s) / steps, 2.2);
      disc(c.x, c.z, 2.6);
    }

    // atalhos estreitos onde só formiga cabe (para despistar o monstro)
    this.shortcuts = [];
    for (let t = 0; t < 400 && this.shortcuts.length < 7; t++) {
      const a = this.randomPoint(R), b = this.randomPoint(R);
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < 5 || d > 14) continue;
      let wall = 0; // parede grossa o bastante entre os dois pontos?
      for (let k = 1; k < 30; k++) {
        const x = (a.x + (b.x - a.x) * (k / 30)) | 0, z = (a.z + (b.z - a.z) * (k / 30)) | 0;
        if (!open[z * N + x]) wall++;
      }
      if (wall < 8) continue;
      if (this.shortcuts.some((s) => Math.hypot(s.x - (a.x + b.x) / 2, s.z - (a.z + b.z) / 2) < 8)) continue;
      const p = this.findPath(a.x, a.z, b.x, b.z);
      let pl = 0;
      if (p) for (let k = 0, q = a; k < p.length; q = p[k++]) pl += Math.hypot(p[k].x - q.x, p[k].z - q.z);
      if (p && pl < d * 1.6) continue;
      const steps = Math.ceil(d * 3), w = (R() - 0.5) * 3;
      for (let s = 0; s <= steps; s++) {
        const k = s / steps, off = Math.sin(k * Math.PI) * w;
        disc(a.x + (b.x - a.x) * k + ((b.z - a.z) / d) * off, a.z + (b.z - a.z) * k - ((b.x - a.x) / d) * off, 0.9, true);
      }
      this.shortcuts.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
      this.computeSdf();
      this.makePass();
    }
    this.computeSdf();
    this.makePass();

    // papéis das câmaras: nascimento das formigas, do monstro e a saída
    this.antSpawn = 0;
    let far = 0;
    for (let i = 1; i < ch.length; i++) if (dist(0, i) > dist(0, far)) far = i;
    this.monsterSpawn = far;
    let ex = -1, exScore = -1;
    for (let i = 1; i < ch.length; i++) {
      if (i === far) continue;
      const sc = Math.min(dist(0, i), dist(far, i));
      if (sc > exScore) { exScore = sc; ex = i; }
    }
    this.exitChamber = ex;
    this.exit = { x: ch[ex].x, z: ch[ex].z };
  }

  makePass() {
    this.pass = new Uint8Array(N * N);
    this.passAnt = new Uint8Array(N * N);
    for (let i = 0; i < N * N; i++) {
      this.pass[i] = this.sdf[i] >= PASS && !this.antOnly[i] ? 1 : 0;
      this.passAnt[i] = this.sdf[i] >= 0.85 ? 1 : 0;
    }
  }

  antOnlyAt(x, z) {
    const xi = Math.floor(x), zi = Math.floor(z);
    return xi >= 0 && zi >= 0 && xi < N && zi < N && this.antOnly[zi * N + xi] === 1;
  }

  // 0..1 suave, para baixar o teto das passagens estreitas
  narrowAt(x, z) {
    const fx = clamp(x - 0.5, 0, N - 1.001), fz = clamp(z - 0.5, 0, N - 1.001);
    const xi = fx | 0, zi = fz | 0, tx = fx - xi, tz = fz - zi, o = this.antOnly, i = zi * N + xi;
    const a = o[i], b = o[i + 1], c = o[i + N], d = o[i + N + 1];
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  }

  flood(start) {
    const seen = new Uint8Array(N * N);
    if (start < 0) return seen;
    const st = [start];
    seen[start] = 1;
    while (st.length) {
      const k = st.pop(), x = k % N, z = (k / N) | 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Z = z + dz, n = Z * N + X;
        if (X < 0 || Z < 0 || X >= N || Z >= N || seen[n] || !this.pass[n]) continue;
        seen[n] = 1;
        st.push(n);
      }
    }
    return seen;
  }

  chamfer(mask) {
    const d = new Float32Array(N * N), D = Math.SQRT2;
    for (let i = 0; i < N * N; i++) d[i] = mask(i) ? 0 : 1e6;
    for (let z = 0; z < N; z++)
      for (let x = 0; x < N; x++) {
        const i = z * N + x;
        let v = d[i];
        if (x > 0) v = Math.min(v, d[i - 1] + 1);
        if (z > 0) {
          v = Math.min(v, d[i - N] + 1);
          if (x > 0) v = Math.min(v, d[i - N - 1] + D);
          if (x < N - 1) v = Math.min(v, d[i - N + 1] + D);
        }
        d[i] = v;
      }
    for (let z = N - 1; z >= 0; z--)
      for (let x = N - 1; x >= 0; x--) {
        const i = z * N + x;
        let v = d[i];
        if (x < N - 1) v = Math.min(v, d[i + 1] + 1);
        if (z < N - 1) {
          v = Math.min(v, d[i + N] + 1);
          if (x < N - 1) v = Math.min(v, d[i + N + 1] + D);
          if (x > 0) v = Math.min(v, d[i + N - 1] + D);
        }
        d[i] = v;
      }
    return d;
  }

  computeSdf() {
    const o = this.open;
    const dW = this.chamfer((i) => !o[i]);
    const dO = this.chamfer((i) => o[i]);
    this.sdf = new Float32Array(N * N);
    for (let i = 0; i < N * N; i++) this.sdf[i] = o[i] ? dW[i] - 0.5 : -(dO[i] - 0.5);
    // passagem estreita: sempre dá pra formiga passar (o monstro é barrado pela marcação)
    if (this.antOnly) for (let i = 0; i < N * N; i++) if (this.antOnly[i]) this.sdf[i] = Math.max(this.sdf[i], 0.95);
  }

  // distância até a parede (positivo = espaço aberto)
  sdfAt(x, z) {
    const fx = clamp(x - 0.5, 0, N - 1.001), fz = clamp(z - 0.5, 0, N - 1.001);
    const xi = fx | 0, zi = fz | 0, tx = fx - xi, tz = fz - zi;
    const s = this.sdf, i = zi * N + xi;
    const a = s[i], b = s[i + 1], c = s[i + N], d = s[i + N + 1];
    const v = a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
    return v + (noise2(x * 0.45, z * 0.45, this.seed) - 0.5) * 0.4;
  }

  prof(s) {
    if (s <= 0) return 0;
    const t = Math.min(s / R0, 1);
    return (HC / 2) * Math.sqrt(1 - (1 - t) * (1 - t));
  }

  floorAt(x, z, s = this.sdfAt(x, z)) {
    const h = this.prof(s);
    return HC / 2 - h + (noise2(x * 1.7, z * 1.7, this.seed + 5) - 0.5) * 0.2 * (h / (HC / 2));
  }

  ceilAt(x, z, s = this.sdfAt(x, z)) {
    const h = this.prof(s);
    let y = HC / 2 + h * (0.8 + 0.55 * noise2(x * 0.15, z * 0.15, this.seed + 9));
    y -= this.narrowAt(x, z) * (y - HC / 2) * 0.75;
    const d = Math.hypot(x - this.exit.x, z - this.exit.z);
    if (d < 1.7) y += 8 * Math.pow(1 - d / 1.7, 1.2);
    return y;
  }

  walkable(x, z, r, monster = false) {
    if (monster && (this.antOnlyAt(x, z) || this.antOnlyAt(x + r, z) || this.antOnlyAt(x - r, z) || this.antOnlyAt(x, z + r) || this.antOnlyAt(x, z - r))) return false;
    return this.sdfAt(x, z) >= r + 0.3;
  }

  los(ax, az, bx, bz, min = 0.1) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.4);
    for (let k = 1; k < n; k++) {
      const t = k / n;
      if (this.sdfAt(ax + (bx - ax) * t, az + (bz - az) * t) < min) return false;
    }
    return true;
  }

  nearestPass(x, z, grid = this.pass) {
    const cx = clamp(Math.floor(x), 0, N - 1), cz = clamp(Math.floor(z), 0, N - 1);
    for (let r = 0; r < 8; r++)
      for (let dz = -r; dz <= r; dz++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const X = cx + dx, Z = cz + dz;
          if (X < 0 || Z < 0 || X >= N || Z >= N) continue;
          if (grid[Z * N + X]) return Z * N + X;
        }
    return -1;
  }

  randomPoint(R = Math.random) {
    for (let t = 0; t < 500; t++) {
      const i = (R() * N * N) | 0;
      if (this.pass[i]) return { x: (i % N) + 0.5, z: ((i / N) | 0) + 0.5 };
    }
    return { x: this.chambers[0].x, z: this.chambers[0].z };
  }

  // A* na grade + "puxar o barbante" para suavizar
  findPath(ax, az, bx, bz, ant = false) {
    const P = ant ? this.passAnt : this.pass;
    const s = this.nearestPass(ax, az, P), g = this.nearestPass(bx, bz, P);
    if (s < 0 || g < 0) return null;
    const cost = new Float32Array(N * N).fill(Infinity);
    const came = new Int32Array(N * N).fill(-1);
    const closed = new Uint8Array(N * N);
    const gx = g % N, gz = (g / N) | 0;
    const h = (i) => Math.hypot((i % N) - gx, ((i / N) | 0) - gz);
    const heap = [[h(s), s]];
    cost[s] = 0;
    const push = (item) => {
      heap.push(item);
      let k = heap.length - 1;
      while (k > 0) {
        const p = (k - 1) >> 1;
        if (heap[p][0] <= heap[k][0]) break;
        [heap[p], heap[k]] = [heap[k], heap[p]];
        k = p;
      }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let k = 0;
        for (;;) {
          const l = 2 * k + 1, r = l + 1;
          let m = k;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === k) break;
          [heap[m], heap[k]] = [heap[k], heap[m]];
          k = m;
        }
      }
      return top;
    };
    let found = false;
    while (heap.length) {
      const [, cur] = pop();
      if (closed[cur]) continue;
      if (cur === g) { found = true; break; }
      closed[cur] = 1;
      const cx = cur % N, cz = (cur / N) | 0;
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const X = cx + dx, Z = cz + dz;
          if (X < 0 || Z < 0 || X >= N || Z >= N) continue;
          const n = Z * N + X;
          if (!P[n] || closed[n]) continue;
          if (dx && dz && (!P[cz * N + X] || !P[Z * N + cx])) continue;
          const c = cost[cur] + (dx && dz ? Math.SQRT2 : 1);
          if (c < cost[n]) {
            cost[n] = c;
            came[n] = cur;
            push([c + h(n), n]);
          }
        }
    }
    if (!found) return null;
    const cells = [];
    for (let c = g; c !== -1; c = came[c]) cells.push(c);
    cells.reverse();
    const pts = cells.map((c) => ({ x: (c % N) + 0.5, z: ((c / N) | 0) + 0.5 }));
    pts[0] = { x: ax, z: az };
    pts.push({ x: bx, z: bz });
    const out = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      while (j > i + 1 && !this.clear(pts[i], pts[j], ant)) j--;
      out.push(pts[j]);
      i = j;
    }
    out.shift();
    return out;
  }

  clear(a, b, ant = false) {
    const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.3);
    for (let k = 1; k < n; k++) {
      const t = k / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      if (this.sdfAt(x, z) < (ant ? 0.7 : 0.95)) return false;
      if (!ant && this.antOnlyAt(x, z)) return false;
    }
    return true;
  }

  // ---------- visual ----------
  build(scene) {
    const tex = dirtTexture();
    const S = 2, M = N * S + 1;
    const sv = new Float32Array(M * M);
    const fp = new Float32Array(M * M * 3), cp = new Float32Array(M * M * 3);
    const fc = new Float32Array(M * M * 3), cc = new Float32Array(M * M * 3);
    const uv = new Float32Array(M * M * 2);
    for (let j = 0; j < M; j++)
      for (let i = 0; i < M; i++) {
        const k = j * M + i, x = i / S, z = j / S;
        const s = this.sdfAt(x, z);
        sv[k] = s;
        const fy = this.floorAt(x, z, s), cy = this.ceilAt(x, z, s);
        fp.set([x, fy, z], k * 3);
        cp.set([x, cy, z], k * 3);
        uv.set([x / 3, z / 3], k * 2);
        const n = fbm(x * 0.25, z * 0.25, this.seed + 3);
        const strata = 0.85 + 0.15 * Math.sin(fy * 7 + n * 5);
        const b = (0.55 + 0.75 * n) * strata;
        fc.set([0.42 * b, 0.27 * b, 0.16 * b], k * 3);
        const b2 = (0.4 + 0.6 * n) * (0.85 + 0.15 * Math.sin(cy * 6 + n * 4));
        cc.set([0.33 * b2, 0.21 * b2, 0.13 * b2], k * 3);
      }
    const fi = [], ci = [];
    for (let j = 0; j < M - 1; j++)
      for (let i = 0; i < M - 1; i++) {
        const a = j * M + i, b = a + 1, c = a + M, d = c + 1;
        if (Math.max(sv[a], sv[b], sv[c], sv[d]) < -1) continue;
        fi.push(a, c, b, b, c, d);
        ci.push(a, b, c, b, d, c);
      }
    const mat = new THREE.MeshStandardMaterial({
      map: tex, bumpMap: tex, bumpScale: 2.5, vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide,
    });
    for (const [pos, col, idx] of [[fp, fc, fi], [cp, cc, ci]]) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      scene.add(new THREE.Mesh(g, mat));
    }
    this.decorate(scene);
  }

  decorate(scene) {
    const R = rng(this.seed + 77);
    const dummy = new THREE.Object3D();

    // raízes penduradas no teto
    const rootGeo = new THREE.CylinderGeometry(0.012, 0.05, 1, 5);
    rootGeo.translate(0, -0.5, 0);
    const roots = new THREE.InstancedMesh(rootGeo, new THREE.MeshStandardMaterial({ color: 0x5a3d27, roughness: 1 }), 220);
    let n = 0;
    for (let t = 0; t < 4000 && n < 220; t++) {
      const x = 3 + R() * (N - 6), z = 3 + R() * (N - 6);
      const s = this.sdfAt(x, z);
      if (s < 0.6) continue;
      const len = 0.3 + R() * 1.2;
      dummy.position.set(x, this.ceilAt(x, z, s) + 0.05, z);
      dummy.rotation.set((R() - 0.5) * 0.5, R() * 6, (R() - 0.5) * 0.5);
      dummy.scale.set(0.6 + R(), len, 0.6 + R());
      dummy.updateMatrix();
      roots.setMatrixAt(n++, dummy.matrix);
    }
    roots.count = n;
    scene.add(roots);

    // pedrinhas
    const peb = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.09, 0), new THREE.MeshStandardMaterial({ color: 0x6b5a48, roughness: 0.9, flatShading: true }), 400);
    n = 0;
    for (let t = 0; t < 6000 && n < 400; t++) {
      const x = 3 + R() * (N - 6), z = 3 + R() * (N - 6);
      const s = this.sdfAt(x, z);
      if (s < 0.3 || s > 1.4) continue;
      dummy.position.set(x, this.floorAt(x, z, s) + 0.02, z);
      dummy.rotation.set(R() * 3, R() * 3, R() * 3);
      const k = 0.5 + R() * 1.6;
      dummy.scale.set(k, k * 0.7, k);
      dummy.updateMatrix();
      peb.setMatrixAt(n++, dummy.matrix);
    }
    peb.count = n;
    scene.add(peb);

    // jardim de fungos que brilham (algumas câmaras)
    const capGeo = new THREE.SphereGeometry(0.12, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const capMat = new THREE.MeshStandardMaterial({ color: 0x7affd8, emissive: 0x2fd6a8, emissiveIntensity: 1.6, roughness: 0.5 });
    const caps = new THREE.InstancedMesh(capGeo, capMat, 260);
    const stemGeo = new THREE.CylinderGeometry(0.025, 0.035, 1, 5);
    stemGeo.translate(0, 0.5, 0);
    const stems = new THREE.InstancedMesh(stemGeo, new THREE.MeshStandardMaterial({ color: 0xcfe8d8, emissive: 0x1a5a48, roughness: 0.8 }), 260);
    n = 0;
    const glowTex = glowTexture();
    const lit = this.chambers.map((c, i) => i).filter((i) => i !== this.exitChamber);
    for (let k = lit.length - 1; k > 0; k--) {
      const j = (R() * (k + 1)) | 0;
      [lit[k], lit[j]] = [lit[j], lit[k]];
    }
    this.fungusSpots = [];
    for (const ci of lit.slice(0, 5)) {
      const c = this.chambers[ci];
      // achar um ponto perto da parede da câmara
      let spot = null;
      for (let t = 0; t < 60 && !spot; t++) {
        const a = R() * Math.PI * 2, d = c.r * (0.5 + R() * 0.5);
        const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
        const s = this.sdfAt(x, z);
        if (s > 0.4 && s < 1.3) spot = { x, z };
      }
      if (!spot) continue;
      this.fungusSpots.push(spot);
      for (let m = 0; m < 45 && n < 260; m++) {
        const x = spot.x + (R() - 0.5) * 2.2, z = spot.z + (R() - 0.5) * 2.2;
        const s = this.sdfAt(x, z);
        if (s < 0.1) continue;
        const y = this.floorAt(x, z, s);
        const hgt = 0.08 + R() * 0.3, k = 0.5 + R() * 1.2;
        dummy.position.set(x, y, z);
        dummy.rotation.set((R() - 0.5) * 0.4, 0, (R() - 0.5) * 0.4);
        dummy.scale.set(1, hgt, 1);
        dummy.updateMatrix();
        stems.setMatrixAt(n, dummy.matrix);
        dummy.position.set(x, y + hgt, z);
        dummy.scale.set(k, k * 0.8, k);
        dummy.updateMatrix();
        caps.setMatrixAt(n, dummy.matrix);
        n++;
      }
      const light = new THREE.PointLight(0x58ffc8, 6, 9, 1.6);
      light.position.set(spot.x, this.floorAt(spot.x, spot.z) + 0.6, spot.z);
      scene.add(light);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x4fffc0, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp.position.copy(light.position);
      sp.scale.set(3, 3, 3);
      scene.add(sp);
    }
    caps.count = stems.count = n;
    scene.add(caps, stems);

    // trilha de feromônio nas passagens estreitas (só formiga passa)
    const dotGeo = new THREE.CircleGeometry(0.07, 8);
    dotGeo.rotateX(-Math.PI / 2);
    const dots = new THREE.InstancedMesh(dotGeo, new THREE.MeshBasicMaterial({ color: 0xc9a2ff, transparent: true, opacity: 0.8 }), 600);
    n = 0;
    for (let i = 0; i < N * N && n < 600; i++) {
      if (!this.antOnly[i]) continue;
      for (let k = 0; k < 3 && n < 600; k++) {
        const x = (i % N) + R(), z = ((i / N) | 0) + R();
        if (this.sdfAt(x, z) < 0.5) continue;
        dummy.position.set(x, this.floorAt(x, z) + 0.02, z);
        dummy.rotation.set(0, R() * 6, 0);
        const k2 = 0.6 + R() * 0.8;
        dummy.scale.set(k2, 1, k2);
        dummy.updateMatrix();
        dots.setMatrixAt(n++, dummy.matrix);
      }
    }
    dots.count = n;
    scene.add(dots);

    // pedaços de folha (formigas cortadeiras)
    const leafGeo = new THREE.CircleGeometry(0.16, 3);
    leafGeo.rotateX(-Math.PI / 2);
    const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ color: 0x3f6b2a, roughness: 0.8, side: THREE.DoubleSide }), 120);
    n = 0;
    for (let t = 0; t < 3000 && n < 120; t++) {
      const c = this.chambers[(R() * this.chambers.length) | 0];
      const x = c.x + (R() - 0.5) * c.r * 1.6, z = c.z + (R() - 0.5) * c.r * 1.6;
      const s = this.sdfAt(x, z);
      if (s < 0.8) continue;
      dummy.position.set(x, this.floorAt(x, z, s) + 0.015, z);
      dummy.rotation.set((R() - 0.5) * 0.3, R() * 6, 0);
      const k = 0.6 + R() * 1.2;
      dummy.scale.set(k, 1, k * 1.6);
      dummy.updateMatrix();
      leaves.setMatrixAt(n++, dummy.matrix);
    }
    leaves.count = n;
    scene.add(leaves);
  }
}

export function dirtTexture() {
  const R = rng(1234);
  const c = canvas(256, 256, (g, w, h) => {
    g.fillStyle = '#8a8a8a';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const v = (90 + R() * 120) | 0;
      g.fillStyle = `rgb(${v},${v},${v})`;
      const s = R() < 0.92 ? 1 + R() * 2 : 3 + R() * 5;
      g.beginPath();
      g.arc(R() * w, R() * h, s / 2, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 0.25;
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = R() < 0.5 ? '#444' : '#ccc';
      g.lineWidth = 1 + R() * 2;
      g.beginPath();
      let x = R() * w, y = R() * h;
      g.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += (R() - 0.5) * 30; y += (R() - 0.5) * 30; g.lineTo(x, y); }
      g.stroke();
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let _glow;
export function glowTexture() {
  if (_glow) return _glow;
  const c = canvas(64, 64, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.3, 'rgba(255,255,255,0.45)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, w);
  });
  _glow = new THREE.CanvasTexture(c);
  return _glow;
}
