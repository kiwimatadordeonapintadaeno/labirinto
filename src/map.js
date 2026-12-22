// Formigueiro em 3D: três andares de câmaras e túneis, rampas entre os andares,
// um salão alto com sacadas, atalhos estreitos (só formiga cabe) e uma chaminé de saída.
//
// O mundo é um campo de distância 3D (positivo = espaço aberto) numa grade de 0,5 m.
// Dele saem: a malha (surface nets), o chão para andar, a linha de visão e os caminhos (A*).
import * as THREE from 'three';
import { rng, noise3, fbm, clamp, canvas } from './util.js';
import { makeAnt } from './models.js';
import { THEMES, pickTheme, themeDecor, qualityDensity } from './themes.js';
import { settings } from './settings.js';

export const SIZE = 64;              // largura do mapa (m)
export const TOP = 20;               // altura do mapa (m)
const H = 0.5;                       // tamanho da célula da grade
const NX = SIZE / H + 1, NY = TOP / H + 1, NZ = NX;
const SY = NX, SZ = NX * NY, CELLS = NX * NY * NZ;
export const LEVELS = [1.5, 7, 12.5]; // altura do chão de cada andar
export const LEVEL_NAMES = ['andar de baixo', 'andar do meio', 'andar de cima'];
const TR = 1.47;                     // raio dos túneis comuns (menos "catedral"; monstro grande ainda passa, verificado na geração)
const NARROW_R = 0.74;               // raio das tocas (formiga e monstro pequeno)
const EARLY_RAMP_GOAL = 5;           // por par de andares, antes das frestas (v2.4.3)
const RAMP_GOAL = 9;                 // teto de rampas por par de andares na 2ª passada (v2.4.2)
const CRACK_R = 0.55;                // raio das frestas (só formiga)
export const STEP_UP = 0.45, STEP_DOWN = 0.6;
const ANT_R = 0.28, MON_R = 0.5;
// porte dos monstros: [altura 1, folga 1, altura 2, folga 2] — distância mínima até a parede
// 1 pequeno (lacraia, escorpião), 2 médio (aranha, grilo, vespa), 3 grande (louva-a-deus, sapo)
export const MON_FIT = [null, [0.45, 0.24, 0.8, 0.16], [0.7, 0.32, 1.2, 0.24], [0.75, 0.42, 1.55, 0.3]];

export const LANDMARKS = {
  rainha: { name: 'Câmara da Rainha', tint: [1.3, 0.82, 0.66] },
  fungo: { name: 'Jardim de Fungos', tint: [0.72, 1.12, 1.02] },
  agua: { name: 'Poça Subterrânea', tint: [0.68, 0.85, 1.2] },
  raizes: { name: 'Salão das Raízes', tint: [1.15, 0.95, 0.72] },
  bercario: { name: 'Berçário', tint: [1.25, 1.12, 0.78] },
  folhas: { name: 'Depósito de Folhas', tint: [0.86, 1.15, 0.7] },
  carcaca: { name: 'Carcaça do Besouro', tint: [0.82, 0.82, 0.95] },
};

const smooth = (t) => t * t * (3 - 2 * t);
const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class AntMap {
  constructor(seed, themeId) {
    this.theme = THEMES.find((t) => t.id === themeId) || pickTheme(seed);
    for (let k = 0; ; k++) {
      try {
        this.generate(seed + k * 7919);
        this.setupBiomes();
        this._navF = this._navCols = null; // cache da geração (v2.4.8)
        return;
      } catch (err) {
        if (k >= 9) throw err;
      }
    }
  }

  // ================= biomas e luz por região =================
  // Um mapa só com 5 regiões (uma por tema). A do spawn usa o tema principal.
  // Bordas misturam as cores numa faixa de ~3 m, entortada por ruído.
  setupBiomes() {
    const R = rng(this.seed + 4242);
    const others = shuffle(THEMES.filter((t) => t !== this.theme), R);
    const order = [this.theme, ...others];
    const cand = this.rooms.filter((o) => o.kind !== 'balcony');
    const metric = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) + Math.abs(a.f - b.f) * 1.6;
    const centers = [this.spawnRoom];
    while (centers.length < order.length && centers.length < cand.length) {
      let best = null, bd = -1;
      for (const o of cand) {
        const d = Math.min(...centers.map((c) => metric(o, c))) + R() * 3;
        if (d > bd) { bd = d; best = o; }
      }
      centers.push(best);
    }
    this.biomes = centers.map((o, i) => ({ x: o.x, y: o.f, z: o.z, th: order[i] }));
    // câmaras escuras (visão curta) e claras; spawn, salão e saídas sempre normais
    for (const o of this.rooms) o.lum = 0;
    const pool = shuffle(this.rooms.filter((o) => o.kind !== 'balcony' && o.kind !== 'hall' && !o.role && !o.landmark), R);
    const nDark = Math.round(pool.length * 0.3), nBright = Math.round(pool.length * 0.2);
    pool.forEach((o, i) => (o.lum = i < nDark ? -1 : i < nDark + nBright ? 1 : 0));
    this._bio = { a: 0, b: 0, t: 1 };
  }

  // região dominante (a), a vizinha (b) e quanto pesa a dominante (t: 0.5..1)
  biomeAt(x, y, z, out = this._bio) {
    const B = this.biomes;
    if (!B || B.length < 2) { out.a = out.b = 0; out.t = 1; return out; }
    const wx = x + (fbm(x * 0.06, z * 0.06, this.seed + 31) - 0.5) * 12;
    const wz = z + (fbm(x * 0.06, z * 0.06, this.seed + 57) - 0.5) * 12;
    let d1 = 1e9, d2 = 1e9, i1 = 0, i2 = 0;
    for (let i = 0; i < B.length; i++) {
      const b = B[i];
      const d = Math.hypot(wx - b.x, wz - b.z) + Math.abs(y - b.y) * 1.6;
      if (d < d1) { d2 = d1; i2 = i1; d1 = d; i1 = i; } else if (d < d2) { d2 = d; i2 = i; }
    }
    out.a = i1; out.b = i2;
    out.t = 0.5 + 0.5 * clamp((d2 - d1) / 3, 0, 1);
    return out;
  }
  themeAt(x, y, z) { return this.biomes ? this.biomes[this.biomeAt(x, y, z).a].th : this.theme; }

  // -1 escuro .. 0 normal .. +1 claro (some aos poucos fora da câmara)
  lumAt(x, y, z) {
    let best = 0, bw = 0;
    for (const o of this.rooms) {
      if (!o.lum) continue;
      if (y < o.f - 1.5 || y > o.f + (o.h || 3) + 1) continue;
      const d = Math.hypot(o.x - x, o.z - z) - o.r;
      const w = clamp(1 - d / 4, 0, 1);
      if (w > bw) { bw = w; best = o.lum * w; }
    }
    return best;
  }

  // ================= geração =================
  generate(seed) {
    this.seed = seed;
    const R = (this.R = rng(seed));
    this.base = new Float32Array(CELLS).fill(-4);   // túneis e câmaras
    this.narrowBase = new Float32Array(CELLS).fill(-4); // passagens estreitas (sem ruído)
    this.solids = [];
    this.sealedShortcuts = []; // v2.4.3: não herdar selos de uma tentativa anterior
    this.makeNoise();

    const rooms = (this.rooms = []);
    this.roomLinks = []; // ligações físicas entre áreas (túneis/rampas): base da regra "sem beco"
    this.eggRooms = [];
    const inBounds = (x, z, r) => x > r + 2.5 && z > r + 2.5 && x < SIZE - r - 2.5 && z < SIZE - r - 2.5;

    // salão alto (andar de baixo até o meio)
    const hall = { kind: 'hall', level: 0, f: LEVELS[0], r: 6.3, h: 8.4, x: 0, z: 0 };
    hall.x = 16 + R() * 32;
    hall.z = 16 + R() * 32;
    rooms.push(hall);
    this.hall = hall;
    const awayHall = (x, z, r, L) => L !== 1 || Math.hypot(x - hall.x, z - hall.z) > hall.r + r + 2.5;

    // câmaras e entroncamentos de cada andar
    const roomCount = [5, 6, 5], juncCount = [6, 6, 5];
    for (let L = 0; L < 3; L++) {
      for (let t = 0, n = 0; n < roomCount[L] && t < 3000; t++) {
        const r = 3.4 + R() * 1.6, h = 2.9 + R() * 0.9; // v2.3.1: maior que v2.2.x (3,1-4,8) sem matar verticais/frestas
        const x = R() * SIZE, z = R() * SIZE;
        if (!inBounds(x, z, r) || !awayHall(x, z, r, L)) continue;
        if (rooms.some((o) => o.level === L && Math.hypot(o.x - x, o.z - z) < o.r + r + 4.5)) continue;
        rooms.push({ kind: 'room', level: L, f: LEVELS[L], x, z, r, h });
        n++;
      }
      for (let t = 0, n = 0; n < juncCount[L] && t < 3000; t++) {
        const r = 1.9, h = 2.6;
        const x = R() * SIZE, z = R() * SIZE;
        if (!inBounds(x, z, r) || !awayHall(x, z, r, L)) continue;
        if (rooms.some((o) => o.level === L && Math.hypot(o.x - x, o.z - z) < o.r + r + 4)) continue;
        rooms.push({ kind: 'junc', level: L, f: LEVELS[L], x, z, r, h });
        n++;
      }
    }
    // sacada: um túnel do andar do meio que se abre no alto do salão
    const balconies = [];
    for (let k = 0; k < 2; k++) {
      const a = R() * Math.PI * 2;
      const x = hall.x + Math.cos(a) * (hall.r + 0.6), z = hall.z + Math.sin(a) * (hall.r + 0.6);
      if (!inBounds(x, z, 1.5) || balconies.some((b) => Math.hypot(b.x - x, b.z - z) < 6)) continue;
      const b = { kind: 'balcony', level: 1, f: LEVELS[1], x, z, r: 1.6, h: 2.8 };
      rooms.push(b);
      balconies.push(b);
    }

    // túneis dentro de cada andar: árvore mínima + alguns laços
    const crossesHall = (a, b) => a.level === 1 && segDist2D(hall, a, b) < hall.r + 1.8;
    const edges = [];
    const has = (a, b) => edges.some((e) => (e[0] === a && e[1] === b) || (e[0] === b && e[1] === a));
    for (let L = 0; L < 3; L++) {
      const list = rooms.filter((o) => o.level === L);
      const inT = [list.find((o) => o.kind !== 'balcony') || list[0]];
      for (;;) {
        let best = null;
        for (const a of inT)
          for (const b of list) {
            if (inT.includes(b) || crossesHall(a, b)) continue;
            const d = d2(a, b);
            if (d < 30 && (!best || d < best.d)) best = { a, b, d };
          }
        if (!best) break;
        inT.push(best.b);
        edges.push([best.a, best.b]);
      }
      // 6-8 laços extras por andar: perseguição com volta, menos beco sem saída
      const wantLoops = 6 + ((R() * 3) | 0);
      const degree = new Map(list.map((o) => [o, 0]));
      for (const [a, b] of edges) if (degree.has(a) && degree.has(b)) { degree.set(a, degree.get(a) + 1); degree.set(b, degree.get(b) + 1); }
      for (let k = 0, t = 0; k < wantLoops && t < 900; t++) {
        // metade das vezes parte do nó menos conectado (mata becos)
        let a = list[(R() * list.length) | 0];
        if (R() < 0.5) for (const o of list) if (degree.get(o) < degree.get(a)) a = o;
        const b = list[(R() * list.length) | 0];
        const d = d2(a, b);
        if (a === b || has(a, b) || crossesHall(a, b) || d < 7 || d > 26) continue;
        edges.push([a, b]);
        degree.set(a, degree.get(a) + 1);
        degree.set(b, degree.get(b) + 1);
        k++;
      }
    }

    // escavar câmaras e túneis
    for (const o of rooms) this.carveRoom(o, R);
    this.tunnelMids = [];
    for (const [a, b] of edges) this.carveTunnel(a, b, R);

    // rampas entre andares (v1.7.0: muitas e espalhadas — antes o sorteio
    // cego quase sempre entregava só 1 por par de andares e o jogador se
    // perdia procurando subida; agora enumera pares, pontua por distância
    // ideal/espalhamento e tenta vários desvios por par. Alvo 6 por par.)
    this.ramps = [];
    for (let L = 0; L < 2; L++) {
      const A = rooms.filter((o) => o.level === L && o.kind !== 'balcony');
      const B = rooms.filter((o) => o.level === L + 1 && o.kind !== 'balcony');
      const pairs = [];
      for (const a of A) for (const b of B) {
        const d = d2(a, b);
        if (d < 8.5 || d > 30) continue;
        pairs.push({ a, b, d, score: R() * 9 - Math.abs(d - 17) * 0.22 + (a === hall ? 2.5 : 0) });
      }
      pairs.sort((p, q) => q.score - p.score);
      const usedPair = new Set(), endUse = new Map();
      let n = 0;
      for (const spacing of [8, 6.5, 5, 3.5, 2.5]) {
        for (const p of pairs) {
          if (n >= 5) break;
          const key = rooms.indexOf(p.a) + '-' + rooms.indexOf(p.b);
          if (usedPair.has(key)) continue;
          if (spacing >= 6.5 && ((endUse.get(p.a) || 0) >= 2 || (endUse.get(p.b) || 0) >= 2)) continue;
          for (let t = 0; t < 10 && n < 5; t++) {
            let off = (R() - 0.5) * p.d * 0.7;
            if (this.tryRamp(p.a, p.b, R, false, { off, spacing })) {
              usedPair.add(key);
              endUse.set(p.a, (endUse.get(p.a) || 0) + 1);
              endUse.set(p.b, (endUse.get(p.b) || 0) + 1);
              n++;
              break;
            }
          }
        }
        if (n >= 5) break;
      }
    }
    // v2.4.3: rampas extras já aqui, antes das frestas (o espaço ainda está livre)

    this.extraRamps(rooms, hall, true);
    // papéis das câmaras
    const big = rooms.filter((o) => o.kind === 'room');
    const L0 = big.filter((o) => o.level === 0), L2 = big.filter((o) => o.level === 2);
    // nascimento das formigas: câmara espaçosa do andar de baixo (cabem
    // espalhadas, sem nascer grudadas umas nas outras)
    this.spawnRoom = L0.slice().sort((a, b) => (b.r + R() * 0.8) - (a.r + R() * 0.8))[0];
    if (this.spawnRoom.r < 3.9) {
      this.spawnRoom.r = 3.9;
      this.carveRoom(this.spawnRoom, R);
    }
    const score = (o, p) => Math.hypot(o.x - p.x, o.z - p.z) + Math.abs(o.level - p.level) * 12;
    this.monsterRoom = big.filter((o) => o.level > 0).sort((a, b) => score(b, this.spawnRoom) - score(a, this.spawnRoom))[0];
    // saída principal: longe do nascimento e do monstro, com jitter da seed
    // (não é sempre a câmara mais distante: menos previsível entre partidas)
    this.exitRoom = L2.filter((o) => o !== this.monsterRoom)
      .sort((a, b) => (Math.min(score(b, this.spawnRoom), score(b, this.monsterRoom)) + R() * 14) - (Math.min(score(a, this.spawnRoom), score(a, this.monsterRoom)) + R() * 14))[0];
    this.spawnRoom.role = 'spawn';
    this.monsterRoom.role = 'monster';
    this.exitRoom.role = 'exit';
    // segunda saída: andar de cima, longe da primeira (com jitter)
    const ex2 = rooms
      .filter((o) => o.level === 2 && !o.role && o.kind !== 'balcony')
      .sort((a, b) => (d2(b, this.exitRoom) + R() * 12) - (d2(a, this.exitRoom) + R() * 12))[0];
    if (ex2) ex2.role = 'exit';
    this.exitRooms = [this.exitRoom, ex2].filter(Boolean);
    // ponto da saída fora do centro da câmara (varia por seed, dentro da sala)
    const offPoint = (o, maxOff) => {
      const a = R() * Math.PI * 2, d = R() * Math.min(maxOff, Math.max(0, o.r - 1.6));
      return { x: o.x + Math.cos(a) * d, y: o.f, z: o.z + Math.sin(a) * d, room: o };
    };
    this.exits = this.exitRooms.map((o) => offPoint(o, 1.4));
    this.exit = this.exits[0];
    // chaminés até a superfície
    for (const ex of this.exits) this.carveCaps(this.base, ex.x, ex.y + 1, ex.z, ex.x, TOP + 3, ex.z, 1.5, null, null);
    // escotilha: câmara dos andares de baixo/meio longe do começo, andar e
    // posição variam por seed (antes era quase sempre a mais distante)
    const hc = rooms.filter((o) => o.level < 2 && o.kind === 'room' && !o.role && o !== hall)
      .sort((a, b) => (d2(b, this.spawnRoom) + R() * 16) - (d2(a, this.spawnRoom) + R() * 16));
    const ho = hc[0] || this.spawnRoom;
    ho.role = ho.role || 'hatch';
    const hp = offPoint(ho, 1.2);
    this.hatch = { x: hp.x, y: ho.f, z: hp.z, room: ho };

    // câmaras marcantes
    hall.landmark = 'rainha';
    const free = big.filter((o) => !o.role && o !== hall);
    shuffle(free, R);
    ['fungo', 'agua', 'raizes', 'bercario', 'folhas', 'carcaca'].forEach((k, i) => free[i] && (free[i].landmark = k));
    this.landmarks = rooms.filter((o) => o.landmark);
    // câmaras de ovo (v1.7.0): 2 por andar, área aberta onde os ovos nascem
    // preferencialmente. São o ÚNICO beco permitido pela regra do Mateus —
    // todo o resto ganha segunda ligação logo abaixo.
    this.eggRooms = [];
    for (let L = 0; L < 3; L++) {
      let cand = big.filter((o) => o.level === L && !o.role && o !== hall && !o.eggRoom)
        .sort((a, b) => ((b.landmark === 'bercario') - (a.landmark === 'bercario')) || (R() - 0.5));
      if (cand.length < 2) cand = cand.concat(rooms.filter((o) => o.level === L && !o.role && o !== hall && o.kind !== 'balcony' && !o.eggRoom && !cand.includes(o)));
      for (const o of cand.slice(0, 2)) { o.eggRoom = true; this.eggRooms.push(o); }
    }
    this.closeRoomLoops(R);
    this.setupBiomes(); // biomas já aqui: loops de fuga são por região (v1.8.0)
    this.addLoops(rng(seed + 1800));
    this.addSolids(R);

    // garantir que tudo se liga (para o monstro, que é o maior)
    let lost = [];
    for (let round = 0; round < 24; round++) {
      this.finalize();
      this.buildNav();
      const start = this.nearestNode(this.spawnRoom.x, this.spawnRoom.f, this.spawnRoom.z, 'mon');
      if (!start) throw new Error('sem início');
      const reach = this.flood(start, true);
      const ok = (o) => this.roomNodes(o).some((n) => reach[n.i]);
      lost = rooms.filter((o) => !ok(o));
      if (!lost.length) break;
      const done = rooms.filter(ok);
      // escava TODAS as salas perdidas na mesma rodada (buildNav é caro:
      // uma por rodada custava dezenas de reconstruções no celular fraco)
      for (const o of lost) {
        let best = done.filter((p) => p.level === o.level).sort((a, b) => d2(a, o) - d2(b, o))[0];
        if (best) this.carveTunnel(o, best, R, true);
        else {
          const adj = done.filter((p) => Math.abs(p.level - o.level) === 1).sort((a, b) => d2(a, o) - d2(b, o));
          if (!adj.some((p) => this.tryRamp(o, p, R, true))) throw new Error('sem rampa');
        }
        done.push(o);
      }
    }
    if (lost.length) throw new Error('desconectado');
    // os grandes (louva-a-deus, sapo) também precisam chegar em todas as câmaras,
    // mas podem ficar de fora de alguns túneis
    // (antes desistia na primeira rampa que falhava: metade do mapa ficava fora do
    // alcance do sapo/louva, que via a formiga e não tinha caminho até ela)
    for (let round = 0; round < 24; round++) {
      this.monCls = 3;
      this.finalize();
      this.buildNav();
      const reach = this.flood(this.nearestNode(this.spawnRoom.x, this.spawnRoom.f, this.spawnRoom.z, 'mon', 6), true);
      const ok = (o) => this.roomNodes(o).some((n) => reach[n.i]);
      const far = rooms.filter((o) => !ok(o));
      if (!far.length) break;
      const done = rooms.filter(ok);
      let fixed = false;
      for (const o of far) {
        const best = done.filter((p) => p.level === o.level).sort((a, b) => d2(a, o) - d2(b, o))[0];
        if (best) { this.carveTunnel(o, best, R, true, 0.25); fixed = true; done.push(o); continue; }
        const adj = done.filter((p) => Math.abs(p.level - o.level) === 1).sort((a, b) => d2(a, o) - d2(b, o));
        if (adj.some((p) => this.tryRamp(o, p, R, true))) { fixed = true; done.push(o); }
      }
      if (!fixed) break;
    }
    this.monCls = 2;
    this.finalize();
    this.buildNav();
    // bolsões de grade sem saída (pontas de geometria) ganham ligação de volta
    this.closePocketLoops(R);

    // becos de geometria antes das frestas: selar depois invalidava
    // fresta/vertical pronta e a cota caia sem reposicao (v2.3.1)
    this.cleanupDeadEnds(R);
    // atalhos estreitos onde só formiga cabe (+ verticais só-de-formiga)
    this.makeShortcuts(R);
    const added = this.extraRamps(rooms, hall);
    if (this.openRooms(rooms, hall) + added) { this.finalize(); this.buildNav(); }
    this.repairRampFloors();
    // regra "sem beco" no mapa final: so poda de navegacao, sem selar
    // geometria nem remover passagem validada. repairRampFloors e a poda
    // podem desligar boca de fresta/vertical: revalidar forja os elos.
    this.cleanupDeadEnds(R, true);
    for (const sc of this.shortcuts || []) this.validateShortcut(sc);
    this.cleanupDeadEnds(R, true);
    for (const sc of this.shortcuts || []) this.validateShortcut(sc);
    this.repairLoopRings(R);
    // v2.4.3: fresta que ficou sem saída no mapa final sai da lista aqui
    // mesmo (sem selar: selo novo podia fechar câmara de ovo)
    const bad = (this.shortcuts || []).filter((sc) => !this.validateShortcut(sc));
    if (bad.length) {
      this.shortcuts = this.shortcuts.filter((sc) => !bad.includes(sc));
      this.finalize();
      this.buildNav();
      this.buildShortcutChains();
      this.cleanupDeadEnds(R, true);
      for (const sc of this.shortcuts) this.validateShortcut(sc);
    }
    // selo de fresta/rampa pode desconectar o monstro grande (cls=3) do
    // spawn DEPOIS do reparo inicial (6/12 seeds). Remendar no fim reabre
    // alcova/cria beco; em vez disso rejeita o mapa: o construtor tenta
    // seed+7919 (deterministico, online igual pra todos) (v2.4.6)
    const start3 = this.nodes.filter((n) => (n.sz ?? 0) >= 3 && !n.narrow).sort((a, b) => ((a.x-this.spawnRoom.x)**2+(a.z-this.spawnRoom.z)**2+((a.y-this.spawnRoom.f)*2)**2) - ((b.x-this.spawnRoom.x)**2+(b.z-this.spawnRoom.z)**2+((b.y-this.spawnRoom.f)*2)**2))[0];
    const seen3 = new Set(), stack3 = start3 ? [start3.i] : [];
    while (stack3.length) { const n = this.nodes[stack3.pop()]; if (!n || seen3.has(n.i) || (n.sz ?? 0) < 3 || n.narrow) continue; seen3.add(n.i); for (const j of n.nb) stack3.push(j); }
    if (!this.roomNodes(this.monsterRoom).some((n) => seen3.has(n.i))) throw new Error('cls3 desconectado');
    // ninguém pode nascer longe de tudo
    this.reach = this.flood(this.nearestNode(this.spawnRoom.x, this.spawnRoom.f, this.spawnRoom.z, 'mon'), true);
    this.makeSpawnPoints(R);
  }

  makeNoise() {
    const n = (this.noise = new Float32Array(CELLS)), s = this.seed;
    for (let iz = 0; iz < NZ; iz++)
      for (let iy = 0; iy < NY; iy++)
        for (let ix = 0; ix < NX; ix++) {
          const x = ix * H, y = iy * H, z = iz * H;
          n[iz * SZ + iy * SY + ix] = (noise3(x * 0.42, y * 0.42, z * 0.42, s) - 0.5) * 0.62 + (noise3(x * 1.1, y * 1.1, z * 1.1, s + 7) - 0.5) * 0.24;
        }
  }

  // cápsula de a até b (centros) com raio r; corta abaixo do chão (fa..fb) se dado
  carveCaps(arr, ax, ay, az, bx, by, bz, r, fa, fb) {
    const m = r + 1;
    const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - m) / H)), x1 = Math.min(NX - 1, Math.ceil((Math.max(ax, bx) + m) / H));
    const y0 = Math.max(0, Math.floor((Math.min(ay, by) - m) / H)), y1 = Math.min(NY - 1, Math.ceil((Math.max(ay, by) + m) / H));
    const z0 = Math.max(0, Math.floor((Math.min(az, bz) - m) / H)), z1 = Math.min(NZ - 1, Math.ceil((Math.max(az, bz) + m) / H));
    const vx = bx - ax, vy = by - ay, vz = bz - az, vv = vx * vx + vy * vy + vz * vz || 1e-9;
    for (let iz = z0; iz <= z1; iz++)
      for (let iy = y0; iy <= y1; iy++)
        for (let ix = x0; ix <= x1; ix++) {
          const px = ix * H - ax, py = iy * H - ay, pz = iz * H - az;
          let t = (px * vx + py * vy + pz * vz) / vv;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const dx = px - vx * t, dy = py - vy * t, dz = pz - vz * t;
          let d = r - Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (fa !== null) d = Math.min(d, iy * H - (fa + (fb - fa) * t));
          const i = iz * SZ + iy * SY + ix;
          if (d > arr[i]) arr[i] = d;
        }
  }

  carveEllipsoid(cx, cy, cz, rx, ry, f) {
    const x0 = Math.max(0, Math.floor((cx - rx - 1) / H)), x1 = Math.min(NX - 1, Math.ceil((cx + rx + 1) / H));
    const y0 = Math.max(0, Math.floor((cy - ry - 1) / H)), y1 = Math.min(NY - 1, Math.ceil((cy + ry + 1) / H));
    const z0 = Math.max(0, Math.floor((cz - rx - 1) / H)), z1 = Math.min(NZ - 1, Math.ceil((cz + rx + 1) / H));
    const mr = Math.min(rx, ry), arr = this.base;
    for (let iz = z0; iz <= z1; iz++)
      for (let iy = y0; iy <= y1; iy++)
        for (let ix = x0; ix <= x1; ix++) {
          const dx = (ix * H - cx) / rx, dy = (iy * H - cy) / ry, dz = (iz * H - cz) / rx;
          const d = Math.min((1 - Math.sqrt(dx * dx + dy * dy + dz * dz)) * mr, iy * H - f);
          const i = iz * SZ + iy * SY + ix;
          if (d > arr[i]) arr[i] = d;
        }
  }

  carveRoom(o, R) {
    const { x, z, r, h, f } = o;
    this.carveEllipsoid(x, f + h * 0.35, z, r, h * 0.65, f);
    const lobes = o.kind === 'junc' || o.kind === 'balcony' ? 1 : 3;
    for (let k = 0; k < lobes; k++) {
      const a = R() * Math.PI * 2, d = R() * r * 0.45;
      const rr = r * (0.55 + R() * 0.3), hh = h * (0.75 + R() * 0.25);
      this.carveEllipsoid(x + Math.cos(a) * d, f + hh * 0.35, z + Math.sin(a) * d, rr, hh * 0.65, f);
    }
  }

  // túnel curvo no mesmo andar (chão quase plano, com pequenas ondulações)
  carveTunnel(a, b, R, straight = false, extra = 0) {
    if (this.roomLinks && a.kind && b.kind) this.roomLinks.push({ a, b, kind: 'tunnel' });
    const len = d2(a, b);
    const px = -(b.z - a.z) / len, pz = (b.x - a.x) / len;
    const off = straight ? 0 : (R() - 0.5) * len * 0.5;
    const mx = clamp((a.x + b.x) / 2 + px * off, 5, SIZE - 5), mz = clamp((a.z + b.z) / 2 + pz * off, 5, SIZE - 5);
    const bump = straight ? 0 : (R() - 0.5) * 0.9;
    const pts = [];
    const steps = Math.ceil(len / 0.9);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, u = 1 - t;
      pts.push({
        x: u * u * a.x + 2 * u * t * mx + t * t * b.x,
        z: u * u * a.z + 2 * u * t * mz + t * t * b.z,
        f: a.f + (b.f - a.f) * t + Math.sin(t * Math.PI) * bump,
        r: TR + extra + Math.sin(t * 9 + len) * 0.15,
      });
    }
    this.carvePath(this.base, pts);
    const k = pts.length >> 1, m = pts[k], p0 = pts[Math.max(k - 1, 0)], p1 = pts[Math.min(k + 1, pts.length - 1)];
    const dl = Math.hypot(p1.x - p0.x, p1.z - p0.z) || 1;
    this.tunnelMids.push({ x: m.x, y: m.f, z: m.z, level: a.level, dx: (p1.x - p0.x) / dl, dz: (p1.z - p0.z) / dl, len });
  }

  carvePath(arr, pts, rad) {
    for (let k = 0; k < pts.length - 1; k++) {
      const p = pts[k], q = pts[k + 1], r = rad ?? ((p.r ?? TR) + (q.r ?? TR)) / 2;
      this.carveCaps(arr, p.x, p.f + r * 0.65, p.z, q.x, q.f + r * 0.65, q.z, r, p.f, q.f);
    }
  }

  // aberto na base (túnel/câmara), sem contar fresta nem selo
  openBase(x, y, z) {
    const ix = Math.round(x / H), iy = Math.round(y / H), iz = Math.round(z / H);
    if (ix < 1 || iy < 1 || iz < 1 || ix > NX - 2 || iy > NY - 2 || iz > NZ - 2) return false;
    const i = iz * SZ + iy * SY + ix;
    return this.base[i] + this.noise[i] > 0.15;
  }

  // v2.4.2: câmaras e entroncamentos mais largos (mais espaço aberto pro
  // monstro), feito no fim: não pode encostar em fresta, loop nem rampa.
  openRooms(rooms, hall) {
    const keep = [];
    for (const sc of this.shortcuts || []) for (let i = 0; i < sc.pts.length; i += 2) keep.push({ x: sc.pts[i].x, f: sc.pts[i].f, z: sc.pts[i].z, r: 0.9 });
    for (const pts of this.sealedShortcuts || []) for (let i = 0; i < pts.length; i += 2) keep.push({ x: pts[i].x, f: pts[i].f, z: pts[i].z, r: 0.9 });
    for (const l of this.loops || []) keep.push({ x: l.x, f: l.y, z: l.z, r: 3.7 });
    let n = 0;
    for (const o of rooms) {
      if (o === hall || o.kind === 'balcony') continue;
      const nr = o.kind === 'junc' ? 2.7 : o.r * 1.3;
      const near = (q, rr) => q.f > o.f - 1.2 && q.f < o.f + o.h + 1 && Math.hypot(q.x - o.x, q.z - o.z) < nr + rr + 0.5;
      if (keep.some((q) => near(q, q.r))) continue;
      if (this.ramps.some((rp) => rp.a !== o && rp.b !== o && rp.pts.some((q) => near(q, q.r)))) continue;
      this.carveEllipsoid(o.x, o.f + o.h * 0.35, o.z, nr, o.h * 0.65, o.f);
      n++;
    }
    return n;
  }

  // v2.4.2: o monstro precisa de mobilidade — segunda passada de rampas,
  // com RNG próprio (o resto do mapa sai igual ao de antes) e pontas também
  // no meio dos túneis longos. Leva o total de ~5 para ~10 por mapa.
  extraRamps(rooms, hall, early = false) {
    let st = (this.seed ^ (early ? 0x27d4eb2f : 0x5bd1e995)) >>> 0, added = 0;
    const goal = early ? EARLY_RAMP_GOAL : RAMP_GOAL;
    const ropts = early ? { slope: 0.5 } : { slope: 0.55, merge: true };
    // depois das frestas: rampa nova não pode encostar em fresta/vertical/bolso/loop
    const keep = [];
    for (const sc of this.shortcuts || []) for (let i = 0; i < sc.pts.length; i += 2) keep.push(sc.pts[i]);
    for (const pts of this.sealedShortcuts || []) for (let i = 0; i < pts.length; i += 2) keep.push(pts[i]);
    for (const l of this.loops || []) keep.push({ x: l.x, f: l.y, z: l.z, r: 3.7 });
    const avoid = (p) => keep.some((q) => Math.abs((q.f ?? q.y) - p.f) < 2.2 && Math.hypot(q.x - p.x, q.z - p.z) < p.r + (q.r || 0.8) + 0.4);
    const RX = () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296; };
    for (let L = 0; L < 2; L++) {
      const mids = (lv) => this.tunnelMids.filter((t) => t.level === lv && t.len > 7)
        .map((t) => ({ kind: 'tmid', level: lv, f: LEVELS[lv], x: t.x, z: t.z, r: 1.3 }));
      const A = rooms.filter((o) => o.level === L && o.kind !== 'balcony').concat(mids(L));
      const B = rooms.filter((o) => o.level === L + 1 && o.kind !== 'balcony').concat(mids(L + 1));
      const pairs = [];
      for (const a of A) for (const b of B) {
        const d = d2(a, b);
        if (d < 8.5 || d > 38) continue;
        pairs.push({ a, b, d, score: RX() * 9 - Math.abs(d - 20) * 0.2 + (a === hall ? 2.5 : 0) });
      }
      pairs.sort((p, q) => q.score - p.score);
      const count = () => this.ramps.filter((r) => Math.min(r.a.level, r.b.level) === L).length;
      let n = count();
      for (const spacing of [6, 4, 2.5]) {
        for (const p of pairs) {
          if (n >= goal) break;
          if (this.ramps.some((r) => (r.a === p.a && r.b === p.b) || (r.a === p.b && r.b === p.a))) continue;
          for (let t = 0; t < 6; t++) {
            const off = (RX() - 0.5) * p.d * (t < 3 ? 0.7 : 1.2); // curva mais aberta alonga rampa curta
            if (this.tryRamp(p.a, p.b, RX, false, { off, spacing, avoid, ...ropts })) { n++; added++; break; }
          }
        }
        if (n >= goal) break;
      }
    }
    return added;
  }

  // laje de 1 m sob o piso da rampa onde ela passa por cima de outro túnel
  bridgeSlab(pts) {
    const arr = this.base;
    for (const p of pts) {
      if (!p.bridge) continue;
      const rr = p.r + 0.4;
      const x0 = Math.max(0, Math.floor((p.x - rr) / H)), x1 = Math.min(NX - 1, Math.ceil((p.x + rr) / H));
      const z0 = Math.max(0, Math.floor((p.z - rr) / H)), z1 = Math.min(NZ - 1, Math.ceil((p.z + rr) / H));
      const y0 = Math.max(0, Math.floor((p.f - 1.1) / H)), y1 = Math.min(NY - 1, Math.floor((p.f - 0.01) / H));
      for (let iz = z0; iz <= z1; iz++)
        for (let ix = x0; ix <= x1; ix++) {
          if (Math.hypot(ix * H - p.x, iz * H - p.z) > rr) continue;
          for (let iy = y0; iy <= y1; iy++) {
            const i = iz * SZ + iy * SY + ix, v = iy * H - p.f;
            if (v < arr[i]) arr[i] = v;
          }
        }
    }
  }

  tryRamp(a, b, R, force = false, opts = {}) {
    if (!a || !b || a === b) return false;
    const dxz = d2(a, b);
    if (dxz < 8.5 || dxz > 38) return false;
    const len = dxz;
    const px = -(b.z - a.z) / len, pz = (b.x - a.x) / len;
    let off = opts.off ?? (R() - 0.5) * len * 0.7;
    const mx = clamp((a.x + b.x) / 2 + px * off, 5, SIZE - 5), mz = clamp((a.z + b.z) / 2 + pz * off, 5, SIZE - 5);
    const pts = [];
    const steps = Math.ceil(len * 1.5 / 0.8);
    let plen = 0;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, u = 1 - t;
      // boca alargada nas pontas: entrar na rampa fora do centro não pode travar
      const flare = Math.max(0, 1 - Math.min(t, 1 - t) / 0.18) * 0.45;
      const p = { x: u * u * a.x + 2 * u * t * mx + t * t * b.x, z: u * u * a.z + 2 * u * t * mz + t * t * b.z, r: TR + 0.25 + flare };
      if (pts.length) plen += d2(p, pts[pts.length - 1]);
      pts.push(p);
    }
    // altura: plana até sair das câmaras, subida constante no meio
    const s0 = a.r * 0.95 + 0.8, s1 = plen - (b.r * 0.95 + 0.8), run = s1 - s0;
    if (run < 4 || Math.abs(b.f - a.f) / run > (opts.slope ?? 0.42)) return false;
    let acc = 0;
    for (let s = 0; s < pts.length; s++) {
      if (s) acc += d2(pts[s], pts[s - 1]);
      const t = clamp((acc - s0) / run, 0, 1);
      pts[s].f = a.f + (b.f - a.f) * t;
    }
    // v2.4.8: rejeições baratas primeiro (só reordena; o resultado é o mesmo)
    if (!force && this.ramps.some((r) => d2(r.mid, pts[pts.length >> 1]) < (opts.spacing ?? 7))) return false;
    {
      // terra firme no meio (não furar outro túnel), tolerando encostar de
      // leve: a regra antiga rejeitava quase toda rampa e sobrava 1 por par.
      // Vazio sob o piso (centro e laterais) = buraco: o monstro grande cai
      // no túnel de baixo no meio da descida — vale até para rampa forçada.
      let open = 0;
      for (let s = Math.floor(pts.length * 0.22); s < pts.length * 0.78; s++) {
        const p = pts[s], v = this.baseAt(p.x, p.f + 1, p.z);
        // merge (2ª passada): pode atravessar espaço aberto desde que tenha chão por baixo
        if (!opts.merge && v > 0.35) return false;
        if (!opts.merge && v > -1.6 && ++open > 2) return false;
        const q = pts[Math.min(s + 1, pts.length - 1)];
        const dl = Math.hypot(q.x - p.x, q.z - p.z) || 1;
        const nx = -(q.z - p.z) / dl, nz = (q.x - p.x) / dl;
        for (const side of [0, 1, -1])
          if (this.baseAt(p.x + nx * side, p.f - 0.8, p.z + nz * side) > -0.8) {
            // ponte (2ª passada): túnel de baixo fundo o bastante ganha laje sob a rampa
            // ou, rente ao chão de baixo, a rampa só desemboca no túnel (degrau baixo)
            const lift = p.f - Math.min(a.f, b.f);
            if (opts.merge && (lift >= 3.2 || lift <= 0.9)) { if (lift >= 3.2) p.bridge = true; continue; }
            return false;
          }
      }
      if (opts.avoid && pts.some(opts.avoid)) return false;
      // merge: não cruzar o meio de outra rampa (o piso inclinado de uma corta o da outra)
      if (opts.merge && this.ramps.some((r) => r.pts.some((q, i) => i > r.pts.length * 0.15 && i < r.pts.length * 0.85
        && pts.some((p, j) => j > pts.length * 0.12 && j < pts.length * 0.88 && Math.abs(q.f - p.f) < 3.5 && Math.hypot(q.x - p.x, q.z - p.z) < q.r + p.r + 0.6)))) return false;
    }
    this.carvePath(this.base, pts);
    if (opts.merge) this.bridgeSlab(pts);
    const m = pts[pts.length >> 1];
    this.ramps.push({ mid: { x: m.x, y: m.f, z: m.z }, a, b, pts });
    if (this.roomLinks && a.kind !== 'tmid' && b.kind !== 'tmid') this.roomLinks.push({ a, b, kind: 'ramp' });
    return true;
  }

  // grau de cada área no grafo físico (ligações únicas entre áreas)
  roomDegrees() {
    const deg = new Map(this.rooms.map((o) => [o, 0]));
    const seen = new Set();
    for (const { a, b } of this.roomLinks || []) {
      const key = [this.rooms.indexOf(a), this.rooms.indexOf(b)].sort((x, y) => x - y).join('-');
      if (seen.has(key)) continue;
      seen.add(key);
      deg.set(a, (deg.get(a) || 0) + 1);
      deg.set(b, (deg.get(b) || 0) + 1);
    }
    return deg;
  }

  // v1.7.0, regra do Mateus: NÃO pode ter espaço sem saída — só câmara de
  // ovo pode ser beco (área aberta no final). Toda área (câmara, entronca-
  // mento, sacada, spawn, rainha/salão, saídas, escotilha, monstro) ganha
  // pelo menos 2 ligações físicas: todo caminho leva a outro caminho.
  closeRoomLoops(R) {
    const linked = (a, b) => (this.roomLinks || []).some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
    const failed = new Set();
    for (let guard = 0; guard < 80; guard++) {
      const deg = this.roomDegrees();
      const dead = this.rooms.filter((o) => !o.eggRoom && (deg.get(o) || 0) < 2 && !failed.has(o));
      if (!dead.length) return;
      const o = dead[0];
      const cands = this.rooms.filter((p) => p !== o && !linked(o, p))
        .sort((p, q) => {
          const score = (x) => (x.level === o.level ? 0 : Math.abs(x.level - o.level) === 1 ? 14 : 60) + d2(o, x) + R() * 3;
          return score(p) - score(q);
        });
      let done = false;
      for (const p of cands) {
        if (p.level === o.level) {
          // sacada não pode furar o salão: o miolo do túnel contorna por fora
          // (a ponta da sacada já nasce na borda do salão, não conta)
          if ((o.kind === 'balcony' || p.kind === 'balcony') &&
            [0.2, 0.35, 0.5, 0.65, 0.8].some((t) => Math.hypot(o.x + (p.x - o.x) * t - this.hall.x, o.z + (p.z - o.z) * t - this.hall.z) < this.hall.r + 0.7)) continue;
          this.carveTunnel(o, p, R, d2(o, p) > 24);
          done = true;
          break;
        }
        if (Math.abs(p.level - o.level) === 1 && this.tryRamp(o, p, R, false, { spacing: 3.5 })) { done = true; break; }
      }
      if (!done && o.kind === 'balcony') {
        // sacada cercada pelo salão: desce uma vertical estreita até o
        // chão do salão (formiga sobe/desce; monstro pode pular de volta)
        const hall = this.hall;
        const dx = hall.x - o.x, dz = hall.z - o.z, l = Math.hypot(dx, dz) || 1;
        const tx = o.x + (dx / l) * 3.2, tz = o.z + (dz / l) * 3.2;
        const pts = [], steps = 16;
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          pts.push({ x: o.x + (tx - o.x) * t, z: o.z + (tz - o.z) * t, f: o.f + (hall.f - o.f) * t - 0.05, r: CRACK_R + 0.25 * Math.max(0, 1 - Math.min(t, 1 - t) / 0.25) });
        }
        this.carvePath(this.narrowBase, pts);
        this.roomLinks.push({ a: o, b: hall, kind: 'antVertical' });
        done = true;
      }
      if (!done) failed.add(o); // tenta a próxima área; não trava a geração
    }
  }

  // ramos sem saída de um grafo de nós: poda de folhas iterativa — o que
  // sobra podado é caminho que só tem entrada (beco). Clusters ligados.
  deadEndBranches(pred) {
    const nodes = this.nodes.filter(pred);
    const set = new Set(nodes.map((n) => n.i));
    const deg = new Map(nodes.map((n) => [n.i, n.nb.filter((j) => set.has(j)).length]));
    const queue = nodes.filter((n) => deg.get(n.i) <= 1).map((n) => n.i);
    const removed = new Set();
    while (queue.length) {
      const i = queue.pop();
      if (removed.has(i)) continue;
      removed.add(i);
      for (const j of this.nodes[i].nb)
        if (set.has(j) && !removed.has(j)) {
          deg.set(j, deg.get(j) - 1);
          if (deg.get(j) <= 1) queue.push(j);
        }
    }
    const seen = new Set(), clusters = [];
    for (const i of removed) {
      if (seen.has(i)) continue;
      const st = [i], c = [];
      seen.add(i);
      while (st.length) {
        const n = this.nodes[st.pop()];
        c.push(n);
        for (const j of n.nb) if (removed.has(j) && !seen.has(j)) { seen.add(j); st.push(j); }
      }
      clusters.push(c);
    }
    return { clusters, core: set.size ? new Set([...set].filter((i) => !removed.has(i))) : new Set() };
  }

  // nó isento da regra: dentro de câmara de ovo (beco permitido) ou na
  // chaminé de saída (destino: a superfície)
  deadEndExempt(n) {
    if (n.y > LEVELS[2] + 1.2) return true;
    return (this.eggRooms || []).some((o) => Math.abs(n.y - o.f) < 1.6 && Math.hypot(n.x - o.x, n.z - o.z) < o.r + 0.6);
  }

  // relatório testável de becos: áreas com <2 ligações (fora ovo) + ramos
  // podados nos grafos da formiga e do monstro grande (fora ovo/chaminé)
  deadEndReport() {
    const deg = this.roomDegrees();
    const rooms = this.rooms.filter((o) => !o.eggRoom && (deg.get(o) || 0) < 2);
    // beco = ramo ALCANÇÁVEL a partir do núcleo (ligado a ele) cuja ponta
    // não é câmara de ovo/chaminé. Nó isolado de grade (sem vizinho) não é
    // caminho nem espaço: é artefato de amostragem dentro da rocha/fresta,
    // removido da navegação em pruneIsolatedNodes().
    const branch = (pred) => {
      const { clusters, core } = this.deadEndBranches(pred);
      const set = new Set(this.nodes.filter(pred).map((n) => n.i));
      return clusters.filter((c) => {
        if (!c.some((n) => n.nb.some((j) => core.has(j)))) return false;
        const tips = c.filter((n) => n.nb.filter((j) => set.has(j)).length <= 1);
        return !tips.length || !tips.every((n) => this.deadEndExempt(n));
      });
    };
    return {
      rooms,
      ant: branch((n) => n.ant),
      monster: branch((n) => (n.sz ?? 0) >= 3 && !n.narrow),
    };
  }

  // remove nós de grade sem nenhum vizinho (artefatos dentro da rocha)
  pruneIsolatedNodes() {
    this.pruneNodes(new Set(this.nodes.filter((n) => n.nb.length === 0).map((n) => n.i)));
  }

  pruneNodes(drop) {
    if (!drop.size) return;
    const keep = this.nodes.filter((n) => !drop.has(n.i));
    const remap = new Map(keep.map((n, i) => [n.i, i]));
    for (const n of keep) {
      n.nb = n.nb.filter((j) => remap.has(j)).map((j) => remap.get(j));
      n.i = remap.get(n.i);
    }
    this.nodes = keep;
    this.cols = Array.from({ length: SIZE * SIZE }, () => []);
    for (const n of keep) this.cols[n.cz * SIZE + n.cx].push(n);
    for (const sc of this.shortcuts || []) if (sc.chain) sc.chain = sc.chain.filter((i) => remap.has(i)).map((i) => remap.get(i));
  }

  // sela a fresta inválida INTEIRA (v2.3.20: selar só o meio deixava as
  // bocas como alcova fechada)
  sealShortcut(pts) {
    for (let i = 0; i < pts.length - 1; i += 3) {
      const a = pts[i], b = pts[Math.min(i + 3, pts.length - 1)];
      this.solids.push({ ax: a.x, ay: a.f + 0.35, az: a.z, bx: b.x, by: b.f + 0.35, bz: b.z, r: 0.62, kind: 'seal', mouth: i < 3 || i > pts.length - 7 });
    }
    (this.sealedShortcuts ||= []).push(pts);
  }

  // v2.3.21: selo de fresta inválida atravessando o anel de um loop de
  // fuga fechava o anel (v180_loops seed 123: 4/8). No fim da geração,
  // tira só os selos que invadem o anel: o pedaço dentro do anel já é
  // área aberta do loop e o resto da fresta segue selado. Fazer isso
  // durante a geração mudava a validação em cascata (v170 perdia
  // verticais na seed 123).
  repairLoopRings(R) {
    const intrudes = (s) => (this.loops || []).some((l) => {
      if (Math.abs(l.y - (s.ay - 0.35)) > 2.5 && Math.abs(l.y - (s.by - 0.35)) > 2.5) return false;
      const vx = s.bx - s.ax, vz = s.bz - s.az, vv = vx * vx + vz * vz || 1e-9;
      let t = ((l.x - s.ax) * vx + (l.z - s.az) * vz) / vv;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      return Math.hypot(l.x - (s.ax + vx * t), l.z - (s.az + vz * t)) <= 3.3;
    });
    // v2.4.3: selo inteiro dentro de câmara também sai (deixava um tronco de
    // terra no meio da sala; seed 123: câmara de ovo isolada)
    const inRoom = (x, y, z) => this.rooms.some((o) => o.kind !== 'balcony' && Math.abs(y - 0.35 - o.f) < 1.5 && Math.hypot(x - o.x, z - o.z) < o.r - 0.4);
    const inside = (s) => inRoom(s.ax, s.ay, s.az) && inRoom(s.bx, s.by, s.bz);
    // v2.4.3: selo de fresta que passava por dentro de túnel aberto fechava o
    // túnel (seed 42: câmara de ovo isolada). Túnel = aberto na base, sem a fresta
    const open = (x, y, z) => {
      const ix = Math.round(x / H), iy = Math.round(y / H), iz = Math.round(z / H);
      if (ix < 1 || iy < 1 || iz < 1 || ix > NX - 2 || iy > NY - 2 || iz > NZ - 2) return false;
      const i = iz * SZ + iy * SY + ix;
      return this.base[i] + this.noise[i] > 0.15;
    };
    const inTunnel = (s) => open(s.ax, s.ay, s.az) && open(s.bx, s.by, s.bz);
    const before = this.solids.length;
    this.solids = this.solids.filter((s) => s.kind !== 'seal' || !(intrudes(s) || inside(s) || inTunnel(s)));
    if (this.solids.length === before) return;
    this.finalize();
    this.buildNav();
    this.buildShortcutChains();
    this.cleanupDeadEnds(R, true);
    for (const sc of this.shortcuts || []) this.validateShortcut(sc);
  }

  // fechamento final de becos depois das frestas/verticais: bolsão pequeno
  // de geometria é selado (deixa de ser espaço), ramo grande ganha ligação
  // de volta. Revalida as passagens estreitas após cada rodada.
  cleanupDeadEnds(R, pruneOnly = false) {
    const sealedEver = new Set();
    for (let round = 0; round < 24; round++) { // v1.8.0: mais bolsões (pilares) p/ selar
      const rep = this.deadEndReport();
      const clusters = [
        ...rep.monster.map((c) => ({ c, monster: true })),
        ...rep.ant.map((c) => ({ c, monster: false })),
      ];
      if (!clusters.length) break;
      // bolsao pequeno: poda os nos da navegacao (alcova de grade, nao e
      // caminho), mas so depois da geometria: finalize+buildNav ressuscita
      // no podado. Ramo grande (>=6) ganha ligacao de volta.
      const geometry = pruneOnly ? [] : clusters.filter(({ c }) => c.length >= 6 || !c.some((n) => !n.chain));
      if (!geometry.length) {
        const prune = new Set(clusters.flatMap(({ c }) => c.filter((n) => !n.chain).map((n) => n.i)));
        if (!prune.size) break;
        this.pruneNodes(prune);
        continue;
      }
      const sealed = new Set();
      const prune = new Set();
      for (const { c, monster } of geometry) {
        const tip = c[c.length - 1];
        const key = Math.round(tip.x) + ':' + Math.round(tip.y) + ':' + Math.round(tip.z);
        if (sealed.has(key)) continue;
        // selo nao fechou o bolsao (no de grade sobrevive): poda a alcova
        if (sealedEver.has(key) && c.length < 6 && c.some((n) => !n.chain)) {
          for (const n of c) if (!n.chain) prune.add(n.i);
          continue;
        }
        sealed.add(key); sealedEver.add(key);
        if (c.length >= 6) {
          // ramo de verdade: liga a ponta de volta ao núcleo
          const pred = monster ? (n) => (n.sz ?? 0) >= 3 && !n.narrow : (n) => n.ant;
          const { core } = this.deadEndBranches(pred);
          const target = [...core].map((i) => this.nodes[i])
            .filter((m) => Math.abs(m.y - tip.y) < 1.3)
            .sort((p, q) => Math.hypot(p.x - tip.x, p.z - tip.z) - Math.hypot(q.x - tip.x, q.z - tip.z))
            .find((m) => Math.hypot(m.x - tip.x, m.z - tip.z) > 2.6);
          if (target) { this.carvePocketLoop(tip, target, monster, R); continue; }
        }
        const r = monster ? 0.55 : 0.38;
        this.solids.push({ ax: tip.x, ay: tip.y + 0.35, az: tip.z, bx: tip.x, by: tip.y + 0.35, bz: tip.z, r, kind: 'seal' });
      }
      if (prune.size && sealed.size === 0) {
        this.pruneNodes(prune);
        continue;
      }
      this.finalize();
      this.buildNav();
      this.buildShortcutChains();
      const invalid = (this.shortcuts || []).filter((sc) => !this.validateShortcut(sc));
      if (invalid.length) {
        for (const sc of invalid) {
          this.sealShortcut(sc.pts);
        }
        this.shortcuts = this.shortcuts.filter((sc) => !invalid.includes(sc));
        this.finalize();
        this.buildNav();
        this.buildShortcutChains();
      }
    }
    this.pruneIsolatedNodes();
  }

  // túneis/frestas escavados depois das rampas podem furar o piso delas;
  // preenche uma laje fina sob cada rampa (sem bloquear outra rampa/fresta
  // que cruze) para o monstro grande não cair no andar de baixo descendo
  repairRampFloors() {
    const others = [
      ...(this.ramps || []).flatMap((r, ri) => r.pts.map((p) => ({ ...p, ri }))),
      ...(this.shortcuts || []).flatMap((sc) => sc.pts.filter((_, i) => i % 2 === 0).map((p) => ({ ...p, ri: -1 }))),
    ];
    (this.ramps || []).forEach((r, ri) => {
      for (const p of r.pts) {
        const x0 = Math.max(0, Math.floor((p.x - 1.5) / H)), x1 = Math.min(NX - 1, Math.ceil((p.x + 1.5) / H));
        const z0 = Math.max(0, Math.floor((p.z - 1.5) / H)), z1 = Math.min(NZ - 1, Math.ceil((p.z + 1.5) / H));
        const y0 = Math.max(0, Math.floor((p.f - 0.75) / H)), y1 = Math.min(NY - 1, Math.ceil((p.f - 0.1) / H));
        for (let iz = z0; iz <= z1; iz++)
          for (let iy = y0; iy <= y1; iy++)
            for (let ix = x0; ix <= x1; ix++) {
              const x = ix * H, y = iy * H, z = iz * H;
              if (Math.hypot(x - p.x, z - p.z) > 1.45) continue;
              // não invadir o interior da própria rampa no trecho inclinado
              if (r.pts.some((q) => y > q.f - 0.15 && (q.x - x) ** 2 + (q.z - z) ** 2 < 2.1)) continue;
              if (others.some((q) => q.ri !== ri && Math.abs(q.f - y) < 1.8 && (q.x - x) ** 2 + (q.z - z) ** 2 < 4.84)) continue;
              const i = iz * SZ + iy * SY + ix;
              const v = y - p.f - 0.3;
              if (v < this.base[i]) this.base[i] = v;
            }
      }
    });
    this.finalize();
    this.buildNav();
    this.buildShortcutChains();
  }

  carvePocketLoop(tip, target, monster, R) {
    const dxz = Math.hypot(target.x - tip.x, target.z - tip.z) || 1;
    const px = -(target.z - tip.z) / dxz, pz = (target.x - tip.x) / dxz;
    const off = (R() - 0.5) * Math.min(2.4, dxz * 0.35);
    const pts = [], steps = Math.max(4, Math.ceil(dxz / 0.7));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, o = Math.sin(t * Math.PI) * off;
      const end = Math.min(t, 1 - t);
      pts.push({
        x: tip.x + (target.x - tip.x) * t + px * o,
        z: tip.z + (target.z - tip.z) * t + pz * o,
        f: tip.y + (target.y - tip.y) * t - 0.03,
        r: monster ? TR + 0.05 : CRACK_R + 0.3 * Math.max(0, 1 - end / 0.25),
      });
    }
    this.carvePath(monster ? this.base : this.narrowBase, pts);
  }

  // bolsões de geometria (pontas onde a grade termina em nada) ganham uma
  // ligação de volta ao núcleo: normal se o monstro grande entra neles,
  // estreita só-formiga se só a formiga entra. Poucas rodadas, custo baixo.
  closePocketLoops(R) {
    const carveLoop = (tip, target, monster) => {
      const dxz = Math.hypot(target.x - tip.x, target.z - tip.z) || 1;
      const px = -(target.z - tip.z) / dxz, pz = (target.x - tip.x) / dxz;
      const off = (R() - 0.5) * Math.min(2.4, dxz * 0.35);
      const pts = [], steps = Math.max(4, Math.ceil(dxz / 0.7));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps, o = Math.sin(t * Math.PI) * off;
        const end = Math.min(t, 1 - t);
        pts.push({
          x: tip.x + (target.x - tip.x) * t + px * o,
          z: tip.z + (target.z - tip.z) * t + pz * o,
          f: tip.y + (target.y - tip.y) * t - 0.03,
          r: monster ? TR + 0.05 : CRACK_R + 0.3 * Math.max(0, 1 - end / 0.25),
        });
      }
      this.carvePath(monster ? this.base : this.narrowBase, pts);
    };
    for (let round = 0; round < 3; round++) {
      let carved = 0;
      for (const monster of [true, false]) {
        const pred = monster ? (n) => (n.sz ?? 0) >= 3 && !n.narrow : (n) => n.ant;
        const { clusters, core } = this.deadEndBranches(pred);
        for (const c of clusters) {
          if (c.some((n) => this.deadEndExempt(n))) continue;
          // ponta = nó do ramo mais longe do núcleo
          const coreNodes = [...core].map((i) => this.nodes[i]);
          if (!coreNodes.length) continue;
          let tip = c[0], tipD = -1;
          for (const n of c) {
            const d = Math.min(...coreNodes.map((m) => Math.hypot(m.x - n.x, m.z - n.z)));
            if (d > tipD) { tipD = d; tip = n; }
          }
          const targets = coreNodes
            .filter((m) => Math.abs(m.y - tip.y) < 1.3)
            .map((m) => ({ m, d: Math.hypot(m.x - tip.x, m.z - tip.z) }))
            .filter(({ d }) => d > 2.6 && d < 11)
            .sort((p, q) => p.d - q.d);
          for (const { m: target } of targets.slice(0, 14)) {
            // não furar sólido (rainha/pilar/raiz/casca) nem atravessar vazio
            if ((this.solids || []).some((s) => segDist3((tip.x + target.x) / 2, (tip.y + target.y) / 2 + 0.4, (tip.z + target.z) / 2, s) < s.r + 1.2)) continue;
            let open = 0;
            for (let k = 1; k < 8; k++) {
              const t = k / 8;
              if (this.baseAt(tip.x + (target.x - tip.x) * t, tip.y + (target.y - tip.y) * t + 0.6, tip.z + (target.z - tip.z) * t) > 0.4) open++;
            }
            if (open > 2) continue;
            carveLoop(tip, target, monster);
            carved++;
            break;
          }
        }
        if (carved) { this.finalize(); this.buildNav(); }
      }
      if (!carved) return;
    }
  }

  // v1.8.0 (Pacote 1): loops de fuga — pilar de terra/raiz contornável em
  // área de circulação alargada, 2 por bioma. O anel ao redor do pilar é
  // largo para a formiga (raio 0,28) e apertado para o monstro grande
  // (raio 0,5, giro mais aberto): jogando bem, ela ganha ~1 s por volta;
  // vespa/grilo (rápidos) quebram o loop na velocidade, sapo/escorpião
  // (lentos) sofrem. Cada loop ganha 1 ponto de torrão no teto (paleta) e
  // o mapa expõe wallSpots (passagens estreitas onde tapar túnel).
  addLoops(R) {
    this.loops = [];
    this.clods = [];
    const cands = [];
    for (const o of this.rooms) {
      if (o.kind === 'balcony' || o === this.hall || o.role || o.eggRoom) continue;
      cands.push({ x: o.x, y: o.f, z: o.z, level: o.level, room: o, score: o.kind === 'room' ? 2 : 0 });
    }
    for (const t of this.tunnelMids) {
      if (t.len < 10) continue;
      cands.push({ x: t.x, y: t.y, z: t.z, level: t.level, score: -3 }); // túnel só se faltar câmara no bioma
    }
    for (let biome = 0; biome < (this.biomes?.length || 5); biome++) {
      const pool = cands
        .filter((c) => this.biomeAt(c.x, c.y, c.z, { a: 0, b: 0, t: 1 }).a === biome)
        .sort((a, b) => (b.score + R() * 1.5) - (a.score + R() * 1.5));
      let placed = 0;
      for (const spacing of [11, 8, 5.5, 0]) {
        for (const c of pool) {
          if (placed >= 2) break;
          if (this.loops.some((l) => Math.hypot(l.x - c.x, l.z - c.z) < spacing && Math.abs(l.y - c.y) < 3)) continue;
          // longe das bocas de rampa: pilar não pode travar a descida
          if ((this.ramps || []).some((r) => r.pts.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < 5.5 && Math.abs(q.f - c.y) < 3))) continue;
          const f = c.y, ringR = 3.7, pillarR = 1.15;
          this.carveEllipsoid(c.x, f + 1.1, c.z, ringR, 2.2, f); // anel garantido mesmo em câmara irregular
          this.solids.push({
            ax: c.x, ay: f - 1, az: c.z,
            bx: c.x + (R() - 0.5) * 0.8, by: f + 3.6, bz: c.z + (R() - 0.5) * 0.8,
            r: pillarR, kind: 'loop',
          });
          const loop = { x: c.x, y: f, z: c.z, level: c.level, biome, ringR, pillarR };
          this.loops.push(loop);
          const a = R() * Math.PI * 2;
          this.clods.push({
            x: c.x + Math.cos(a) * 2.25, y: f, z: c.z + Math.sin(a) * 2.25,
            level: c.level, biome, loop,
          });
          placed++;
        }
        if (placed >= 2) break;
      }
    }
    // pontos de parede de terra: meios de túnel compridos, espalhados
    this.wallSpots = [];
    const mids = this.tunnelMids.filter((t) => t.len > 8).sort(() => R() - 0.5);
    for (const t of mids) {
      if (this.wallSpots.length >= 14) break;
      if (this.wallSpots.some((s) => Math.hypot(s.x - t.x, s.z - t.z) < 8 && Math.abs(s.y - t.y) < 3)) continue;
      if (this.loops.some((l) => Math.hypot(l.x - t.x, l.z - t.z) < 5 && Math.abs(l.y - t.y) < 3)) continue;
      if ((this.ramps || []).some((r) => r.pts.some((q) => Math.hypot(q.x - t.x, q.z - t.z) < 4.5 && Math.abs(q.f - t.y) < 3))) continue; // parede não sela boca de rampa
      this.wallSpots.push({ x: t.x, y: t.y, z: t.z, dx: t.dx, dz: t.dz, level: t.level });
    }
  }

  addSolids(R) {
    const add = (ax, ay, az, bx, by, bz, r, kind) => this.solids.push({ ax, ay, az, bx, by, bz, r, kind });
    const hall = this.hall;
    // pilares no salão (bons para despistar)
    const pil = [];
    for (let t = 0; t < 60 && pil.length < 3; t++) {
      const a = R() * Math.PI * 2, d = hall.r * (0.25 + R() * 0.35);
      const x = hall.x + Math.cos(a) * d, z = hall.z + Math.sin(a) * d;
      if (pil.some((p) => Math.hypot(p.x - x, p.z - z) < 4)) continue;
      pil.push({ x, z });
      add(x, hall.f - 1, z, x + (R() - 0.5) * 1.5, hall.f + hall.h + 2, z + (R() - 0.5) * 1.5, 0.65 + R() * 0.3, 'pillar');
    }
    // rainha deitada no canto do salão
    {
      let best = null;
      for (let t = 0; t < 24; t++) {
        const a = (t / 24) * Math.PI * 2;
        const x = hall.x + Math.cos(a) * hall.r * 0.55, z = hall.z + Math.sin(a) * hall.r * 0.55;
        const s = Math.min(...pil.map((p) => Math.hypot(p.x - x, p.z - z)), 99);
        if (!best || s > best.s) best = { s, x, z, a };
      }
      const yaw = best.a + Math.PI / 2;
      hall.queen = { x: best.x, z: best.z, yaw };
      const dx = -Math.sin(yaw) * 1.8, dz = -Math.cos(yaw) * 1.8;
      add(best.x - dx, hall.f + 0.9, best.z - dz, best.x + dx, hall.f + 0.9, best.z + dz, 1.05, 'queen');
    }
    for (const o of this.landmarks) {
      if (o.landmark === 'raizes') {
        // raízes grossas atravessando a câmara
        for (let k = 0; k < 3; k++) {
          const a = R() * Math.PI * 2, d = o.r * (0.2 + R() * 0.4);
          const x = o.x + Math.cos(a) * d, z = o.z + Math.sin(a) * d;
          const b = a + Math.PI * (0.6 + R() * 0.8);
          add(x, o.f + o.h + 1.5, z, x + Math.cos(b) * 2.5, o.f - 0.6, z + Math.sin(b) * 2.5, 0.38 + R() * 0.2, 'root');
        }
      }
      if (o.landmark === 'carcaca') {
        o.shell = { x: o.x, z: o.z, r: Math.min(1.5, o.r * 0.38) };
        add(o.x, o.f - 0.1, o.z, o.x, o.f - 0.1, o.z, o.shell.r, 'shell');
      }
    }
  }

  // campo final = túneis + ruído, menos sólidos; bordas fechadas
  finalize() {
    const F = (this.F = this.F || new Float32Array(CELLS));
    const b = this.base, nb = this.narrowBase, n = this.noise;
    for (let i = 0; i < CELLS; i++) {
      const v = b[i] + n[i];
      F[i] = v > nb[i] ? v : nb[i];
    }
    for (const s of this.solids) {
      const m = s.r + 1;
      const x0 = Math.max(0, Math.floor((Math.min(s.ax, s.bx) - m) / H)), x1 = Math.min(NX - 1, Math.ceil((Math.max(s.ax, s.bx) + m) / H));
      const y0 = Math.max(0, Math.floor((Math.min(s.ay, s.by) - m) / H)), y1 = Math.min(NY - 1, Math.ceil((Math.max(s.ay, s.by) + m) / H));
      const z0 = Math.max(0, Math.floor((Math.min(s.az, s.bz) - m) / H)), z1 = Math.min(NZ - 1, Math.ceil((Math.max(s.az, s.bz) + m) / H));
      const vx = s.bx - s.ax, vy = s.by - s.ay, vz = s.bz - s.az, vv = vx * vx + vy * vy + vz * vz || 1e-9;
      for (let iz = z0; iz <= z1; iz++)
        for (let iy = y0; iy <= y1; iy++)
          for (let ix = x0; ix <= x1; ix++) {
            const px = ix * H - s.ax, py = iy * H - s.ay, pz = iz * H - s.az;
            let t = (px * vx + py * vy + pz * vz) / vv;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const dx = px - vx * t, dy = py - vy * t, dz = pz - vz * t;
            const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - s.r;
            const i = iz * SZ + iy * SY + ix;
            if (d < F[i]) F[i] = d;
          }
    }
    for (let iz = 0; iz < NZ; iz++)
      for (let iy = 0; iy < NY; iy++)
        for (let ix = 0; ix < NX; ix++)
          if (ix === 0 || iz === 0 || iy === 0 || ix === NX - 1 || iz === NZ - 1) F[iz * SZ + iy * SY + ix] = -1;
  }

  // Frestas (só formiga) e tocas (formiga + monstro pequeno): rede de fuga
  // frequente e TODA conectada — é um formigueiro. Cotas por andar (5 frestas
  // + 1 toca por andar), viés para perto de objetivos (spawn/rainha/saídas/
  // escotilha/marcos, onde os ovos costumam estar por perto) e validação no
  // fim: fresta que não liga as duas bocas para a formiga, ou que o monstro
  // pequeno atravessa pelo meio, é reparada ou removida (nunca vira beco).
  makeShortcuts(R) {
    this.shortcuts = [];
    const stats = (this.shortcutStats = { attempts: 0, paths: 0, repaired: 0, removed: 0, links: 0, why: {} });
    // âncoras de objetivo por andar
    const anchors = [];
    const addAnchor = (x, y, z) => anchors.push({ x, y, z, level: this.levelOf(y) });
    addAnchor(this.spawnRoom.x, this.spawnRoom.f, this.spawnRoom.z);
    addAnchor(this.hall.x, this.hall.f, this.hall.z); // rainha
    addAnchor(this.monsterRoom.x, this.monsterRoom.f, this.monsterRoom.z);
    for (const ex of this.exits || []) addAnchor(ex.x, ex.y, ex.z);
    if (this.hatch) addAnchor(this.hatch.x, this.hatch.y, this.hatch.z);
    for (const o of this.landmarks || []) addAnchor(o.x, o.f, o.z);
    for (const o of this.rooms) if (o.kind === 'room') addAnchor(o.x, o.f, o.z);

    const byLevel = [[], [], []];
    for (const n of this.nodes) {
      if (!n.mon || n.narrow) continue;
      const L = this.levelOf(n.y);
      if (Math.abs(n.y - LEVELS[L]) > 0.85) continue; // fora de rampa: boca no plano do andar
      n._anchor = anchors.some((a) => a.level === L && (a.x - n.x) ** 2 + (a.z - n.z) ** 2 < 81);
      byLevel[L].push(n);
    }
    // pares candidatos por andar, embaralhados com viés p/ perto de objetivo.
    // Pré-computar é bem mais barato que sortear pares ao acaso (a maioria
    // cai longe demais) e cada par é tentado uma vez só.
    // v2.4.8: ~150 mil pares por andar; em arrays (sem um objeto por par) e
    // o objeto só nasce quando o par é lido. Mesma ordem e mesmos sorteios.
    const pairLists = byLevel.map((pool) => {
      const cap = 1 << 16;
      let PA = new Int32Array(cap), PB = new Int32Array(cap), PD = new Float64Array(cap), PS = new Float64Array(cap), n = 0;
      for (let i = 0; i < pool.length; i++)
        for (let j = i + 1; j < pool.length; j++) {
          const a = pool[i], b = pool[j];
          if (Math.abs(a.y - b.y) > 0.9) continue;
          const ddx = a.x - b.x, ddz = a.z - b.z;
          if (ddx > 24 || ddx < -24 || ddz > 24 || ddz < -24) continue; // exotico: cruza metade do mapa
          const dxz = Math.sqrt(ddx * ddx + ddz * ddz);
          if (dxz < 4.5 || dxz > 24) continue;
          if (n === PA.length) {
            const grow = (A, T) => { const B = new T(A.length * 2); B.set(A); return B; };
            PA = grow(PA, Int32Array); PB = grow(PB, Int32Array); PD = grow(PD, Float64Array); PS = grow(PS, Float64Array);
          }
          PA[n] = i; PB[n] = j; PD[n] = dxz;
          PS[n] = R() + (a._anchor || b._anchor ? 0.4 : 0) - (dxz > 14 ? 0.2 : 0);
          n++;
        }
      const order = Array.from({ length: n }, (_, k) => k).sort((p, q) => PS[q] - PS[p] || p - q);
      return {
        n, at: 0, order,
        get(k) { const t = order[k], a = pool[PA[t]], b = pool[PB[t]]; return { a, b, dxz: PD[t], mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 } }; },
        // reordena estável: chave nova, depois a ordem atual
        resort(key) { const pos = new Int32Array(n); order.forEach((t, k) => { pos[t] = k; }); order.sort((p, q) => key(PD[q], PS[q]) - key(PD[p], PS[p]) || pos[p] - pos[q]); },
      };
    });

    // boca de fresta longe de rampa: o funil perto da saída vira bolso onde
    // o monstro grande encaixa e não sai (seed 42, rampa 0)
    const rampPts = this.ramps.flatMap((r) => r.pts.filter((_, i) => i % 2 === 0));
    const nearRamp = (p) => rampPts.some((q) => Math.abs(q.f - p.y) < 2 && (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 2.8);
    const tryAdd = (L, crack, relax = false, minLen = 0) => {
      const list = pairLists[L];
      for (let scanned = 0; list.at < list.n && scanned < 1400; scanned++) {
        const { a, b, dxz, mid } = list.get(list.at++);
        if (dxz < minLen) continue;
        stats.attempts++;
        if (this.shortcuts.some((s) => Math.hypot(s.x - mid.x, s.y - mid.y, s.z - mid.z) < (relax ? 4.5 : 5.8))) continue;
        // bocas espalhadas: nada de duas fugas na mesma esquina
        const mouthGap = relax ? 1.4 : 2.1;
        if (this.shortcuts.some((s) => [s.a, s.b].some((e) => Math.hypot(e.x - a.x, e.y - a.y, e.z - a.z) < mouthGap || Math.hypot(e.x - b.x, e.y - b.y, e.z - b.z) < mouthGap))) continue;
        if (nearRamp(a) || nearRamp(b)) continue;
        // tem que furar rocha de verdade (senão é só duplicar o túnel aberto)
        let solid = 0;
        const solidWant = minLen ? 6 : dxz > 14 ? 10 : relax ? 7 : 8; // exotica longa tem que furar rocha de verdade
        for (let k = 1; k < 20 && solid + (20 - k) >= solidWant; k++) {
          const u = k / 20;
          if (this.field(a.x + (b.x - a.x) * u, a.y + 0.5 + (b.y - a.y) * u, a.z + (b.z - a.z) * u) < -0.4) solid++;
        }
        if (solid < solidWant) continue;
        // caminho curvo com boca em funil: entrar fora do centro não trava,
        // mas o meio continua estreito demais para qualquer monstro
        const pts = [], steps = Math.ceil(dxz / 0.4), w = (R() - 0.5) * 2.2;
        const baseR = crack ? CRACK_R : NARROW_R, flareMax = crack ? 0.3 : 0.22;
        for (let s = 0; s <= steps; s++) {
          const k = s / steps, o = Math.sin(k * Math.PI) * w;
          const endDist = Math.min(k, 1 - k) * dxz;
          const u = clamp(1 - endDist / 1.7, 0, 1);
          pts.push({
            x: a.x + (b.x - a.x) * k + ((b.z - a.z) / dxz) * o,
            z: a.z + (b.z - a.z) * k - ((b.x - a.x) / dxz) * o,
            f: a.y + (b.y - a.y) * k - 0.05,
            r: baseR + flareMax * u * u * (3 - 2 * u),
          });
        }
        // nunca furar pilar/rainha/raiz/casca: sólido corta o campo depois e viraria beco;
        // nem passar sobre vazio (salão/chaminé/túnel baixo): o chão da fresta some
        if (this.solids.some((s) => pts.some((p, i) => i % 2 === 0 && segDist3(p.x, p.f + 0.4, p.z, s) < s.r + 0.5))) continue;
        // nem cruzar rampa: o corte vira entalhe onde o monstro encaixa descendo
        if (pts.some((p, i) => i % 2 === 0 && rampPts.some((q) => p.f - q.f < 3.2 && q.f - p.f < 1.6 && (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 4.5))) continue;
        if (pts.some((p, i) => i > 1 && i < pts.length - 2 && this.field(p.x, p.f - 0.35, p.z) > 0.25)) continue;
        // caminho normal tem que ser bem mais longo (é atalho/fuga, não enfeite).
        // findPath é a parte cara: orçamento global para não pesar no celular.
        if (!minLen && stats.paths >= 170) return false;
        stats.paths++;
        const p = minLen ? null : this.findPath(a, b, false);
        if (p) {
          let pl = 0;
          for (let k = 0, q = a; k < p.length; q = p[k++]) pl += Math.hypot(p[k].x - q.x, p[k].z - q.z, p[k].y - q.y);
          if (pl < dxz * 1.3 && pl - dxz < 3.5) continue;
        }
        this.carvePath(this.narrowBase, pts);
        const ea = { x: a.x, y: a.y, z: a.z }, eb = { x: b.x, y: b.y, z: b.z };
        this.shortcuts.push({ ...mid, pts, crack, exotic: !!minLen, level: L, a: ea, b: eb, ends: [ea, eb] });
        return true;
      }
      return false;
    };

    // v1.7.0: verticais só-de-formiga entre andares (poço inclinado estreito
    // com boca violeta, como as frestas). Candidatos: centros de câmaras/
    // entroncamentos e meios de túnel dos dois andares, a 6,8–12 m na
    // horizontal — íngreme para formiga escalar, estreito demais p/ monstro.
    const vertPoints = [0, 1, 2].map((L) => [
      ...this.rooms.filter((o) => o.level === L && o.kind !== 'balcony' && o !== this.hall)
        .map((o) => ({ x: o.x, y: o.f, z: o.z })),
      ...this.tunnelMids.filter((t) => t.level === L).map((t) => ({ x: t.x, y: t.y, z: t.z })),
      // nós de túnel amostrados: mais bocas possíveis, melhor espalhamento
      ...this.nodes.filter((n) => n.mon && !n.narrow && Math.abs(n.y - LEVELS[L]) < 0.85 && n.cx % 3 === 0 && n.cz % 3 === 0)
        .map((n) => ({ x: n.x, y: n.y, z: n.z })),
    ]);
    const vertLists = [0, 1].map((L) => {
      const pairs = [];
      for (const a of vertPoints[L]) for (const b of vertPoints[L + 1]) {
        const dxz = Math.hypot(a.x - b.x, a.z - b.z);
        if (dxz < 5.8 || dxz > 14) continue;
        pairs.push({ a, b, dxz, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }, score: R() * 2 - Math.abs(dxz - 9) * 0.12 });
      }
      pairs.sort((p, q) => q.score - p.score);
      return { pairs, at: 0 };
    });
    const tryAddVertical = (L, relax = false) => {
      const list = vertLists[L];
      for (let scanned = 0; list.at < list.pairs.length && scanned < 2600; scanned++) {
        const { a, b, dxz, mid } = list.pairs[list.at++];
        stats.attempts++;
        if (this.shortcuts.some((s) => Math.hypot(s.x - mid.x, s.z - mid.z) < (relax ? 4 : 6.5) && Math.abs(s.y - mid.y) < 4)) continue;
        if (this.ramps.some((r) => Math.hypot(r.mid.x - mid.x, r.mid.z - mid.z) < (relax ? 3 : 5))) continue;
        if (!relax && (nearRamp(a) || nearRamp(b))) continue;
        const dy = b.y - a.y;
        const pts = [], steps = Math.ceil(Math.hypot(dxz, dy) / 0.32), w = (R() - 0.5) * 1.6;
        for (let s = 0; s <= steps; s++) {
          const k = s / steps, o = Math.sin(k * Math.PI) * w;
          const endDist = Math.min(k, 1 - k) * dxz;
          const u = clamp(1 - endDist / 1.7, 0, 1);
          const rise = clamp((k - 0.1) / 0.8, 0, 1);
          pts.push({
            x: a.x + (b.x - a.x) * k + ((b.z - a.z) / dxz) * o,
            z: a.z + (b.z - a.z) * k - ((b.x - a.x) / dxz) * o,
            f: a.y + dy * rise - 0.05,
            r: CRACK_R + 0.3 * u * u * (3 - 2 * u),
          });
        }
        if (this.solids.some((s) => pts.some((p, i) => i % 2 === 0 && segDist3(p.x, p.f + 0.4, p.z, s) < s.r + 0.5))) continue;
        if (pts.some((p, i) => i % 2 === 0 && rampPts.some((q) => p.f - q.f < 3.2 && q.f - p.f < 1.6 && (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 4.5))) continue;
        // meio tem que ser rocha (não atravessar salão/vazio nem duplicar túnel)
        let solid = 0, open = 0;
        for (let i = Math.floor(pts.length * 0.25); i < pts.length * 0.75; i += 2) {
          const p = pts[i], v = this.field(p.x, p.f + 0.45, p.z);
          if (v < -0.4) solid++;
          if (v > 0.3) open++;
        }
        if (solid < (relax ? 2 : 3) || open > (relax ? 4 : 2)) continue;
        if (pts.some((p, i) => i > 2 && i < pts.length - 3 && this.field(p.x, p.f - 0.4, p.z) > 0.45)) continue;
        this.carvePath(this.narrowBase, pts);
        const ea = { x: a.x, y: a.y, z: a.z }, eb = { x: b.x, y: b.y, z: b.z };
        this.shortcuts.push({ ...mid, pts, crack: true, vertical: true, level: L, a: ea, b: eb, ends: [ea, eb] });
        return true;
      }
      return false;
    };
    const vertCount = (L) => this.shortcuts.filter((s) => s.vertical && s.level === L).length;

    const crackCount = () => this.shortcuts.filter((s) => s.crack && !s.vertical).length;
    // valida tudo no mapa final; repara uma vez, senão remove e sela o meio
    const settle = () => {
      let repairedOnce = false;
      for (let stage = 0; stage < 6; stage++) {
        this.finalize();
        this.buildNav();
        this.buildShortcutChains();
        const invalid = this.shortcuts.filter((sc) => !this.validateShortcut(sc));
        if (!invalid.length) return;
        const fixable = repairedOnce ? [] : invalid.filter((sc) => sc._why !== 'gate');
        const doomed = invalid.filter((sc) => !fixable.includes(sc));
        if (fixable.length) {
          repairedOnce = true;
          for (const sc of fixable) {
            // reparo: estende as pontas para dentro dos túneis e alarga um fio
            // (meio da fresta no máximo 0,57 m; a porteira é reverificada)
            const pts = sc.pts, p0 = pts[0], p1 = pts[Math.min(2, pts.length - 1)];
            const q0 = pts[pts.length - 1], q1 = pts[Math.max(0, pts.length - 3)];
            pts.unshift({ x: p0.x - (p1.x - p0.x) * 0.6, z: p0.z - (p1.z - p0.z) * 0.6, f: p0.f, r: p0.r });
            pts.push({ x: q0.x - (q1.x - q0.x) * 0.6, z: q0.z - (q1.z - q0.z) * 0.6, f: q0.f, r: q0.r });
            pts.forEach((p, i) => { if (i < 4 || i > pts.length - 5) p.r = Math.min(p.r + 0.02, sc.crack ? (p.r <= 0.57 ? 0.569 : 0.87) : 0.98); });
            this.carvePath(this.narrowBase, pts);
            stats.repaired++;
          }
        }
        if (doomed.length) {
          for (const sc of doomed) {
            this.sealShortcut(sc.pts);
            stats.removed++;
          }
          this.shortcuts = this.shortcuts.filter((sc) => !doomed.includes(sc));
        }
      }
    };

    // cotas: 4 verticais só-de-formiga por par de andares, fresta em todo
    // andar (5/andar) e 1 toca por andar
    for (let round = 0; round < 4; round++)
      for (let L = 0; L < 2; L++) tryAddVertical(L);
    for (let round = 0; round < 5; round++)
      for (let L = 0; L < 3; L++) {
        tryAdd(L, true);
        if (round === 1) tryAdd(L, false); // 1 toca por andar (monstro pequeno também usa)
      }
    // exótico garantido + bifurcação
    for (const L of [0, 2, 1]) {
      pairLists[L].resort((dxz) => (dxz >= 16 ? 1 : 0)); // longos (>=16) na frente, resto na ordem atual
      pairLists[L].at = 0;
      if (tryAdd(L, true, true, 20) || (pairLists[L].at = 0, tryAdd(L, true, true, 18)) || (pairLists[L].at = 0, tryAdd(L, true, true, 16))) {
        this.shortcuts[this.shortcuts.length - 1].fork = true;
        break;
      }
    }
    settle();
    for (let guard = 0; guard < 4 && this.shortcuts.filter((s) => s.exotic).length < 3; guard++) {
      for (const L of [0, 2, 1]) { pairLists[L].at = 0; tryAdd(L, true, true, 16); }
      settle();
    }
    // bifurcação Y de verdade: ramo do meio do exótico até uma terceira
    // boca no mesmo andar. A ponta do ramo encosta na cadeia do exótico
    // (junção), não na rede normal — buildShortcutChains liga as cadeias
    // que se encostam e validateShortcut aceita ponta em junção.
    // RNG próprio do ramo: não perturba o fluxo principal (o resto do mapa
    // gera igual ao da base; só a geometria do ramo entra)
    let rbState = (this.seed ^ 0x9e3779b9) >>> 0;
    const RB = () => { rbState = (rbState * 1664525 + 1013904223) >>> 0; return rbState / 4294967296; };
    const tryAddBranch = (exo) => {
      const L = exo.level, pts = exo.pts;
      // junção longe do meio exato: alargar ali derruba a porteira do exótico
      const jIdx = Math.floor(pts.length * (RB() < 0.5 ? 0.34 + RB() * 0.11 : 0.55 + RB() * 0.11));
      const j = pts[jIdx];
      const cands = byLevel[L]
        .map((b) => ({ b, dxz: Math.hypot(b.x - j.x, b.z - j.z) }))
        .filter(({ b, dxz }) => dxz >= 7 && dxz <= 16 && Math.abs(b.y - j.f) < 0.9
          && Math.hypot(b.x - exo.a.x, b.z - exo.a.z) > 6 && Math.hypot(b.x - exo.b.x, b.z - exo.b.z) > 6)
        .sort((p, q) => (RB() - 0.5) * 6 - (Math.abs(p.dxz - 11) - Math.abs(q.dxz - 11)));
      for (const { b, dxz } of cands.slice(0, 220)) {
        stats.attempts++;
        if (nearRamp(b)) continue;
        if (this.shortcuts.some((sc) => sc !== exo && [sc.a, sc.b].some((e) => Math.hypot(e.x - b.x, e.y - b.y, e.z - b.z) < 2.1))) continue;
        let solid = 0;
        for (let k = 1; k < 20; k++) {
          const u = k / 20;
          if (this.field(j.x + (b.x - j.x) * u, j.f + 0.5 + (b.y - j.f) * u, j.z + (b.z - j.z) * u) < -0.4) solid++;
        }
        if (solid < 8) continue;
        // meio do ramo em rocha de verdade: é onde a porteira barra o monstro
        const mx = (j.x + b.x) / 2, mz = (j.z + b.z) / 2, mf = (j.f + b.y) / 2;
        if (this.field(mx, mf + 0.5, mz) > -0.4) continue;
        if (this.shortcuts.some((sc) => sc !== exo && sc.pts.some((p) => Math.abs(p.f - mf) < 1.5 && (p.x - mx) ** 2 + (p.z - mz) ** 2 < 2.25))) continue;
        const bp = [], steps = Math.ceil(dxz / 0.4), w = (RB() - 0.5) * 2.0;
        for (let s2 = 0; s2 <= steps; s2++) {
          const k = s2 / steps, o = Math.sin(k * Math.PI) * w;
          const u = clamp(1 - (1 - k) * dxz / 1.7, 0, 1); // funil só na boca nova
          bp.push({
            x: j.x + (b.x - j.x) * k + ((b.z - j.z) / dxz) * o,
            z: j.z + (b.z - j.z) * k - ((b.x - j.x) / dxz) * o,
            f: j.f + (b.y - j.f) * k - 0.02,
            r: CRACK_R + 0.3 * u * u * (3 - 2 * u),
          });
        }
        if (this.solids.some((sd) => bp.some((p, i) => i % 2 === 0 && segDist3(p.x, p.f + 0.4, p.z, sd) < sd.r + 0.5))) continue;
        if (bp.some((p, i) => i % 2 === 0 && rampPts.some((q) => p.f - q.f < 3.2 && q.f - p.f < 1.6 && (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 4.5))) continue;
        if (bp.some((p, i) => i > 1 && i < bp.length - 2 && this.field(p.x, p.f - 0.35, p.z) > 0.25)) continue;
        this.carvePath(this.narrowBase, bp);
        const ea = { x: j.x, y: j.f, z: j.z }, eb = { x: b.x, y: b.y, z: b.z };
        const br = { x: (j.x + b.x) / 2, y: (j.f + b.y) / 2, z: (j.z + b.z) / 2, pts: bp, crack: true, branch: true, level: L, a: ea, b: eb, ends: [ea, eb] };
        this.shortcuts.push(br);
        return br;
      }
      return null;
    };
    // v2.4.3: sem boca no 1º exótico, tenta nos outros (com mais rampas o
    // 1º às vezes fica sem candidato e o mapa saía sem Y)
    const exoTried = new Set();
    for (let tries = 0; tries < 9 && !this.shortcuts.some((s) => s.branch); tries++) {
      const exo = this.shortcuts.find((s) => s.exotic && !exoTried.has(s));
      if (!exo) break;
      if (!tryAddBranch(exo)) { exoTried.add(exo); continue; }
      settle(); // ramo inválido é selado/removido aqui; tenta outra boca
      const br = this.shortcuts.find((s) => s.branch);
      if (br) { br.fork = true; exo.fork = true; }
    }
    // remoção na validação ou andar pobre: completa onde der e revalida
    const levelCount = (L) => this.shortcuts.filter((s) => s.crack && !s.vertical && s.level === L).length;
    for (let guard = 0; guard < 7 && (crackCount() < 13 || [0, 1, 2].some((L) => levelCount(L) < 4) || [0, 1].some((L) => vertCount(L) < 3)); guard++) {
      let progress = false;
      for (const L of [0, 1]) {
        while (vertCount(L) < 3 && tryAddVertical(L, true)) progress = true;
        // v2.4.3: com mais rampas a 1ª varredura (estrita) gasta os pares;
        // varre de novo no modo relaxado (até 3x, curva nova a cada vez)
        if (vertCount(L) < 3 && (vertLists[L].again || 0) < 3) {
          vertLists[L].again = (vertLists[L].again || 0) + 1;
          vertLists[L].at = 0;
          while (vertCount(L) < 3 && tryAddVertical(L, true)) progress = true;
        }
      }
      const perLevel = [0, 1, 2].map(levelCount);
      for (const L of [0, 1, 2].sort((u, v) => perLevel[u] - perLevel[v])) {
        if (crackCount() >= 13 && levelCount(L) >= 4) continue;
        if (tryAdd(L, true, true)) progress = true;
      }
      if (!progress) break;
      settle();
    }
  }

  // nós próprios ao longo de cada passagem estreita (a grade de 1 m é grossa
  // demais para elas): cadeia completa de boca a boca, ligada aos nós normais
  // nas bocas e onde cruza um túnel aberto
  buildShortcutChains() {
    const regular = (x, y, z) => {
      const ix = clamp(Math.round(x / H), 0, NX - 1), iy = clamp(Math.round(y / H), 0, NY - 1), iz = clamp(Math.round(z / H), 0, NZ - 1);
      const i = iz * SZ + iy * SY + ix;
      return this.base[i] + this.noise[i] > 0.1;
    };
    // folga igual à do movimento da formiga: o campo interpolado no meio da
    // fresta vale ~0,18 e o limiar padrão (0,9) quebraria a cadeia no meio
    const link = (p, q) => {
      if (this.stepOk(p, q, 0.7) && !p.nb.includes(q.i)) p.nb.push(q.i);
      if (this.stepOk(q, p, 0.7) && !q.nb.includes(p.i)) q.nb.push(p.i);
    };
    this.shortcuts.forEach((sc, scIdx) => { sc._idx = scIdx; });
    for (const sc of this.shortcuts) {
      const pts = sc.pts;
      // bocas visuais: onde a passagem sai do túnel aberto e entra na rocha
      const mouthAt = (fromStart) => {
        const idxs = fromStart ? pts.map((_, i) => i) : pts.map((_, i) => pts.length - 1 - i);
        let mi = idxs[Math.min(1, idxs.length - 1)];
        for (const i of idxs) if (!regular(pts[i].x, pts[i].f + 0.36, pts[i].z)) { mi = i; break; }
        const p = pts[mi], q = pts[clamp(mi + (fromStart ? 2 : -2), 0, pts.length - 1)];
        const l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
        return { x: p.x, y: p.f, z: p.z, dx: (q.x - p.x) / l, dz: (q.z - p.z) / l };
      };
      sc.mouths = sc.branch ? [mouthAt(false)] : [mouthAt(true), mouthAt(false)]; // junção do Y não ganha arco dentro da fresta
      if (sc.vertical) sc.mouths.forEach((m, i) => { m.vertical = true; m.dir = i === 0 ? 1 : -1; });
      sc.chain = [];
      for (const p of pts) {
        // vertical: o chão é o plano inclinado escavado; floorNear acharia
        // superfícies de baixo e quebraria a cadeia com saltos de altura
        const y = sc.vertical ? p.f : clamp(this.floorNear(p.x, p.z, p.f + 0.3, 0.6, 0.9) ?? p.f, p.f - 0.55, p.f + 0.55);
        const n = { i: this.nodes.length, x: p.x, y, z: p.z, cx: clamp(Math.floor(p.x), 0, SIZE - 1), cz: clamp(Math.floor(p.z), 0, SIZE - 1), ant: true, mon: false, sz: 0, narrow: !!sc.crack, nb: [], chain: true, crack: sc.crack, vertical: !!sc.vertical, scIdx: sc._idx };
        this.nodes.push(n);
        this.cols[n.cz * SIZE + n.cx].push(n);
        sc.chain.push(n.i);
      }
      // sequencia da passagem escavada: elo direto (stepOk falhava no trecho
      // ingreme da vertical e a cadeia quebrava no meio)
      for (let i = 0; i + 1 < sc.chain.length; i++) {
        const u = this.nodes[sc.chain[i]], v = this.nodes[sc.chain[i + 1]];
        if (!u.nb.includes(v.i)) u.nb.push(v.i);
        if (!v.nb.includes(u.i)) v.nb.push(u.i);
      }
      // liga nos nós normais perto das bocas e de cruzamentos com túnel aberto
      sc.chain.forEach((ni, idx) => {
        const n = this.nodes[ni], p = pts[idx];
        if (idx > 1 && idx < sc.chain.length - 2 && !regular(p.x, p.f + 0.36, p.z)) return;
        const cands = [];
        for (let dz = -2; dz <= 2; dz++)
          for (let dx = -2; dx <= 2; dx++) {
            const X = n.cx + dx, Z = n.cz + dz;
            if (X < 0 || Z < 0 || X >= SIZE || Z >= SIZE) continue;
            for (const m of this.cols[Z * SIZE + X]) {
              if (m.chain || Math.abs(m.y - n.y) > 0.95) continue;
              const d = Math.hypot(m.x - n.x, m.z - n.z);
              if (d < 1.7) cands.push({ m, d });
            }
          }
        cands.sort((u, v) => u.d - v.d);
        for (const { m } of cands.slice(0, 3)) link(m, n);
      });
    }
    // junções: cadeias de passagens diferentes que se encostam viram uma
    // rede só (é o que faz a bifurcação Y ser atravessável pela formiga)
    for (const n of this.nodes) {
      if (!n.chain) continue;
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const X = n.cx + dx, Z = n.cz + dz;
          if (X < 0 || Z < 0 || X >= SIZE || Z >= SIZE) continue;
          for (const m of this.cols[Z * SIZE + X]) {
            if (!m.chain || m.scIdx === n.scIdx || Math.abs(m.y - n.y) > 0.8) continue;
            if (Math.hypot(m.x - n.x, m.z - n.z) > 0.85) continue;
            if (!n.nb.includes(m.i)) n.nb.push(m.i);
            if (!m.nb.includes(n.i)) m.nb.push(n.i);
          }
        }
    }
    // toca: monstro pequeno passa; fresta: só formiga (sz 0 sempre)
    for (const n of this.nodes) {
      if (!n.chain) continue;
      n.sz = n.crack ? 0 : this.walkable(n.x, n.y, n.z, MON_R, true, 1, 2) ? 2 : this.walkable(n.x, n.y, n.z, MON_R, true, 0.9, 1) ? 1 : 0;
      n.narrow = n.sz === 0;
      n.mon = n.sz >= (this.monCls || 2);
    }
    for (const n of this.nodes) if (!n.chain) n.narrow = false;
    for (const sc of this.shortcuts) {
      if (!sc.crack) continue;
      for (const p of sc.pts) {
        const cx = clamp(Math.floor(p.x), 0, SIZE - 1), cz = clamp(Math.floor(p.z), 0, SIZE - 1);
        for (let dz = -1; dz <= 1; dz++)
          for (let dx = -1; dx <= 1; dx++) {
            const X = cx + dx, Z = cz + dz;
            if (X < 0 || Z < 0 || X >= SIZE || Z >= SIZE) continue;
            for (const n of this.cols[Z * SIZE + X])
              if (!n.mon && n.ant && !n.chain && Math.abs(p.f - n.y) < 1 && (p.x - n.x) ** 2 + (p.z - n.z) ** 2 < 1) n.narrow = true;
          }
      }
    }
  }

  // garantia sem beco: a cadeia liga as duas bocas nos dois sentidos, a
  // formiga cabe fisicamente em todo o trecho e (na fresta) o monstro
  // pequeno é barrado no meio. Elo de navegação faltando mas com espaço
  // físico é forjado aqui (reparo barato); o resto invalida a passagem.
  validateShortcut(sc) {
    const chain = sc.chain;
    const fail = (why) => { sc._why = why; const w = this.shortcutStats.why; w[why] = (w[why] || 0) + 1; return false; };
    if (!chain || chain.length < 3) return fail('chain');
    for (let i = 0; i + 1 < chain.length; i++) {
      const p = this.nodes[chain[i]], q = this.nodes[chain[i + 1]];
      for (const [u, v] of [[p, q], [q, p]]) {
        if (u.nb.includes(v.i)) continue;
        const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2;
        const f = this.floorNear(mx, mz, (p.y + q.y) / 2 + 0.2, 0.6, 1.0);
        if (f === null) return fail('linkFloorNull');
        if (f < (p.y + q.y) / 2 - 0.8) return fail('linkFloorLow');
        if (Math.abs(p.y - q.y) >= 0.8) return fail('linkDy');
        if (!this.walkable(mx, f, mz, ANT_R, false, 0.7)) return fail('linkWalk');
        u.nb.push(v.i);
        this.shortcutStats.links++;
      }
    }
    // as pontas da cadeia têm que encostar na rede normal (senão é ilha)
    for (const ni of [chain[0], chain[chain.length - 1]]) {
      const n = this.nodes[ni];
      if (n.nb.some((j) => !this.nodes[j].chain || this.nodes[j].scIdx !== sc._idx)) continue; // rede normal ou junção com outra passagem
      const m = this.nearestNode(n.x, n.y, n.z, 'mon', 2);
      if (!m || Math.hypot(m.x - n.x, m.z - n.z) > 2.2) return fail('island');
      const mx = (m.x + n.x) / 2, mz = (m.z + n.z) / 2;
      const f = this.floorNear(mx, mz, (m.y + n.y) / 2 + 0.2, 0.6, 0.9);
      if (f === null || !this.walkable(mx, f, mz, ANT_R, false, 0.7)) return fail('islandWalk');
      if (!n.nb.includes(m.i)) n.nb.push(m.i);
      if (!m.nb.includes(n.i)) m.nb.push(n.i);
      this.shortcutStats.links++;
    }
    // corpo da formiga cabe no trecho inteiro (não só na navegação)
    for (const p of sc.pts) {
      const f = this.floorNear(p.x, p.z, p.f + 0.35, 0.7, 1.0);
      if (f === null || !this.walkable(p.x, f, p.z, ANT_R, false, 0.7)) return fail('body');
    }
    if (sc.crack) {
      // porteira no meio: a maioria das amostras centrais barra o monstro
      // pequeno (cruzamento com outro túnel pode liberar uma ou outra)
      const pts = sc.pts, i0 = Math.floor(pts.length * 0.3), i1 = Math.ceil(pts.length * 0.7);
      let blocked = 0, total = 0, run = 0, bestRun = 0;
      for (let i = i0; i < i1; i++) {
        const p = pts[i];
        const f = this.floorNear(p.x, p.z, p.f + 0.35, 0.7, 1.0) ?? p.f;
        total++;
        if (!this.walkable(p.x, f, p.z, MON_R, true, 1, 1)) { blocked++; bestRun = Math.max(bestRun, ++run); }
        else run = 0;
      }
      const mp = pts[Math.floor(pts.length / 2)];
      const mf = this.floorNear(mp.x, mp.z, mp.f + 0.35, 0.7, 1.0) ?? mp.f;
      // meio exato barrado: fresta que cruza area aberta no meio nao e esconderijo
      if (this.walkable(mp.x, mf, mp.z, MON_R, true, 1, 1)) return fail('gate');
      // nem tunel aberto colado no meio: monstro chegaria ao meio pelo cruzamento
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        const X = Math.floor(mp.x) + dx, Z = Math.floor(mp.z) + dz;
        if (X < 0 || Z < 0 || X >= SIZE || Z >= SIZE) continue;
        for (const n of this.cols[Z * SIZE + X])
          if (!n.chain && n.mon && Math.abs(n.y - mf) < 1.5 && Math.hypot(n.x - mp.x, n.z - mp.z) < 1.3) return fail('gate');
      }
      if (blocked < 3 || blocked < total * 0.5 || bestRun < 3) return fail('gate');
    }
    return true;
  }

  // porte do monstro da partida: muda onde ele cabe
  setMonsterSize(cls) {
    this.monCls = cls;
    for (const n of this.nodes) n.mon = (n.sz ?? 0) >= cls;
    const start = this.nearestNode(this.spawnRoom.x, this.spawnRoom.f, this.spawnRoom.z, 'mon', 6) || this.nodes.find((n) => n.mon && !n.narrow);
    this.reach = this.flood(start, true);
  }

  // ================= consultas =================
  baseAt(x, y, z) {
    const ix = clamp(Math.round(x / H), 0, NX - 1), iy = clamp(Math.round(y / H), 0, NY - 1), iz = clamp(Math.round(z / H), 0, NZ - 1);
    return this.base[iz * SZ + iy * SY + ix];
  }

  // distância até a parede (positivo = aberto)
  field(x, y, z) {
    let fx = x / H, fy = y / H, fz = z / H;
    if (fx < 0) fx = 0; else if (fx > NX - 1.001) fx = NX - 1.001;
    if (fy < 0) fy = 0; else if (fy > NY - 1.001) return 1; // acima do mapa: céu
    if (fz < 0) fz = 0; else if (fz > NZ - 1.001) fz = NZ - 1.001;
    const ix = fx | 0, iy = fy | 0, iz = fz | 0, tx = fx - ix, ty = fy - iy, tz = fz - iz;
    const F = this.F, i = iz * SZ + iy * SY + ix;
    const a = F[i] + (F[i + 1] - F[i]) * tx, b = F[i + SY] + (F[i + SY + 1] - F[i + SY]) * tx;
    const c = F[i + SZ] + (F[i + SZ + 1] - F[i + SZ]) * tx, d = F[i + SZ + SY] + (F[i + SZ + SY + 1] - F[i + SZ + SY]) * tx;
    const ab = a + (b - a) * ty, cd = c + (d - c) * ty;
    return ab + (cd - ab) * tz;
  }

  grad(x, y, z, e = 0.2) {
    const gx = this.field(x + e, y, z) - this.field(x - e, y, z);
    const gy = this.field(x, y + e, z) - this.field(x, y - e, z);
    const gz = this.field(x, y, z + e) - this.field(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    return { x: gx / l, y: gy / l, z: gz / l };
  }

  // chão mais próximo perto da altura y (subindo até "up", descendo até "down")
  floorNear(x, z, y, up = STEP_UP, down = STEP_DOWN) {
    let s = y + up, prev = this.field(x, s, z) >= 0;
    const end = y - down;
    while (s > end) {
      const n = s - 0.1, cur = this.field(x, n, z) >= 0;
      if (prev && !cur) {
        let lo = n, hi = s;
        for (let k = 0; k < 5; k++) {
          const m = (lo + hi) / 2;
          if (this.field(x, m, z) >= 0) hi = m; else lo = m;
        }
        return hi;
      }
      prev = cur;
      s = n;
    }
    return null;
  }

  ceilAbove(x, y, z, max = 14) {
    for (let s = y + 0.3; s < y + max; s += 0.2) if (this.field(x, s, z) < 0) return s;
    return y + max;
  }

  // slack < 1 deixa o movimento um pouco mais folgado que o planejamento de rotas
  walkable(x, y, z, r, monster = false, slack = 1, cls = this.monCls || 2) {
    if (monster) {
      const f = MON_FIT[cls];
      return this.field(x, y + f[0], z) >= f[1] * slack && this.field(x, y + f[2], z) >= f[3];
    }
    return this.field(x, y + 0.42, z) >= r * 0.8 * slack && this.field(x, y + 0.62, z) >= 0.1;
  }

  los(ax, ay, az, bx, by, bz, min = 0.02) {
    const d = Math.hypot(bx - ax, by - ay, bz - az), n = Math.ceil(d / 0.35);
    for (let k = 1; k < n; k++) {
      const t = k / n;
      if (this.field(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t) < min) return false;
    }
    return true;
  }

  // a (olhos) vê b (corpo)?
  sees(a, b) {
    return this.los(a.x, a.y + (a.eye || 0.4) * 0.9, a.z, b.x, b.y + 0.25, b.z);
  }

  levelOf(y) { return y < 4.6 ? 0 : y < 10 ? 1 : 2; }

  landmarkAt(x, y, z) {
    for (const o of this.landmarks) if (Math.hypot(o.x - x, o.z - z) < o.r + 0.8 && y > o.f - 1 && y < o.f + o.h) return o;
    return null;
  }

  // nós de chão (para o monstro) dentro de uma câmara
  roomNodes(o) {
    const out = [];
    for (let cz = Math.floor(o.z - o.r); cz <= o.z + o.r; cz++)
      for (let cx = Math.floor(o.x - o.r); cx <= o.x + o.r; cx++) {
        if (cx < 0 || cz < 0 || cx >= SIZE || cz >= SIZE) continue;
        for (const n of this.cols[cz * SIZE + cx]) if (n.mon && !n.narrow && Math.abs(n.y - o.f) < 1.5 && Math.hypot(n.x - o.x, n.z - o.z) < o.r) out.push(n);
      }
    return out;
  }

  antOnlyAt(x, y, z) {
    const n = this.nearestNode(x, y, z, 'any', 1);
    return !!(n && n.narrow);
  }

  // ================= navegação =================
  // v2.4.8: a geração chama buildNav dezenas de vezes e cada chamada só muda
  // um pedaço do campo. Coluna de nós só depende das células da própria
  // coluna; elo só das células entre as duas colunas. O que não mudou desde a
  // última chamada é reaproveitado (resultado idêntico ao refeito do zero).
  buildNav() {
    const F = this.F, prev = this._navF, cache = this._navCols;
    let nodeDirty = null, edgeDirty = null;
    if (prev && cache && !globalThis.__NAVFULL) {
      nodeDirty = new Uint8Array(SIZE * SIZE); edgeDirty = new Uint8Array(SIZE * SIZE);
      const chg = new Uint8Array(NX * NZ);
      for (let iz = 0; iz < NZ; iz++)
        for (let iy = 0; iy < NY; iy++) {
          const b = iz * SZ + iy * SY;
          for (let ix = 0; ix < NX; ix++) if (F[b + ix] !== prev[b + ix]) chg[iz * NX + ix] = 1;
        }
      for (let iz = 0; iz < NZ; iz++)
        for (let ix = 0; ix < NX; ix++) {
          if (!chg[iz * NX + ix]) continue;
          if (ix & 1 && iz & 1) { const cx = (ix - 1) >> 1, cz = (iz - 1) >> 1; if (cx < SIZE && cz < SIZE) nodeDirty[cz * SIZE + cx] = 1; }
          const x0 = Math.max(0, Math.ceil((ix - 4) / 2)), x1 = Math.min(SIZE - 1, Math.floor((ix + 1) / 2));
          const z0 = Math.max(0, Math.ceil((iz - 4) / 2)), z1 = Math.min(SIZE - 1, Math.floor((iz + 1) / 2));
          for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) edgeDirty[cz * SIZE + cx] = 1;
        }
    }
    const nodes = (this.nodes = []);
    const cols = (this.cols = new Array(SIZE * SIZE));
    for (let cz = 0; cz < SIZE; cz++)
      for (let cx = 0; cx < SIZE; cx++) {
        const x = cx + 0.5, z = cz + 0.5, list = [];
        if (nodeDirty && !nodeDirty[cz * SIZE + cx]) {
          for (const c of cache[cz * SIZE + cx]) {
            const node = { i: nodes.length, x, y: c.y, z, cx, cz, ant: true, sz: c.sz, mon: c.sz >= (this.monCls || 2), narrow: false, nb: [] };
            nodes.push(node);
            list.push(node);
          }
          cols[cz * SIZE + cx] = list;
          continue;
        }
        let s = TOP - 0.3, prev = this.field(x, s, z) >= 0;
        for (; s > 0.4; s -= 0.25) {
          const n = s - 0.25, cur = this.field(x, n, z) >= 0;
          if (prev && !cur) {
            let lo = n, hi = s;
            for (let k = 0; k < 5; k++) {
              const m = (lo + hi) / 2;
              if (this.field(x, m, z) >= 0) hi = m; else lo = m;
            }
            if (this.walkable(x, hi, z, ANT_R)) {
              const sz = this.walkable(x, hi, z, MON_R, true, 1, 3) ? 3 : this.walkable(x, hi, z, MON_R, true, 1, 2) ? 2 : this.walkable(x, hi, z, MON_R, true, 1, 1) ? 1 : 0;
              const node = { i: nodes.length, x, y: hi, z, cx, cz, ant: true, sz, mon: sz >= (this.monCls || 2), narrow: false, nb: [] };
              nodes.push(node);
              list.push(node);
            }
          }
          prev = cur;
        }
        cols[cz * SIZE + cx] = list;
      }
    for (const n of nodes) {
      const ci = n.cz * SIZE + n.cx;
      if (edgeDirty && !edgeDirty[ci]) {
        for (const [c, k] of cache[ci][cols[ci].indexOf(n)].nbs) n.nb.push(cols[c][k].i);
        continue;
      }
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const X = n.cx + dx, Z = n.cz + dz;
          if (X < 0 || Z < 0 || X >= SIZE || Z >= SIZE) continue;
          let best = null;
          for (const m of cols[Z * SIZE + X]) if (Math.abs(m.y - n.y) <= 0.95 && (!best || Math.abs(m.y - n.y) < Math.abs(best.y - n.y))) best = m;
          if (!best) continue;
          if (this.field((n.x + best.x) / 2, Math.max(n.y, best.y) + 0.35, (n.z + best.z) / 2) < 0.15) continue;
          // só liga se der para andar de verdade de um ao outro (sem degrau alto)
          if (!this.stepOk(n, best)) continue;
          n.nb.push(best.i);
        }
    }
    // guarda antes de alguém mexer nos nós (cadeias de fresta, poda)
    const at = (m) => cols[m.cz * SIZE + m.cx].indexOf(m);
    this._navCols = cols.map((list) => list.map((n) => ({ y: n.y, sz: n.sz, nbs: n.nb.map((j) => { const m = nodes[j]; return [m.cz * SIZE + m.cx, at(m)]; }) })));
    this._navF = this._navF && this._navF.length === F.length ? (this._navF.set(F), this._navF) : F.slice();
  }

  stepOk(a, b, slack = 0.9) {
    let y = a.y;
    for (let k = 1; k <= 5; k++) {
      const t = k / 5, f = this.floorNear(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, y);
      if (f === null) return false;
      // a formiga (a menor) tem que caber em todo o trecho
      if (!this.walkable(a.x + (b.x - a.x) * t, f, a.z + (b.z - a.z) * t, ANT_R, false, slack)) return false;
      y = f;
    }
    return Math.abs(y - b.y) < 0.3;
  }

  nearestNode(x, y, z, cls = 'mon', rad = 3) {
    const cx = clamp(Math.floor(x), 0, SIZE - 1), cz = clamp(Math.floor(z), 0, SIZE - 1);
    let best = null, bs = 1e9;
    for (let dz = -rad; dz <= rad; dz++)
      for (let dx = -rad; dx <= rad; dx++) {
        const X = cx + dx, Z = cz + dz;
        if (X < 0 || Z < 0 || X >= SIZE || Z >= SIZE) continue;
        for (const n of this.cols[Z * SIZE + X]) {
          if (cls === 'mon' && (!n.mon || n.narrow)) continue;
          const dy = n.y - y;
          if (dy > 1.2 || dy < -2.5) continue;
          const s = (n.x - x) ** 2 + (n.z - z) ** 2 + dy * dy * 2;
          if (s < bs) { bs = s; best = n; }
        }
      }
    return best;
  }

  // os k nós mais perto (para o findPath não ficar refém de um único nó que
  // pode estar do outro lado de uma parede fina, numa componente desconectada)
  nearestNodes(x, y, z, cls = 'mon', k = 6) {
    const out = [];
    for (const rad of [3, 6]) {
      const cx = clamp(Math.floor(x), 0, SIZE - 1), cz = clamp(Math.floor(z), 0, SIZE - 1);
      for (let dz = -rad; dz <= rad; dz++)
        for (let dx = -rad; dx <= rad; dx++) {
          const X = cx + dx, Z = cz + dz;
          if (X < 0 || Z < 0 || X >= SIZE || Z >= SIZE) continue;
          for (const n of this.cols[Z * SIZE + X]) {
            if (cls === 'mon' && (!n.mon || n.narrow)) continue;
            const dy = n.y - y;
            if (dy > 1.2 || dy < -2.5) continue;
            out.push([(n.x - x) ** 2 + (n.z - z) ** 2 + dy * dy * 2, n]);
          }
        }
      if (out.length) break;
    }
    out.sort((p, q) => p[0] - q[0]);
    return out.slice(0, k).map((p) => p[1]);
  }

  // componente conexa de cada nó (cache por classe de porte): rota só existe
  // entre nós da mesma componente — checar isso antes evita A* condenado e,
  // pior, o "não achei caminho" falso quando o nó mais perto está isolado.
  compLabels(ant = false) {
    const key = ant ? 'any' : 'mon' + (this.monCls || 2);
    if (this._compCache && this._compCache.nodes === this.nodes && this._compCache.key === key) return this._compCache.labels;
    const labels = new Int32Array(this.nodes.length).fill(-1);
    let comp = 0;
    for (const n of this.nodes) {
      if (labels[n.i] >= 0 || (!ant && (!n.mon || n.narrow))) continue;
      const st = [n.i];
      labels[n.i] = comp;
      while (st.length) {
        const c = this.nodes[st.pop()];
        for (const j of c.nb) {
          const m = this.nodes[j];
          if (labels[j] >= 0 || (!ant && (!m.mon || m.narrow))) continue;
          labels[j] = comp;
          st.push(j);
        }
      }
      comp++;
    }
    this._compCache = { nodes: this.nodes, key, labels };
    return labels;
  }

  flood(start, mon) {
    const seen = new Uint8Array(this.nodes.length);
    if (!start) return seen;
    const st = [start.i];
    seen[start.i] = 1;
    while (st.length) {
      const n = this.nodes[st.pop()];
      for (const j of n.nb) {
        const m = this.nodes[j];
        if (seen[j] || (mon && (!m.mon || m.narrow))) continue;
        seen[j] = 1;
        st.push(j);
      }
    }
    return seen;
  }

  // pontos de nascimento prontos p/ o gameplay: formigas espalhadas em anel
  // na câmara inicial, monstro longe (na câmara dele). Retrocompatível:
  // spawnRoom/monsterRoom continuam existindo.
  makeSpawnPoints(R) {
    const sp = this.spawnRoom, pts = [];
    const a0 = R() * Math.PI * 2;
    for (let i = 0; i < 8; i++) {
      const a = a0 + (i / 8) * Math.PI * 2;
      const rr = i % 2 ? 2.5 : 1.5;
      const x = sp.x + Math.cos(a) * rr, z = sp.z + Math.sin(a) * rr;
      const y = this.floorNear(x, z, sp.f + 0.4, 0.9, 1.4);
      pts.push({ x, y: y ?? sp.f, z, yaw: a + Math.PI / 2 });
    }
    this.antSpawnPoints = pts;
    this.spawnPoints = pts;
    const ms = this.monsterRoom;
    const my = this.floorNear(ms.x, ms.z, ms.f + 0.4, 0.9, 1.4);
    this.monsterSpawn = { x: ms.x, y: my ?? ms.f, z: ms.z };
    this.spawn = { ants: pts, monster: this.monsterSpawn };
    return pts;
  }

  // o ponto que o monstro em `from` alcança mais perto de `to` (quando `to` está
  // onde ele não cabe). Resultado guardado por nó de origem/destino.
  closestReachable(from, to) {
    // nó de origem que o corpo alcança de verdade (não o mais perto atrás da parede)
    const cands = this.nearestNodes(from.x, from.y, from.z, 'mon');
    const s = cands.find((n) => this.clear(from, n, false, 0.82)) || cands[0];
    if (!s) return null;
    if (!this._comps || this._comps.cls !== this.monCls) this._comps = { cls: this.monCls, list: [] };
    let seen = this._comps.list.find((c) => c[s.i]);
    if (!seen) { seen = this.flood(s, true); this._comps.list.push(seen); }
    let best = null, bd = Infinity;
    for (const n of this.nodes) {
      if (!seen[n.i]) continue;
      const d = (n.x - to.x) ** 2 + (n.z - to.z) ** 2 + ((n.y - to.y) * 1.6) ** 2;
      if (d < bd) { bd = d; best = n; }
    }
    return best && { x: best.x, y: best.y, z: best.z };
  }

  randomPoint(R = this.R) {
    for (let t = 0; t < 400; t++) {
      const n = this.nodes[(R() * this.nodes.length) | 0];
      if (n.mon && !n.narrow && (!this.reach || this.reach[n.i])) return { x: n.x, y: n.y, z: n.z };
    }
    return { x: this.spawnRoom.x, y: this.spawnRoom.f, z: this.spawnRoom.z };
  }

  // A* nos nós + "puxar o barbante" para suavizar
  findPath(a, b, ant = false, raw = false) {
    const cls = ant ? 'any' : 'mon';
    // v1.6.1: o nó mais perto pode estar isolado atrás de uma parede fina
    // (outra componente) e o A* falhava mesmo havendo rota por um nó vizinho —
    // o bot desistia, saía andando e voltava (vai-e-vem). Escolhe o par
    // origem/destino mais perto que esteja na mesma componente.
    const labels = this.compLabels(ant);
    const starts = this.nearestNodes(a.x, a.y, a.z, cls);
    const goals = this.nearestNodes(b.x, b.y, b.z, cls);
    let s = null, g = null, bestScore = Infinity;
    for (let i = 0; i < starts.length; i++)
      for (let j = 0; j < goals.length; j++) {
        if (labels[starts[i].i] < 0 || labels[starts[i].i] !== labels[goals[j].i]) continue;
        const score = i + j;
        if (score < bestScore) { bestScore = score; s = starts[i]; g = goals[j]; }
      }
    if (!s || !g) return null;
    const nodes = this.nodes, N = nodes.length;
    // buffers reutilizados entre chamadas (A* roda toda hora; sem GC por busca)
    if (!this._astar || this._astar.cost.length < N) {
      this._astar = { cost: new Float32Array(N), came: new Int32Array(N), closed: new Uint8Array(N), heap: new Heap() };
    }
    const cost = this._astar.cost.fill(Infinity), came = this._astar.came.fill(-1), closed = this._astar.closed.fill(0);
    const h = (n) => Math.hypot(n.x - g.x, n.z - g.z, (n.y - g.y) * 1.3);
    const heap = this._astar.heap;
    heap.k.length = 0; heap.v.length = 0;
    cost[s.i] = 0;
    heap.push(h(s), s.i);
    let found = false, iter = 0;
    while (heap.size && iter++ < 20000) {
      const cur = heap.pop();
      if (closed[cur]) continue;
      if (cur === g.i) { found = true; break; }
      closed[cur] = 1;
      const n = nodes[cur];
      for (const j of n.nb) {
        const m = nodes[j];
        if (closed[j] || (!ant && (!m.mon || m.narrow))) continue;
        // v1.6.2: na rota bruta (destravamento carregando), diagonal corta a
        // esquina onde o corpo do monstro não passa — penaliza para ele
        // preferir o caminho ortogonal, sem proibir quando é a única rota.
        // Só no raw: a geração do mapa e as rotas normais ficam intactas.
        const diag = raw && !ant && m.cx !== n.cx && m.cz !== n.cz;
        const c = cost[cur] + Math.hypot(m.x - n.x, m.z - n.z, m.y - n.y) * (diag ? 2.5 : 1) + (ant && !m.mon && !m.narrow ? 0.4 : 0);
        if (c < cost[j]) {
          cost[j] = c;
          came[j] = cur;
          heap.push(c + h(m), j);
        }
      }
    }
    if (!found) return null;
    const pts = [];
    for (let c = g.i; c !== -1; c = came[c]) pts.push({ x: nodes[c].x, y: nodes[c].y, z: nodes[c].z });
    pts.reverse();
    pts[0] = { x: a.x, y: a.y, z: a.z };
    pts.push({ x: b.x, y: g.y, z: b.z });
    if (raw) return pts.slice(1);
    const out = [];
    let i = 0;
    while (i < pts.length - 1) {
      let j = i + 1;
      while (j + 1 < pts.length && j - i < 14 && this.clear(pts[i], pts[j + 1], ant)) j++;
      out.push(pts[j]);
      i = j;
    }
    return out;
  }

  // dá para andar em linha reta de a até b?
  clear(a, b, ant = false, slack = 1) {
    const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.2);
    const r = ant ? ANT_R : MON_R;
    let y = a.y;
    for (let k = 1; k <= n; k++) {
      const t = k / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      const f = this.floorNear(x, z, y);
      if (f === null || !this.walkable(x, f, z, r, !ant, slack)) return false;
      if (!ant && this.antOnlyAt(x, f, z)) return false;
      y = f;
    }
    return Math.abs(y - b.y) < 0.9;
  }

  // ================= visual =================
  build(scene) {
    const mesh = this.buildMesh();
    scene.add(mesh);
    this.decorate(scene);
  }

  buildMesh() {
    const F = this.F;
    const vidx = new Int32Array(CELLS).fill(-1);
    const pos = [];
    const cOff = [], cPos = [];
    for (let c = 0; c < 8; c++) {
      const dx = c & 1, dy = (c >> 1) & 1, dz = (c >> 2) & 1;
      cOff.push(dz * SZ + dy * SY + dx);
      cPos.push([dx, dy, dz]);
    }
    const E = [];
    for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) if (!(a & bit)) E.push([a, a | bit]);
    const v = new Float32Array(8);
    for (let iz = 0; iz < NZ - 1; iz++)
      for (let iy = 0; iy < NY - 1; iy++)
        for (let ix = 0; ix < NX - 1; ix++) {
          const i = iz * SZ + iy * SY + ix;
          let mask = 0;
          for (let c = 0; c < 8; c++) {
            v[c] = F[i + cOff[c]];
            if (v[c] >= 0) mask |= 1 << c;
          }
          if (mask === 0 || mask === 255) continue;
          let sx = 0, sy = 0, sz = 0, cnt = 0;
          for (const [a, b] of E) {
            if ((v[a] >= 0) === (v[b] >= 0)) continue;
            const t = v[a] / (v[a] - v[b]);
            sx += cPos[a][0] + (cPos[b][0] - cPos[a][0]) * t;
            sy += cPos[a][1] + (cPos[b][1] - cPos[a][1]) * t;
            sz += cPos[a][2] + (cPos[b][2] - cPos[a][2]) * t;
            cnt++;
          }
          vidx[i] = pos.length / 3;
          pos.push((ix + sx / cnt) * H, (iy + sy / cnt) * H, (iz + sz / cnt) * H);
        }
    const idx = [];
    const strides = [1, SY, SZ];
    const P = (k) => [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]];
    for (let iz = 1; iz < NZ - 1; iz++)
      for (let iy = 1; iy < NY - 1; iy++)
        for (let ix = 1; ix < NX - 1; ix++) {
          const i = iz * SZ + iy * SY + ix;
          for (let ax = 0; ax < 3; ax++) {
            const v0 = F[i], v1 = F[i + strides[ax]];
            if ((v0 >= 0) === (v1 >= 0)) continue;
            const su = strides[(ax + 1) % 3], sv = strides[(ax + 2) % 3];
            const a = vidx[i - su - sv], b = vidx[i - sv], c = vidx[i], d = vidx[i - su];
            if (a < 0 || b < 0 || c < 0 || d < 0) continue;
            // a normal aponta para o lado aberto
            const want = v0 >= 0 ? -1 : 1;
            const pa = P(a), pb = P(b), pc = P(c);
            const ux = pb[0] - pa[0], uy = pb[1] - pa[1], uz = pb[2] - pa[2];
            const wx = pc[0] - pa[0], wy = pc[1] - pa[1], wz = pc[2] - pa[2];
            const n = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx][ax];
            if (n * want > 0) idx.push(a, b, c, a, c, d);
            else idx.push(a, c, b, a, d, c);
          }
        }
    const nv = pos.length / 3;
    const position = new Float32Array(pos), normal = new Float32Array(nv * 3), color = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
    const roots = this.solids.filter((s) => s.kind === 'root' || s.kind === 'pillar');
    const rootCol = new THREE.Color(this.theme.root);
    const rootRGB = [rootCol.r * 1.6, rootCol.g * 1.6, rootCol.b * 1.6];
    for (let k = 0; k < nv; k++) {
      const x = position[k * 3], y = position[k * 3 + 1], z = position[k * 3 + 2];
      const g = this.grad(x, y, z, 0.25);
      normal.set([g.x, g.y, g.z], k * 3);
      const ax = Math.abs(g.x), ay = Math.abs(g.y), az = Math.abs(g.z);
      if (ay >= ax && ay >= az) uv.set([x / 3, z / 3], k * 2);
      else if (ax >= az) uv.set([z / 3, y / 3], k * 2);
      else uv.set([x / 3, y / 3], k * 2);
      const n = fbm(x * 0.25 + y * 0.3, z * 0.25, this.seed + 3);
      let b = (0.62 + 0.7 * n) * (0.88 + 0.12 * Math.sin(y * 6 + n * 5));
      // parede, chão e teto com cores do bioma do lugar; faixas de outra cor nas camadas da terra
      const up = clamp((g.y - 0.35) / 0.4, 0, 1), dn = clamp((-g.y - 0.35) / 0.4, 0, 1);
      const band = Math.pow(Math.max(0, Math.sin(y * 2.1 + fbm(x * 0.15, z * 0.15, this.seed + 9) * 4)), 8) * (1 - up) * 0.8;
      const lv = this.levelOf(y);
      const bio = this.biomeAt(x, y, z);
      const tint = (th) => {
        const lt = th.levels[lv];
        return [0, 1, 2].map((i) => {
          const c0 = th.wall[i] + (th.floor[i] - th.wall[i]) * up + (th.ceil[i] - th.wall[i]) * dn;
          return (c0 + (th.band[i] - c0) * band) * lt[i];
        });
      };
      const ca = tint(this.biomes ? this.biomes[bio.a].th : this.theme);
      const cb = bio.t < 0.999 && this.biomes ? tint(this.biomes[bio.b].th) : ca;
      // câmaras escuras/claras: a própria terra escurece ou clareia
      const lum = this.lumAt(x, y, z);
      b *= lum < 0 ? 1 + lum * 0.5 : 1 + lum * 0.3;
      let r = (ca[0] * bio.t + cb[0] * (1 - bio.t)) * b, gg = (ca[1] * bio.t + cb[1] * (1 - bio.t)) * b, bl = (ca[2] * bio.t + cb[2] * (1 - bio.t)) * b;
      for (const o of this.landmarks) {
        const dd = Math.hypot(o.x - x, o.z - z);
        if (dd > o.r + 2.5 || y < o.f - 1 || y > o.f + o.h + 1.5) continue;
        const w = clamp((o.r + 2.5 - dd) / 2.5, 0, 1), t = LANDMARKS[o.landmark].tint;
        r *= 1 + (t[0] - 1) * w; gg *= 1 + (t[1] - 1) * w; bl *= 1 + (t[2] - 1) * w;
      }
      for (const s of roots) {
        if (segDist3(x, y, z, s) < s.r + 0.35) {
          const k2 = s.kind === 'root' ? rootRGB : [0.3, 0.2, 0.14];
          r = k2[0] * (0.8 + n * 0.5); gg = k2[1] * (0.8 + n * 0.5); bl = k2[2] * (0.8 + n * 0.5);
        }
      }
      color.set([r, gg, bl], k * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const tex = dirtTexture();
    const mat = new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 2.5, vertexColors: true, roughness: 0.95, metalness: 0 });
    this.triangles = idx.length / 3;
    return new THREE.Mesh(geo, mat);
  }

  // pontos de chão aleatórios dentro de uma câmara
  floorPoints(o, n, R, nearWall = false) {
    const out = [];
    for (let t = 0; t < n * 30 && out.length < n; t++) {
      const a = R() * Math.PI * 2, d = Math.sqrt(R()) * (o.r + 0.5);
      const x = o.x + Math.cos(a) * d, z = o.z + Math.sin(a) * d;
      const y = this.floorNear(x, z, o.f + 0.3, 0.8, 1.2);
      if (y === null) continue;
      const room = this.field(x, y + 1.1, z); // ~ distância até a parede
      if (room < 0.35 || (nearWall && room > 0.85)) continue;
      out.push({ x, y, z });
    }
    return out;
  }

  decorate(scene, opts = {}) {
    const R = rng(this.seed + 77);
    // densidade de decoração e orçamento de luzes pela qualidade
    const q = opts.quality || settings?.quality || 'med';
    const density = (opts.density ?? qualityDensity()) * (this.theme.decorDensity ?? 1);
    this._lightBudget = q === 'low' ? 3 : q === 'retro' ? 4 : q === 'high' ? 8 : 5;
    this._lightsUsed = 0;
    const dummy = new THREE.Object3D();
    const nodes = this.nodes;
    const glowTex = glowTexture();
    const glow = (x, y, z, color, s, op = 0.35) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp.position.set(x, y, z);
      sp.scale.set(s, s, s);
      scene.add(sp);
      return sp;
    };
    const inst = (geo, mat, max, fill) => {
      max = Math.max(1, Math.round(max * density));
      const im = new THREE.InstancedMesh(geo, mat, max);
      let n = 0;
      fill((m) => { if (n < max) im.setMatrixAt(n++, m); });
      im.count = n;
      im.computeBoundingSphere();
      scene.add(im);
      return im;
    };

    // raízes finas penduradas no teto
    const rootGeo = new THREE.CylinderGeometry(0.012, 0.05, 1, 5);
    rootGeo.translate(0, -0.5, 0);
    inst(rootGeo, new THREE.MeshLambertMaterial({ color: this.theme.root }), 320, (put) => {
      for (let t = 0, T = Math.round(3000 * density); t < T; t++) {
        const n = nodes[(R() * nodes.length) | 0];
        const x = n.x + (R() - 0.5), z = n.z + (R() - 0.5);
        const c = this.ceilAbove(x, n.y, z);
        if (c - n.y < 1.4) continue;
        dummy.position.set(x, c + 0.05, z);
        dummy.rotation.set((R() - 0.5) * 0.5, R() * 6, (R() - 0.5) * 0.5);
        dummy.scale.set(0.6 + R(), Math.min(0.3 + R() * 1.2, (c - n.y) * 0.4), 0.6 + R());
        dummy.updateMatrix();
        put(dummy.matrix);
      }
    });

    // pedrinhas perto das paredes
    inst(new THREE.IcosahedronGeometry(0.09, 0), new THREE.MeshLambertMaterial({ color: this.theme.rock }), 500, (put) => {
      for (let t = 0, T = Math.round(6000 * density); t < T; t++) {
        const n = nodes[(R() * nodes.length) | 0];
        const x = n.x + (R() - 0.5), z = n.z + (R() - 0.5);
        const y = this.floorNear(x, z, n.y);
        if (y === null || this.field(x, y + 0.9, z) > 0.7) continue;
        dummy.position.set(x, y + 0.02, z);
        dummy.rotation.set(R() * 3, R() * 3, R() * 3);
        const k = 0.5 + R() * 1.6;
        dummy.scale.set(k, k * 0.7, k);
        dummy.updateMatrix();
        put(dummy.matrix);
      }
    });

    // fungos que brilham: muitos no jardim, alguns espalhados (curam quem fica perto)
    this.fungusSpots = [];
    const capGeo = new THREE.SphereGeometry(0.12, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const stemGeo = new THREE.CylinderGeometry(0.025, 0.035, 1, 5);
    stemGeo.translate(0, 0.5, 0);
    const garden = this.landmarks.find((o) => o.landmark === 'fungo');
    const clusters = [];
    if (garden) for (const p of this.floorPoints(garden, 4, R, true)) clusters.push({ ...p, n: 50, big: true });
    const others = this.rooms.filter((o) => o.kind === 'room' && !o.landmark && o.role !== 'exit');
    shuffle(others, R);
    for (const o of others.slice(0, 3)) for (const p of this.floorPoints(o, 1, R, true)) clusters.push({ ...p, n: 30 });
    const caps = [], stems = [];
    for (const c of clusters) {
      this.fungusSpots.push({ x: c.x, y: c.y, z: c.z });
      const fn = Math.round(c.n * (this.theme.fungusDensity ?? 1) * (0.45 + 0.55 * density));
      for (let m = 0; m < fn; m++) {
        const x = c.x + (R() - 0.5) * 2.2, z = c.z + (R() - 0.5) * 2.2;
        const y = this.floorNear(x, z, c.y);
        if (y === null) continue;
        const hgt = 0.08 + R() * (c.big ? 0.45 : 0.3), k = 0.5 + R() * (c.big ? 1.8 : 1.2);
        dummy.position.set(x, y, z);
        dummy.rotation.set((R() - 0.5) * 0.4, 0, (R() - 0.5) * 0.4);
        dummy.scale.set(1, hgt, 1);
        dummy.updateMatrix();
        stems.push(dummy.matrix.clone());
        dummy.position.set(x, y + hgt, z);
        dummy.scale.set(k, k * 0.8, k);
        dummy.updateMatrix();
        caps.push(dummy.matrix.clone());
      }
      c.glow = this.themeAt(c.x, c.y, c.z).glow;
      c.glowSprite = glow(c.x, c.y + 0.6, c.z, c.glow, c.big ? 4 : 3);
      c.capEnd = caps.length;
    }
    // chapéus por aglomerado (material próprio p/ o trecho poder apagar
    // sozinho nos fungos piscando; são poucos aglomerados, custo ~zero)
    {
      let from = 0;
      for (const c of clusters) {
        const list = caps.slice(from, c.capEnd);
        from = c.capEnd;
        c.capMat = new THREE.MeshLambertMaterial({ color: c.glow, emissive: c.glow, emissiveIntensity: 0.9 });
        inst(capGeo, c.capMat, list.length || 1, (put) => list.forEach(put));
      }
    }
    // trechos de fungo p/ piscar/apagar (game.js conduz via FungusBlink)
    this.fungusClusters = clusters.map((c) => ({
      x: c.x, y: c.y, z: c.z, big: !!c.big,
      capMat: c.capMat, glowMat: c.glowSprite?.material || null, glowBase: 0.35, light: null,
    }));
    inst(stemGeo, new THREE.MeshLambertMaterial({ color: 0xcfe8d8, emissive: 0x1a5a48 }), stems.length || 1, (put) => stems.forEach(put));
    if (garden) {
      const gt = this.themeAt(garden.x, garden.f, garden.z);
      const gl = this.light(scene, gt.glow, 9 * (gt.fungusLight ?? 1), 14, garden.x, garden.f + 2.2, garden.z);
      if (gl.isLight) for (const fc of this.fungusClusters) if (fc.big) fc.light = gl;
    }
    // fungos espalhados também iluminam um pouco
    for (const c of clusters.filter((c) => !c.big).slice(0, 1)) {
      const l = this.light(scene, c.glow, 4, 8, c.x, c.y + 0.6, c.z);
      const fc = this.fungusClusters[clusters.indexOf(c)];
      if (l.isLight && fc) fc.light = l;
    }
    // saída: claridade localizada descendo a chaminé (dá p/ ler de longe)
    for (const ex of this.exits || []) {
      glow(ex.x, ex.y + 1.6, ex.z, 0xffeec4, 3.2, 0.3);
      this.light(scene, 0xffe2ae, 6, 11, ex.x, ex.y + 2.4, ex.z);
    }
    if (this.hatch) glow(this.hatch.x, this.hatch.y + 0.8, this.hatch.z, 0xffb04a, 1.8, 0.22);
    // decoração de cada bioma só na região dele
    const base = density / (this.theme.decorDensity ?? 1);
    this.biomes.forEach((bm, i) => {
      const sub = nodes.filter((n) => this.biomeAt(n.x, n.y, n.z).a === i);
      if (!sub.length) return;
      const frac = sub.length / nodes.length;
      themeDecor(this, scene, R, bm.th, glow, base * (bm.th.decorDensity ?? 1) * frac * 1.4, sub);
    });

    // Bocas de fuga legíveis de relance (fugindo não dá tempo de procurar):
    // arco de fungo brilhante sobre a abertura + setas no chão apontando para
    // dentro. Fresta = violeta/triângulo (só formiga); toca = âmbar/anel
    // (monstro pequeno também passa). Sem luz real nova: emissivo básico +
    // sprite discreto; a qualidade reduz pontos do arco, nunca bocas marcadas.
    const mouths = [];
    for (const sc of this.shortcuts || [])
      for (const m of sc.mouths || []) mouths.push({ ...m, crack: sc.crack });
    const perArc = density < 0.45 ? 5 : 7;
    const arcMesh = (crack, color) => {
      const list = mouths.filter((m) => m.crack === crack);
      if (!list.length) return;
      const im = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.075, 8, 6),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: settings?.colorblind ? 0.95 : 0.85 }),
        list.length * perArc,
      );
      let n = 0;
      for (const m of list) {
        const px = -m.dz, pz = m.dx; // perpendicular à entrada
        const cx = m.x - m.dx * 0.3, cz = m.z - m.dz * 0.3; // um passo fora da rocha
        for (let k = 0; k < perArc; k++) {
          const ang = (k / (perArc - 1)) * Math.PI;
          // vertical só-de-formiga: arco violeta mais alto (lê como "sobe/desce")
          dummy.position.set(cx + px * Math.cos(ang) * 0.8, m.y + 0.06 + Math.sin(ang) * (m.vertical ? 1.38 : 0.98), cz + pz * Math.cos(ang) * 0.8);
          dummy.rotation.set(0, 0, 0);
          const s = 0.8 + Math.sin(ang) * 0.45;
          dummy.scale.set(s, s, s);
          dummy.updateMatrix();
          im.setMatrixAt(n++, dummy.matrix);
        }
        if (crack && density >= 0.3) glow(cx, m.y + (m.vertical ? 0.8 : 0.55), cz, 0x9a7ad8, m.vertical ? 1.9 : 1.5, m.vertical ? 0.22 : 0.16);
      }
      im.count = n;
      im.computeBoundingSphere();
      scene.add(im);
    };
    arcMesh(true, 0xc4a6ff);
    arcMesh(false, 0xffc46b);

    // setas no chão levando à boca da fresta (cheiro de fuga no piso)
    {
      const list = mouths.filter((m) => m.crack);
      const triGeo = new THREE.CircleGeometry(0.17, 3);
      triGeo.rotateX(-Math.PI / 2); // ponta em +x
      const im = new THREE.InstancedMesh(triGeo, new THREE.MeshBasicMaterial({ color: 0x9a7ad8, transparent: true, opacity: settings?.colorblind ? 0.9 : 0.7, side: THREE.DoubleSide }), Math.max(1, list.length * 3));
      let n = 0;
      for (const m of list)
        for (let k = 0; k < 3; k++) {
          const x = m.x - m.dx * (0.65 + k * 0.45), z = m.z - m.dz * (0.65 + k * 0.45);
          const y = this.floorNear(x, z, m.y + 0.3, 0.7, 1.0);
          if (y === null) continue;
          dummy.position.set(x, y + 0.03, z);
          dummy.rotation.set(0, -Math.atan2(m.dz, m.dx), 0);
          const s = 1 - k * 0.18;
          dummy.scale.set(s, 1, s);
          dummy.updateMatrix();
          im.setMatrixAt(n++, dummy.matrix);
        }
      im.count = n;
      im.computeBoundingSphere();
      scene.add(im);
    }

    // trilha esparsa dentro da passagem: confirma que continua (sem beco)
    {
      const step = density < 0.45 ? 4 : 3;
      const trail = (crack, geo, mat) => {
        const spots = [];
        for (const sc of this.shortcuts || []) {
          if (sc.crack !== crack) continue;
          for (let i = 2; i < sc.pts.length - 2; i += step) spots.push(sc.pts[i]);
        }
        if (!spots.length) return;
        const im = new THREE.InstancedMesh(geo, mat, spots.length);
        let n = 0;
        for (const p of spots) {
          const y = this.floorNear(p.x, p.z, p.f + 0.3, 0.6, 0.9);
          if (y === null) continue;
          dummy.position.set(p.x + (R() - 0.5) * 0.3, y + 0.02, p.z + (R() - 0.5) * 0.3);
          dummy.rotation.set(0, R() * 6, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          im.setMatrixAt(n++, dummy.matrix);
        }
        im.count = n;
        im.computeBoundingSphere();
        scene.add(im);
      };
      const dotGeo = new THREE.CircleGeometry(0.07, 3);
      dotGeo.rotateX(-Math.PI / 2);
      trail(true, dotGeo, new THREE.MeshBasicMaterial({ color: 0x9a7ad8, transparent: true, opacity: settings?.colorblind ? 0.85 : 0.55, side: THREE.DoubleSide }));
      const ringGeo = new THREE.RingGeometry(0.045, 0.085, 10);
      ringGeo.rotateX(-Math.PI / 2);
      trail(false, ringGeo, new THREE.MeshBasicMaterial({ color: 0xd89a3a, transparent: true, opacity: settings?.colorblind ? 0.85 : 0.55, side: THREE.DoubleSide }));
    }

    // bocas de rampa normal: chevrons claros no chão apontando para a subida/
    // descida (leitura própria, sem violeta — todo mundo usa) + brilho fraco
    {
      const spots = [];
      for (const r of this.ramps || []) {
        for (const [room, other] of [[r.a, r.b], [r.b, r.a]]) {
          const dx = other.x - room.x, dz = other.z - room.z, l = Math.hypot(dx, dz) || 1;
          spots.push({ x: room.x + (dx / l) * Math.min(2.2, room.r * 0.55), y: room.f, z: room.z + (dz / l) * Math.min(2.2, room.r * 0.55), dx: dx / l, dz: dz / l, up: other.f > room.f });
        }
      }
      const triGeo = new THREE.CircleGeometry(0.3, 3);
      triGeo.rotateX(-Math.PI / 2);
      const im = new THREE.InstancedMesh(triGeo, new THREE.MeshBasicMaterial({ color: 0xf1e6d4, transparent: true, opacity: 0.55, side: THREE.DoubleSide }), Math.max(1, spots.length * 2));
      let n = 0;
      for (const s of spots) {
        for (let k = 0; k < 2; k++) {
          const x = s.x + s.dx * k * 0.8, z = s.z + s.dz * k * 0.8;
          const y = this.floorNear(x, z, s.y + 0.4, 0.8, 1.2);
          if (y === null) continue;
          dummy.position.set(x, y + 0.03, z);
          dummy.rotation.set(0, -Math.atan2(s.dz, s.dx), 0);
          const sc = s.up ? 1.15 - k * 0.2 : 0.8 + k * 0.2; // sobe: encolhe; desce: cresce
          dummy.scale.set(sc, 1, sc);
          dummy.updateMatrix();
          im.setMatrixAt(n++, dummy.matrix);
        }
        if (density >= 0.3) glow(s.x, s.y + 0.7, s.z, 0xffe9c4, 1.7, 0.1);
      }
      im.count = n;
      im.computeBoundingSphere();
      scene.add(im);
    }

    // pedaços de folha: montes no depósito, alguns espalhados
    const leafGeo = new THREE.CircleGeometry(0.16, 3);
    leafGeo.rotateX(-Math.PI / 2);
    const store = this.landmarks.find((o) => o.landmark === 'folhas');
    inst(leafGeo, new THREE.MeshLambertMaterial({ color: 0x3f6b2a, side: THREE.DoubleSide }), 700, (put) => {
      if (store) {
        for (const p of this.floorPoints(store, 6, R)) {
          for (let k = 0; k < 80; k++) {
            const a = R() * 6.28, d = Math.sqrt(R()) * 1.1, hh = (1 - d / 1.1) * 0.7 * R();
            dummy.position.set(p.x + Math.cos(a) * d, p.y + 0.02 + hh, p.z + Math.sin(a) * d);
            dummy.rotation.set((R() - 0.5) * 1.2, R() * 6, (R() - 0.5) * 1.2);
            const k2 = 0.8 + R() * 1.6;
            dummy.scale.set(k2, 1, k2 * 1.6);
            dummy.updateMatrix();
            put(dummy.matrix);
          }
        }
      }
      for (let t = 0, T = Math.round(2000 * density); t < T; t++) {
        const n = nodes[(R() * nodes.length) | 0];
        if (R() > 0.1) continue;
        dummy.position.set(n.x + (R() - 0.5), n.y + 0.015, n.z + (R() - 0.5));
        dummy.rotation.set((R() - 0.5) * 0.3, R() * 6, 0);
        const k = 0.6 + R() * 1.2;
        dummy.scale.set(k, 1, k * 1.6);
        dummy.updateMatrix();
        put(dummy.matrix);
      }
    });

    // rainha gigante dormindo no salão
    const hall = this.hall;
    if (hall.queen) {
      const q = makeAnt(0xb0402a);
      q.root.scale.setScalar(5);
      q.root.position.set(hall.queen.x, this.floorNear(hall.queen.x, hall.queen.z, hall.f + 0.5, 1, 1.5) ?? hall.f, hall.queen.z);
      q.root.rotation.y = hall.queen.yaw;
      q.root.rotation.z = 0.12;
      scene.add(q.root);
      this.queenModel = q;
      this.light(scene, 0xff7a3a, 10, 16, hall.queen.x, hall.f + 4, hall.queen.z);
    }
    // altar da rainha (Mateus): 4 espacos vazios, enche a cada ovo entregue
    {
      const g = new THREE.Group();
      const qx = hall.queen ? hall.queen.x : hall.x, qz = hall.queen ? hall.queen.z : hall.z;
      const dx = hall.x - qx, dz = hall.z - qz, dl = Math.hypot(dx, dz) || 1;
      g.position.set(qx + (dx / dl) * 3.4, hall.f, qz + (dz / dl) * 3.4);
      g.rotation.y = Math.atan2(dx, dz);
      const stone = new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 0.95 });
      const slab = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.5, 1), stone);
      slab.position.y = 0.25; g.add(slab);
      this.altarEggs = [];
      for (let i = 0; i < 7; i++) {
        const x = -1.8 + i * 0.6;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.045, 6, 14),
          new THREE.MeshStandardMaterial({ color: 0x8a6a3a, emissive: 0x3a2a10, roughness: 0.6 }));
        ring.rotation.x = Math.PI / 2; ring.position.set(x, 0.52, 0); g.add(ring);
        const egg = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10),
          new THREE.MeshStandardMaterial({ color: 0xf4ecd6, emissive: 0x8a743a, emissiveIntensity: 0.9, roughness: 0.3 }));
        egg.scale.set(0.2, 0.28, 0.2); egg.position.set(x, 0.78, 0); egg.visible = false; g.add(egg);
        this.altarEggs.push(egg);
      }
      scene.add(g);
    }

    for (const o of this.landmarks) {
      if (o.landmark === 'agua') {
        const w = new THREE.Mesh(
          new THREE.CircleGeometry(o.r * 0.7, 32),
          new THREE.MeshStandardMaterial({ color: 0x0b2236, roughness: 0.06, metalness: 0.5, transparent: true, opacity: 0.88 }),
        );
        w.rotation.x = -Math.PI / 2;
        w.position.set(o.x, o.f + 0.12, o.z);
        scene.add(w);
        this.water = { x: o.x, z: o.z, r: o.r * 0.7, y: o.f + 0.12 };
        this.light(scene, 0x4a8cff, 7, 13, o.x, o.f + 2.5, o.z);
        for (let k = 0; k < 6; k++) glow(o.x + (R() - 0.5) * o.r, o.f + 0.2, o.z + (R() - 0.5) * o.r, 0x6aa8ff, 1.2, 0.2);
        const dropM = new THREE.MeshStandardMaterial({ color: 0x7ab8e8, roughness: 0.05, transparent: true, opacity: 0.5 });
        for (let k = 0; k < 3; k++) {
          const a = R() * Math.PI * 2, dr = new THREE.Mesh(new THREE.SphereGeometry(0.32 + R() * 0.2, 12, 9), dropM);
          dr.scale.y = 0.82;
          dr.position.set(o.x + Math.cos(a) * o.r * 0.78, o.f + 0.28, o.z + Math.sin(a) * o.r * 0.78);
          dr.userData.noLook = true;
          scene.add(dr);
        }
      }
      if (o.landmark === 'bercario') {
        const grub = new THREE.SphereGeometry(1, 12, 8);
        const gm = new THREE.MeshLambertMaterial({ color: 0xf2e6c8, emissive: 0x5a3c14, emissiveIntensity: 0.55 });
        inst(grub, gm, 40, (put) => {
          for (const p of this.floorPoints(o, 40, R)) {
            dummy.position.set(p.x, p.y + 0.08, p.z);
            dummy.rotation.set(0, R() * 6, (R() - 0.5) * 0.4);
            dummy.scale.set(0.13, 0.11, 0.28);
            dummy.updateMatrix();
            put(dummy.matrix);
          }
        });
        this.light(scene, 0xffd27a, 7, 12, o.x, o.f + 2.2, o.z);
      }
      if (o.landmark === 'carcaca' && o.shell) {
        const sh = o.shell;
        const shell = new THREE.Mesh(
          new THREE.SphereGeometry(sh.r + 0.1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
          new THREE.MeshStandardMaterial({ color: 0x1a2a22, roughness: 0.25, metalness: 0.6 }),
        );
        shell.scale.set(1, 0.8, 1.35);
        shell.position.set(sh.x, o.f - 0.15, sh.z);
        shell.rotation.y = R() * 6;
        scene.add(shell);
        // cabeça, linha entre as asas e barriga clara: lê como besouro morto
        const headM = new THREE.Mesh(new THREE.SphereGeometry(sh.r * 0.42, 12, 8), shell.material);
        headM.scale.set(1, 0.7, 0.8);
        headM.position.set(sh.x + Math.sin(shell.rotation.y) * sh.r * 1.45, o.f + 0.18, sh.z + Math.cos(shell.rotation.y) * sh.r * 1.45);
        scene.add(headM);
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, sh.r * 2.2), new THREE.MeshStandardMaterial({ color: 0x05080a, roughness: 0.6 }));
        seam.position.set(sh.x, o.f + sh.r * 0.72, sh.z);
        seam.rotation.y = shell.rotation.y;
        scene.add(seam);
        const legM = new THREE.MeshStandardMaterial({ color: 0x111814, roughness: 0.4, metalness: 0.4 });
        for (let k = 0; k < 6; k++) {
          const a = shell.rotation.y + (k < 3 ? 0 : Math.PI) + (k % 3 - 1) * 0.6;
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.04, 1.7, 6), legM);
          leg.position.set(sh.x + Math.cos(a) * (sh.r + 0.4), o.f + 0.5, sh.z + Math.sin(a) * (sh.r + 0.4));
          leg.rotation.set(Math.cos(a) * 0.9, 0, -Math.sin(a) * 0.9);
          scene.add(leg);
        }
      }
    }
    // objetos gigantes de escala de inseto perto dos marcos
    this.giantProps(scene, R, density);
  }

  // escala de inseto: objetos humanos gigantes, poucos e perto de marcos.
  // Decorativos encostados na parede/chão: não bloqueiam rota nem colisão.
  giantProps(scene, R, density) {
    const leafM = new THREE.MeshStandardMaterial({ color: 0x3d6626, roughness: 0.75, side: THREE.DoubleSide });
    const dropM = new THREE.MeshStandardMaterial({ color: 0x7ab8e8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.55 });
    const sandM = new THREE.MeshStandardMaterial({ color: 0xb89a68, roughness: 1, flatShading: true });
    const rootM = new THREE.MeshStandardMaterial({ color: this.theme.root, roughness: 1 });
    const capM = new THREE.MeshStandardMaterial({ color: 0xb8281c, roughness: 0.35, metalness: 0.55 });
    const coinM = new THREE.MeshStandardMaterial({ color: 0xd8a828, roughness: 0.25, metalness: 0.85 });
    const woodM = new THREE.MeshStandardMaterial({ color: 0xd8b888, roughness: 0.85 });
    const kinds = ['leaf', 'drop', 'sand', 'root', 'cap', 'coin', 'match', 'leaf', 'sand', 'drop'];
    // embaralha com a seed e corta pela qualidade
    for (let i = kinds.length - 1; i > 0; i--) { const j = (R() * (i + 1)) | 0; [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
    const want = Math.max(4, Math.round(kinds.length * (0.5 + 0.5 * density)));
    const spots = [];
    const anchors = [this.spawnRoom, this.hall, ...(this.landmarks || []), ...this.rooms.filter((o) => o.kind === 'room')];
    for (const o of anchors) {
      if (spots.length >= want) break;
      for (let t = 0; t < 14; t++) {
        const a = R() * Math.PI * 2, d = o.r * (0.55 + R() * 0.25);
        const x = o.x + Math.cos(a) * d, z = o.z + Math.sin(a) * d;
        const y = this.floorNear(x, z, o.f + 0.4, 0.9, 1.4);
        if (y === null || this.field(x, y + 0.8, z) < 0.45) continue;
        if (spots.some((p) => Math.hypot(p.x - x, p.z - z) < 7)) continue;
        spots.push({ x, y, z, a, room: o });
        break;
      }
    }
    spots.forEach((p, i) => {
      const kind = kinds[i % kinds.length];
      const g = new THREE.Group();
      g.position.set(p.x, p.y, p.z);
      g.rotation.y = R() * Math.PI * 2;
      const add = (geo, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz);
        m.userData.noLook = true;
        g.add(m);
        return m;
      };
      const SPH = new THREE.SphereGeometry(1, 14, 10);
      if (kind === 'leaf') {
        // folha caída gigante (ponte/tapete): duas metades com vinco no meio
        const geo = new THREE.CircleGeometry(1, 10);
        add(geo, leafM, -0.55, 0.1, 0, 1.15, 1.7, 1, -Math.PI / 2, 0, 0.18);
        add(geo, leafM, 0.55, 0.1, 0, 1.15, 1.7, 1, -Math.PI / 2, 0, -0.18);
        add(new THREE.CylinderGeometry(0.035, 0.05, 2.6, 5), rootM, 0, 0.06, 0, 1, 1, 1, Math.PI / 2);
      } else if (kind === 'drop') {
        add(SPH, dropM, 0, 0.42, 0, 0.55, 0.48, 0.55);
        add(SPH, new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.7 }), -0.18, 0.72, -0.3, 0.1, 0.07, 0.05);
      } else if (kind === 'sand') {
        const geo = new THREE.IcosahedronGeometry(1, 0);
        add(geo, sandM, 0, 0.3, 0, 0.55, 0.42, 0.5, R(), R() * 3, 0);
        add(geo, sandM, 0.55, 0.16, 0.3, 0.3, 0.24, 0.28, R(), R() * 3, 0);
        add(geo, sandM, -0.5, 0.12, 0.35, 0.22, 0.18, 0.2, R(), R() * 3, 0);
      } else if (kind === 'root') {
        // raiz grossa descendo pela parede da câmara
        add(new THREE.CylinderGeometry(0.2, 0.3, 3.4, 7), rootM, 0, 1.4, 0, 1, 1, 1, 0.5, 0, 0.35);
        add(new THREE.CylinderGeometry(0.08, 0.14, 1.6, 6), rootM, 0.5, 0.7, 0.2, 1, 1, 1, -0.4, 0, -0.7);
      } else if (kind === 'cap') {
        add(new THREE.CylinderGeometry(0.62, 0.68, 0.2, 18), capM, 0, 0.1, 0, 1, 1, 1);
        add(new THREE.TorusGeometry(0.62, 0.05, 6, 20), capM, 0, 0.2, 0, 1, 1, 1, Math.PI / 2);
        add(new THREE.CircleGeometry(0.5, 18), new THREE.MeshStandardMaterial({ color: 0xf0e6d0, roughness: 0.5 }), 0, 0.205, 0, 1, 1, 1, -Math.PI / 2);
      } else if (kind === 'coin') {
        add(new THREE.CylinderGeometry(0.55, 0.55, 0.07, 20), coinM, 0, 0.28, 0, 1, 1, 1, 0.9, 0, 0.25);
        add(new THREE.TorusGeometry(0.4, 0.03, 6, 20), coinM, 0, 0.28, 0.02, 1, 1, 1, 0.9, 0, 0.25);
      } else { // match: palito de fósforo encostado
        add(new THREE.BoxGeometry(0.14, 0.14, 2.4), woodM, 0, 0.35, 0, 1, 1, 1, 0.32);
        add(SPH, new THREE.MeshStandardMaterial({ color: 0xa81810, roughness: 0.5 }), 0, 0.72, -1.12, 0.16, 0.18, 0.22);
      }
      g.traverse((o) => { o.userData.noLook = true; });
      scene.add(g);
    });
    return spots.length;
  }

  light(scene, color, intensity, range, x, y, z) {
    // orçamento de luzes por qualidade: estourou, fica só o brilho (sprite)
    if (this._lightBudget !== undefined && this._lightsUsed >= this._lightBudget) {
      const sp0 = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp0.position.set(x, y, z);
      sp0.scale.set(2.6, 2.6, 2.6);
      scene.add(sp0);
      return sp0;
    }
    this._lightsUsed = (this._lightsUsed || 0) + 1;
    const l = new THREE.PointLight(color, intensity, range, 1.4);
    l.position.set(x, y, z);
    scene.add(l);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending }));
    sp.position.set(x, y, z);
    sp.scale.set(3, 3, 3);
    scene.add(sp);
    return l;
  }
}

class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const K = this.k, V = this.v;
    let i = K.length;
    K.push(key); V.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (K[p] <= key) break;
      K[i] = K[p]; V[i] = V[p];
      i = p;
    }
    K[i] = key; V[i] = val;
  }
  pop() {
    const K = this.k, V = this.v, top = V[0];
    const lk = K.pop(), lv = V.pop();
    if (K.length) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = -1, mk = lk;
        if (l < K.length && K[l] < mk) { m = l; mk = K[l]; }
        if (r < K.length && K[r] < mk) { m = r; mk = K[r]; }
        if (m < 0) break;
        K[i] = K[m]; V[i] = V[m];
        i = m;
      }
      K[i] = lk; V[i] = lv;
    }
    return top;
  }
}

function segDist2D(p, a, b) {
  const vx = b.x - a.x, vz = b.z - a.z, vv = vx * vx + vz * vz || 1e-9;
  const t = clamp(((p.x - a.x) * vx + (p.z - a.z) * vz) / vv, 0, 1);
  return Math.hypot(p.x - a.x - vx * t, p.z - a.z - vz * t);
}

function segDist3(x, y, z, s) {
  const vx = s.bx - s.ax, vy = s.by - s.ay, vz = s.bz - s.az, vv = vx * vx + vy * vy + vz * vz || 1e-9;
  const t = clamp(((x - s.ax) * vx + (y - s.ay) * vy + (z - s.az) * vz) / vv, 0, 1);
  return Math.hypot(x - s.ax - vx * t, y - s.ay - vy * t, z - s.az - vz * t);
}

function shuffle(a, R) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = (R() * (i + 1)) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

let _dirt;
export function dirtTexture() {
  if (_dirt) return _dirt;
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
  return (_dirt = t);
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
