// Online (issue #14): sincroniza a partida entre host e clientes.
// Host roda a simulação inteira (bots, regras, golpes). Cliente roda só o
// próprio boneco (resposta na hora) e recebe o resto em snapshot delta 15 Hz;
// os outros são desenhados ~100 ms atrás, interpolados (sem travar).
// Posição do jogador: o cliente manda e o host aceita enquanto ele está de pé;
// caído/carregado/enterrado/puxado quem manda é o host.
import * as THREE from 'three';
import { AntBot, MonsterBot } from './ai.js';
import { emptyInput } from './controls.js';
import { rng } from './util.js';

const SNAP_EVERY = 1 / 15, INPUT_EVERY = 1 / 20, INTERP = 0.1, FULL_EVERY = 2;
export const MONSTER_SLOT = 5;
const POS = ['x', 'y', 'z', 'yaw', 'pitch'];
const SKIP = new Set(['model', 'ctrl', 'netIn', 'def', 'run', 'kind', 'idx', 'color', 'name', 'alive', 'inGame', 'group', 'outline', 'halo', 'mesh']);
// campos que o próprio jogador prevê enquanto está de pé (host não sobrescreve)
const LOCAL_KEEP = new Set([...POS, 'vy', 'air', 'lift', 'stamina', 'exhausted', 'speedNow', 'stepT', 'prevInteract', 'running', 'carryLookYaw', 'carryLookPitch', 'climb', 'unstickTo', 'dashT', 'slideT', 'lungeT', 'atkT', 'tongueT', 'tongueLen', 'slideVX', 'slideVZ']);
const EDGES = ['attack', 'ability', 'ability2', 'use', 'slide', 'lunge', 'ping', 'next', 'prev'];
const HELD = ['mx', 'mz', 'sprint', 'interact'];
const GLOBALS = ['eggsTaken', 'collapseEnd', 'collapseLen', 'lastStand', 'lastStandWon', 'lastEscapeWin', 'over', 'exitsPowered', 'fury'];

const isPlain = (v) => v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
const lerpAng = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * k; };

// entrada de um jogador remoto, no host: segura os botões até o próximo passo
class NetIn {
  constructor() { this.held = emptyInput(); this.edge = {}; this.presses = 0; this.anyPresses = 0; this.pos = null; this.at = 0; }
  push(m) {
    const i = m.i || {};
    for (const k of HELD) if (k in i) this.held[k] = i[k];
    for (const k of EDGES) if (i[k]) this.edge[k] = true;
    this.presses += +i.presses || 0;
    this.anyPresses += +i.anyPresses || 0;
    if (m.p) this.pos = m.p;
    this.at = performance.now();
  }
  update() {
    const inp = { ...emptyInput(), ...this.held, dyaw: 0, dpitch: 0, presses: this.presses, anyPresses: this.anyPresses };
    for (const k of EDGES) inp[k] = !!this.edge[k];
    this.edge = {}; this.presses = 0; this.anyPresses = 0;
    // sem notícia há 1 s: solta os botões (não sai correndo sozinho)
    if (performance.now() - this.at > 1000) { this.held.mx = this.held.mz = 0; this.held.sprint = this.held.interact = false; }
    return inp;
  }
  after(e) {
    const p = this.pos;
    if (!p || !e.alive || e.pulledBy || e.state === 'carried' || e.climb || e.unstickTo) return;
    e.x = p[0]; e.y = p[1]; e.z = p[2]; e.yaw = p[3]; e.pitch = p[4];
  }
}

function nickTexture(nick) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = '700 34px "Barlow Condensed", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,.85)';
  g.strokeText(nick, 128, 34);
  g.fillStyle = '#ffe9b0';
  g.fillText(nick, 128, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class NetSync {
  // opts: { room, slot, humans: { [slot]: { nick, look, id } } }
  constructor(game, { room, slot, humans }) {
    this.game = game;
    this.room = room;
    this.isHost = room.isHost;
    this.isClient = !room.isHost;
    this.slot = slot;
    this.humans = humans;
    this.looks = {};
    for (const s in humans) this.looks[s] = humans[s].look || {};
    this.handlers = {};
    this.sendT = 0;
    this.fullT = 0;
    this.last = new Map();   // host: obj -> Map(campo -> valor enviado)
    this.buf = new Map();    // cliente: entidade -> amostras [{t, p:[x,y,z,yaw,pitch]}]
    this.latest = new Map(); // cliente: entidade -> pose mais nova do host
    this.acc = { held: {}, edge: {}, presses: 0, anyPresses: 0 };
    this.tags = [];
    game.net = this;
    game.netClient = this.isClient;
    const ents = this.ents();
    // jogadores remotos: sem bot. No host recebem NetIn; no cliente só o local anda.
    for (let s = 0; s < ents.length; s++) {
      const e = ents[s];
      if (e === game.local) continue;
      if (this.isClient) { e.ctrl = null; continue; }
      if (humans[s]) { e.ctrl = null; e.netIn = new NetIn(); }
    }
    for (const s in humans) {
      const e = ents[s];
      if (!e || e === game.local) continue;
      const mat = new THREE.SpriteMaterial({ map: nickTexture(humans[s].nick), transparent: true, depthWrite: false });
      const sp = new THREE.Sprite(mat);
      sp.scale.set(1.1, 0.275, 1);
      sp.renderOrder = 5;
      game.scene.add(sp);
      this.tags.push({ e, sp });
    }
    room.off('msg');
    room.on('msg', (m, from) => this.onMsg(m, from));
    room.on('left', (p) => this.onLeft(p));
  }

  ents() { const g = this.game; return [...g.ants, g.monster]; }
  // API pros eventos do mundo (Muse): host manda pra todos, cliente pro host
  send(type, data) { this.room.send({ t: 'ev', type, data }); }
  on(type, fn) { (this.handlers[type] ||= []).push(fn); }

  refs() {
    const g = this.game, map = new Map(), list = new Map();
    const add = (arr, p) => (arr || []).forEach((o, i) => { map.set(o, p + i); list.set(p + i, o); });
    add(this.ents(), 'e'); add(g.eggs, 'g'); add(g.spots, 's'); add(g.hides, 'h'); add(g.items, 'i');
    this.refMap = map; this.refList = list;
  }
  enc(v, depth = 0) {
    if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
    if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 1000) / 1000 : { $: v > 0 ? 'inf' : '-inf' };
    if (typeof v === 'object') {
      const r = this.refMap.get(v);
      if (r) return { $: r };
      if (depth === 0 && isPlain(v)) {
        const keys = Object.keys(v);
        if (keys.length > 10) return undefined;
        const o = {};
        for (const k of keys) { const x = this.enc(v[k], 1); if (x !== undefined) o[k] = x; }
        return { $o: o };
      }
    }
    return undefined;
  }
  dec(v) {
    if (v === null || typeof v !== 'object') return v;
    if (v.$ === 'inf') return Infinity;
    if (v.$ === '-inf') return -Infinity;
    if (v.$) return this.refList.get(v.$) ?? null;
    if (v.$o) { const o = {}; for (const k in v.$o) o[k] = this.dec(v.$o[k]); return o; }
    return null;
  }

  // ---------- host ----------
  diff(obj, full) {
    let last = this.last.get(obj);
    if (!last) this.last.set(obj, (last = new Map()));
    let out = null;
    for (const k of Object.keys(obj)) {
      if (SKIP.has(k)) continue;
      const v = this.enc(obj[k]);
      if (v === undefined) continue;
      const s = v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
      if (!full && last.get(k) === s) continue;
      last.set(k, s);
      (out ||= {})[k] = v;
    }
    return out;
  }
  snapshot() {
    const g = this.game;
    this.refs();
    this.fullT -= SNAP_EVERY;
    const full = this.fullT <= 0;
    if (full) this.fullT = FULL_EVERY;
    const e = this.ents().map((x) => this.diff(x, full));
    const eg = g.eggs.map((x) => this.diff(x, full));
    const gl = {};
    for (const k of GLOBALS) { const v = this.enc(g[k]); if (v !== undefined) gl[k] = v; }
    this.room.broadcast({ t: 's', now: Math.round(g.now * 1000) / 1000, e, g: eg, w: gl });
  }

  onLeft(p) {
    const g = this.game, ents = this.ents();
    for (const s in this.humans) {
      if (this.humans[s].id !== p.id) continue;
      const e = ents[s];
      delete this.humans[s];
      if (e) {
        e.netIn = null;
        if (this.isHost) e.ctrl = e.kind === 'ant' ? new AntBot(rng(g.seed + 11 + +s)) : new MonsterBot(rng(g.seed + 17));
      }
      const t = this.tags.find((q) => q.e === e);
      if (t) { g.scene.remove(t.sp); this.tags.splice(this.tags.indexOf(t), 1); }
      g.ui.toast(`${p.nick} saiu — um bot assumiu`, 'bad', 3);
      if (this.isHost) this.room.broadcast({ t: 'left', id: p.id, nick: p.nick });
    }
  }

  // ---------- cliente ----------
  localInput(inp) {
    if (!this.isClient) return;
    const a = this.acc;
    for (const k of HELD) a.held[k] = inp[k];
    for (const k of EDGES) if (inp[k]) a.edge[k] = true;
    a.presses += inp.presses || 0;
    a.anyPresses += inp.anyPresses || 0;
  }
  sendInput() {
    const L = this.game.local, a = this.acc;
    const i = { ...a.held, ...a.edge, presses: a.presses, anyPresses: a.anyPresses };
    this.room.send({ t: 'in', i, p: [L.x, L.y, L.z, L.yaw, L.pitch].map((v) => Math.round(v * 1000) / 1000) });
    a.edge = {}; a.presses = 0; a.anyPresses = 0;
  }
  applySnap(m) {
    const g = this.game, L = g.local, ents = this.ents();
    if (!this.refList) this.refs();
    // relógio: segue o do host (tempos de recarga/stun são absolutos)
    const target = m.now + 0.03;
    if (Math.abs(g.now - target) > 0.4) g.now = target; else g.now += (target - g.now) * 0.15;
    (m.e || []).forEach((d, s) => {
      const e = ents[s];
      if (!e) return;
      let pose = this.latest.get(e);
      if (!pose) this.latest.set(e, (pose = POS.map((k) => e[k])));
      if (d) {
        const local = e === L;
        for (const k in d) {
          const pi = POS.indexOf(k);
          if (pi >= 0) { pose[pi] = this.dec(d[k]); continue; }
          if (local && LOCAL_KEEP.has(k) && e.alive && !e.pulledBy) continue;
          e[k] = this.dec(d[k]);
        }
      }
      if (e !== L) {
        let b = this.buf.get(e);
        if (!b) this.buf.set(e, (b = []));
        b.push({ t: m.now, p: pose.slice() });
        if (b.length > 30) b.shift();
      }
    });
    (m.g || []).forEach((d, i) => {
      const egg = g.eggs[i];
      if (!egg || !d) return;
      for (const k in d) egg[k] = this.dec(d[k]);
      egg.group.visible = !egg.taken && !egg.delivered;
      egg.group.position.set(egg.x, egg.floor ?? egg.y - 0.27, egg.z);
    });
    for (const a of g.ants) {
      if (!a.model) continue;
      if (a.egg && !a.model.eggMesh) g.makeEggMesh(a);
      if (a.model.eggMesh) a.model.eggMesh.visible = !!a.egg;
    }
    const w = m.w || {};
    if ('eggsTaken' in w) g.eggsTaken = w.eggsTaken;
    if (w.fury && !g.fury) { g.fury = true; g.juice.banner('🔥 FÚRIA DO MONSTRO!', '#ff5a4a', 'ele sabe onde vocês estão'); g.sfx.lungeWarn?.(); }
    if (w.exitsPowered && !g.exitsPowered) {
      g.powerExits();
      g.juice.banner(g.role === 'ant' ? 'SAÍDAS LIBERADAS!' : 'ELAS VÃO FUGIR!', g.role === 'ant' ? '#58ffc8' : '#ff5a4a', 'encostou na saída, fugiu; todas escapam ou morrem');
    }
    if ('collapseEnd' in w) g.collapseEnd = this.dec(w.collapseEnd);
    if ('collapseLen' in w) g.collapseLen = w.collapseLen;
    if (w.lastStand && !g.lastStand) {
      g.juice.banner('ÚLTIMA FORMIGA', '#ff5a4a', g.role === 'monster' ? 'pegue ela em 5:00 ou você perde' : 'sobreviva 5:00 e o monstro perde');
      g.sfx.lungeWarn?.();
    }
    if ('lastStand' in w) g.lastStand = this.dec(w.lastStand);
    if ('lastStandWon' in w) g.lastStandWon = w.lastStandWon;
    if ('lastEscapeWin' in w) g.lastEscapeWin = w.lastEscapeWin;
    if (w.over && !g.over) this.clientEnd();
  }
  clientEnd() {
    const g = this.game;
    g.over = true;
    const r = g.results();
    const won = g.role === 'ant' ? r.antsWin : !r.antsWin;
    g.ui.endFx?.(won ? 'win' : 'lose');
    g.juice.banner(r.antsWin ? (r.lastEscape ? 'A ÚLTIMA ESCAPOU!' : r.lastStand ? 'A ÚLTIMA SOBREVIVEU!' : 'TODAS ESCAPARAM!') : 'O PREDADOR VENCEU', r.antsWin ? '#58ffc8' : '#ff5a4a', `${r.escaped} escaparam · ${r.caught} capturadas`);
    setTimeout(() => g.onEnd(g.results()), 2200);
  }

  onMsg(m, from) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'ev') { for (const f of this.handlers[m.type] || []) f(m.data, from); return; }
    if (this.isHost) {
      if (m.t !== 'in') return;
      const s = Object.keys(this.humans).find((k) => this.humans[k].id === from);
      const e = s !== undefined ? this.ents()[s] : null;
      if (e && e.netIn) e.netIn.push(m);
      return;
    }
    if (m.t === 's') this.applySnap(m);
    else if (m.t === 'left') this.onLeft({ id: m.id, nick: m.nick });
  }

  // todo quadro, antes de desenhar
  frame(dt) {
    const g = this.game;
    this.sendT -= dt;
    if (this.sendT <= 0) {
      this.sendT += this.isHost ? SNAP_EVERY : INPUT_EVERY;
      if (this.sendT < 0) this.sendT = 0;
      if (this.isHost) this.snapshot(); else this.sendInput();
    }
    if (this.isClient) {
      const rt = g.now - INTERP;
      for (const [e, b] of this.buf) {
        if (!b.length) continue;
        let i = b.length - 1;
        while (i > 0 && b[i - 1].t > rt) i--;
        const s1 = b[i], s0 = b[i - 1] || s1;
        const k = s1.t > s0.t ? Math.min(1, Math.max(0, (rt - s0.t) / (s1.t - s0.t))) : 1;
        if (e.state === 'carried' && e !== g.local) continue; // segue a boca do monstro no sim
        e.x = s0.p[0] + (s1.p[0] - s0.p[0]) * k;
        e.y = s0.p[1] + (s1.p[1] - s0.p[1]) * k;
        e.z = s0.p[2] + (s1.p[2] - s0.p[2]) * k;
        e.yaw = lerpAng(s0.p[3], s1.p[3], k);
        e.pitch = s0.p[4] + (s1.p[4] - s0.p[4]) * k;
      }
      // próprio boneco fora de controle (caído, carregado, enterrado, puxado): vai pra pose do host
      const L = g.local, p = this.latest.get(L);
      if (p && (!L.alive || L.pulledBy) && L.state !== 'carried') {
        const k = Math.min(1, dt * 12);
        L.x += (p[0] - L.x) * k; L.y += (p[1] - L.y) * k; L.z += (p[2] - L.z) * k;
      }
    }
    for (const t of this.tags) {
      const e = t.e, root = e.model && e.model.root;
      const show = !!root && root.visible !== false && e.state !== 'buried' && e.state !== 'caught' && e.state !== 'escaped' && !e.hidden && !e.camo;
      t.sp.visible = show;
      if (show) t.sp.position.set(e.x, e.y + (e.kind === 'monster' ? (e.eye || 1) + 0.7 : 0.8), e.z);
    }
  }

  dispose() {
    for (const t of this.tags) { t.sp.material.map?.dispose(); t.sp.material.dispose(); }
    this.tags = [];
  }
}
