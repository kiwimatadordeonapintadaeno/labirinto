// Som 100% gerado (Web Audio): ambiente do subsolo, coração, passos e efeitos.
// Silêncio é a base: música só entra no perigo/perseguição, baixa; passos,
// respiração e arranhões ficam em destaque. Volumes vêm de settings.js
// (buses master/music/sfx); legendas são opcionais via `onCaption(texto, dir)`.
import { settings, onSettings } from './settings.js';
import { AUDIO_ASSETS } from './audio-assets.js';

// v1.6.0: volume do loop de proximidade pela distância do monstro (m).
// >=26 m inaudível; <=4 m máximo 0,62 (o arquivo já vem -3 dB; RMS alto).
// Curva potência 1,8: sobe devagar longe e aperta de perto, sem degraus.
export function proximityGain(d) {
  if (!isFinite(d) || d >= 26) return 0;
  const k = Math.min(1, Math.max(0, (26 - d) / 22));
  return 0.62 * Math.pow(k, 1.8);
}
export const PROXIMITY_MONSTER_GAIN = 0.1; // jogador monstro: presença constante baixa, sem radar

// v1.8.2 passo-som medido (Pacote 2): monstro andando devagar quase não
// entrega posição — só <9 m e baixo, sem legenda. Correndo, em investida
// ou carregando presa, <22 m em volume cheio (com legenda). Camuflado: nada.
// Retorna o fator de volume do passo (0 = silencioso).
export function monsterStepGain(d, { camo = false, running = false, carrying = false, lunging = false } = {}) {
  if (camo || !isFinite(d)) return 0;
  if (running || carrying || lunging) return d < 22 ? 1 : 0;
  return d < 9 ? 0.35 : 0;
}

export class Sfx {
  constructor() {
    this.ctx = null;
    this.beatT = 0;
    this.volumes = { master: settings.volMaster, music: settings.volMusic, sfx: settings.volSfx, muted: settings.muted };
    this.onCaption = null; // (texto, direçãoRelativaRad|undefined) => void
    this._capAt = {};
    onSettings(() => this.applySettings());
  }

  // API de volumes: aceita o objeto de settings ou {master, music, sfx, muted}
  setVolumes(v = {}) {
    if ('volMaster' in v || 'volMusic' in v || 'volSfx' in v) {
      this.volumes = { master: v.volMaster ?? this.volumes.master, music: v.volMusic ?? this.volumes.music, sfx: v.volSfx ?? this.volumes.sfx, muted: !!v.muted };
    } else {
      this.volumes = { ...this.volumes, ...v };
    }
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const cl = (x) => Math.min(1, Math.max(0, Number(x) || 0));
    this.master.gain.setTargetAtTime(this.volumes.muted ? 0 : cl(this.volumes.master), t, 0.03);
    this.musicBus.gain.setTargetAtTime(cl(this.volumes.music), t, 0.03);
    this.sfxBus.gain.setTargetAtTime(cl(this.volumes.sfx), t, 0.03);
  }
  applySettings(s = settings) { this.setVolumes(s); }

  caption(text) {
    if (!this.onCaption || !settings.captions) return;
    const now = performance.now();
    if (now - (this._capAt[text] || 0) < 2200) return; // sem repetir a mesma legenda
    this._capAt[text] = now;
    try { this.onCaption(text, this._capDir); } catch {}
  }

  start() {
    if (this.ctx) {
      this.ctx.resume?.();
      return;
    }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return;
    }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.connect(c.destination);
    this.musicBus = c.createGain();
    this.musicBus.connect(this.master);
    this.sfxBus = c.createGain();
    this.sfxBus.connect(this.master);
    this.applySettings();
    // ruído marrom em loop -> zumbido grave de terra
    const len = c.sampleRate * 4, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = last * 3.5;
    }
    this.noiseBuf = buf;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 160;
    const g = c.createGain();
    g.gain.value = 0; // o zumbido de terra só toca dentro da partida
    src.connect(lp).connect(g).connect(this.sfxBus);
    src.start();
    this.amb = g;
    this.playing = false;
  }

  // dentro da partida (true) ou nos menus (false): liga/desliga ambiente e música tensa
  play(on) {
    this.playing = on;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.amb.gain.setTargetAtTime(on ? 0.32 : 0, t, on ? 0.6 : 0.15);
    if (this.ten) this.ten.g.gain.setTargetAtTime(0, t, 0.15);
    if (!on) {
      this.musicOff();
      if (this.prox) this.prox.g.gain.setTargetAtTime(0, t, 0.2);
    } else { this.ensureProximity(); this.decodeAsset('capture'); } // pré-decodifica na partida, não no menu
  }

  // ---------- v1.6.0: arquivos do Mateus (MP3 embutido, decode preguiçoso) ----------
  decodeAsset(name) {
    if (!this.ctx) return Promise.resolve(null);
    this._buffers = this._buffers || {};
    if (this._buffers[name]) return Promise.resolve(this._buffers[name]);
    this._decoding = this._decoding || {};
    if (!this._decoding[name]) {
      const b64 = AUDIO_ASSETS[name].data.replace(/\s+/g, '');
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      this._decoding[name] = this.ctx.decodeAudioData(bytes.buffer)
        .then((buf) => (this._buffers[name] = buf))
        .catch(() => null);
    }
    return this._decoding[name];
  }

  // som de captura/jumpscare: volume cheio p/ a vítima, posicional p/ os
  // outros (via at()). O susto visual dura ~1,5 s; o som (4,9 s) continua
  // desvanecendo enquanto o monstro carrega — sem travar o jogo.
  capture(vol = 0.95) {
    this.caption('[o monstro capturou uma formiga]');
    if (!this.ctx) return;
    const out = this.out || this.sfxBus || this.master;
    this.decodeAsset('capture').then((buf) => {
      if (!buf || !this.ctx) return;
      const c = this.ctx, t = c.currentTime;
      const src = c.createBufferSource();
      src.buffer = buf;
      const g = c.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.setValueAtTime(vol, t + 2.2);
      g.gain.exponentialRampToValueAtTime(0.001, t + Math.min(buf.duration, 4.9));
      src.connect(g).connect(out);
      src.start(t);
    });
  }

  ensureProximity() {
    if (!this.ctx || this.prox || this._proxStarting) return;
    this._proxStarting = true;
    this.decodeAsset('proximity').then((buf) => {
      this._proxStarting = false;
      if (!buf || !this.ctx || this.prox) return;
      const c = this.ctx;
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true; // crossfade nas pontas já aplicado na conversão
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 12000;
      const g = c.createGain();
      g.gain.value = 0;
      src.connect(lp).connect(g).connect(this.sfxBus);
      src.start();
      this.prox = { src, lp, g };
    });
  }

  // chamado todo frame pela partida: gain 0..0,62, muffle 0..1 (terra no meio)
  proximity(gain, muffle = 0) {
    if (!this.ctx || !this.playing) return;
    this.ensureProximity();
    if (!this.prox) return;
    const t = this.ctx.currentTime;
    this.prox.g.gain.setTargetAtTime(Math.min(0.7, Math.max(0, gain || 0)), t, 0.18);
    this.prox.lp.frequency.setTargetAtTime(muffle > 0 ? 650 : 12000, t, 0.25);
  }

  // ---------- som com direção ----------
  // ouvido acompanha a câmera
  listen(cam) {
    if (!this.ctx) return;
    const L = this.ctx.listener, p = cam.getWorldPosition(this._p || (this._p = cam.position.clone()));
    const d = cam.getWorldDirection(this._d || (this._d = cam.position.clone()));
    this._ear = { x: p.x, z: p.z, fx: d.x, fz: d.z };
    if (L.positionX) {
      const t = this.ctx.currentTime;
      L.positionX.setValueAtTime(p.x, t); L.positionY.setValueAtTime(p.y, t); L.positionZ.setValueAtTime(p.z, t);
      L.forwardX.setValueAtTime(d.x, t); L.forwardY.setValueAtTime(d.y, t); L.forwardZ.setValueAtTime(d.z, t);
      L.upX.setValueAtTime(0, t); L.upY.setValueAtTime(1, t); L.upZ.setValueAtTime(0, t);
    } else {
      L.setPosition(p.x, p.y, p.z);
      L.setOrientation(d.x, d.y, d.z, 0, 1, 0);
    }
  }

  // toca o que fn() gerar vindo do ponto (x,y,z); muffle 0..1 = abafado pela terra
  at(x, y, z, muffle, fn) {
    if (!this.ctx) return;
    const c = this.ctx;
    const p = c.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 2.5;
    p.rolloffFactor = 1.1;
    p.maxDistance = 80;
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
    let head = p;
    if (muffle > 0) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 900 - muffle * 650;
      f.connect(p);
      head = f;
    }
    p.connect(this.sfxBus);
    const prev = this.out, prevDir = this._capDir;
    this.out = head;
    if (this._ear) {
      // mesma convenção do game/ui.caption: atan2(dx,dz)-yaw (frente = π)
      const yaw = Math.atan2(-this._ear.fx, -this._ear.fz);
      this._capDir = Math.atan2(x - this._ear.x, z - this._ear.z) - yaw;
    }
    try { fn(); } finally { this.out = prev; this._capDir = prevDir; }
    setTimeout(() => { try { p.disconnect(); head !== p && head.disconnect(); } catch {} }, 5000);
  }

  // ---------- música tensa: só no perigo (k 0..1), silêncio como base ----------
  // trilha da partida: batida, baixo e arpejo em lá menor; acelera e sobe conforme o monstro chega perto (k 0..1)
  tension(dt, k) {
    if (!this.ctx || !this.playing) return;
    const c = this.ctx;
    if (!this.ten) {
      const g = c.createGain();
      g.gain.value = 0;
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 4;
      g.connect(comp).connect(this.musicBus);
      this.ten = { g, k: 0, next: c.currentTime + 0.1, step: 0, bar: 0 };
    }
    const m = this.ten;
    k = Math.min(1, Math.max(0, k || 0));
    m.k = Math.max(0, m.k + (k - m.k) * Math.min(1, dt * 1.2));
    const t = c.currentTime;
    // silêncio como base: só entra com perigo de verdade, e baixo
    m.g.gain.setTargetAtTime(m.k < 0.22 ? 0 : (m.k - 0.22) * 0.28, t, 0.3);
    const bpm = 112 + m.k * 56;
    const st = 60 / bpm / 4; // semicolcheia
    // acordes: Lám - Fá - Dó - Sol
    const ROOT = [55, 43.65, 65.41, 49];
    const CH = [[220, 261.6, 329.6], [174.6, 220, 261.6], [261.6, 329.6, 392], [196, 246.9, 293.7]];
    if (m.next < t) m.next = t + 0.02;
    const prev = this.out;
    this.out = m.g;
    while (m.next < t + 0.15) {
      const d = m.next - t, s = m.step % 16, bar = m.bar % 4, K = m.k;
      // bumbo / caixa / chimbal
      if (s % 4 === 0 || (K > 0.55 && s === 10)) this.tone(150, 0.16, 'sine', 0.55, -105, d);
      if (s === 4 || s === 12) { this.noise(0.14, 1800, 0.32, 0.9, d); this.tone(190, 0.08, 'triangle', 0.12, -60, d); }
      if (K > 0.7 && (s === 15 || s === 7)) this.noise(0.06, 1800, 0.14, 1, d);
      if (s % 2 === 0 || K > 0.4) this.noise(0.035, 8000, s % 4 === 2 ? 0.1 : 0.05, 5, d);
      // baixo pulsando com salto de oitava
      const r = ROOT[bar];
      if ([0, 3, 6, 8, 11, 14].includes(s)) this.tone(s === 8 || s === 14 ? r * 2 : r, st * 1.6, 'sawtooth', 0.16 + K * 0.06, 0, d);
      // arpejo (entra quando o perigo sobe)
      if (K > 0.25 && s % 2 === 0) {
        const n = CH[bar][(s / 2) % 3] * (s >= 8 ? 2 : 1);
        this.tone(n, st * 1.4, 'square', 0.025 + K * 0.035, 0, d);
      }
      // acorde longo no começo de cada compasso
      if (s === 0) for (const f of CH[bar]) this.tone(f / 2, st * 15, 'triangle', 0.03 + K * 0.02, 0, d);
      // sirene subindo bem perto
      if (K > 0.8 && s === 0 && bar === 3) this.tone(440, st * 16, 'sawtooth', 0.04, 440, d);
      m.next += st;
      m.step++;
      if (m.step % 16 === 0) m.bar++;
    }
    this.out = prev;
  }

  // respiração rouca do monstro
  growl() {
    this.caption('[respiração do monstro]');
    this.noise(0.9, 170, 0.45, 2.5);
    this.tone(64, 0.9, 'sawtooth', 0.2, -18);
    this.noise(0.6, 420, 0.16, 4, 0.5);
  }
  // v1.5.0: investida é pulo imediato (sem antecipação) — whoosh + pouso
  lungeJump() {
    this.caption('[o monstro pulou]');
    this.noise(0.28, 700, 0.35, 0.9);
    this.tone(140, 0.25, 'sawtooth', 0.14, 260);
  }
  // transição de tela: terra caindo e assentando
  whoosh() { this.noise(0.32, 600, 0.22, 0.7); this.noise(0.22, 1500, 0.1, 1.2, 0.06); }
  ping() { this.tone(1180, 0.09, 'sine', 0.14); this.tone(1580, 0.14, 'sine', 0.12, 0, 0.09); }
  pingAlarm() { this.tone(880, 0.1, 'square', 0.08); this.tone(660, 0.16, 'square', 0.08, 0, 0.11); }
  stunRing() { [1320, 1760, 1480].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.08, -200, 0.05 + i * 0.07)); }
  thud() { this.noise(0.25, 160, 0.35, 0.8); this.tone(60, 0.2, 'sine', 0.22, -20); }
  landThud() { this.noise(0.16, 220, 0.4, 0.8); this.tone(70, 0.16, 'sine', 0.25, -25); }
  // folha rasgando / galho lascando a cada golpe
  tearLeaf() { this.noise(0.14, 2600, 0.3, 2.5); this.noise(0.1, 1400, 0.2, 2, 0.04); }
  crackWood() { this.noise(0.08, 1100, 0.35, 4); this.noise(0.07, 700, 0.3, 4, 0.05); }
  // arranhando a terra do outro lado da parede
  scratch() {
    this.caption('[arranhões]');
    for (let i = 0; i < 7; i++) this.noise(0.08 + Math.random() * 0.08, 700 + Math.random() * 900, 0.22, 3, i * 0.13 + Math.random() * 0.05);
    this.noise(1.2, 1600, 0.06, 1, 0.5);
  }
  // grito de uma formiga sendo pega
  antScream() {
    this.caption('[grito de formiga]');
    this.tone(1700, 0.55, 'sawtooth', 0.22, -700);
    this.tone(2300, 0.45, 'square', 0.1, -1100, 0.05);
    this.noise(0.6, 2900, 0.25, 1.2);
  }
  // golpe recebido
  ouch() { this.tone(300, 0.25, 'square', 0.12, -150); }

  env(node, t, a, peak, dec) {
    if (!(peak > 0) || !isFinite(peak)) peak = 0.0002;
    node.gain.setValueAtTime(0.0001, t);
    node.gain.exponentialRampToValueAtTime(peak, t + a);
    node.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }

  tone(freq, dur, type = 'sine', vol = 0.3, slide = 0, delay = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    this.env(g, t, 0.005, vol, dur);
    o.connect(g).connect(this.out || this.sfxBus || this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noise(dur, freq, vol = 0.3, q = 1, delay = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    this.env(g, t, 0.004, vol, dur);
    s.connect(f).connect(g).connect(this.out || this.sfxBus || this.master);
    s.start(t, Math.random() * 3);
    s.stop(t + dur + 0.05);
  }

  // intensidade 0..1 conforme o monstro se aproxima
  heart(dt, k) {
    if (!this.ctx || k <= 0) {
      this.beatT = 0;
      return;
    }
    this.beatT -= dt;
    if (this.beatT <= 0) {
      this.beatT = 60 / (70 + k * 90);
      const v = 0.25 + k * 0.55;
      this.tone(58, 0.16, 'sine', v, -20);
      this.tone(52, 0.18, 'sine', v * 0.8, -15, 0.16);
    }
  }

  // música de perseguição: drone dissonante + batida que acelera (k 0..1)
  chase(dt, k) {
    if (!this.ctx) return;
    const c = this.ctx;
    if (!this.mus) {
      const g = c.createGain();
      g.gain.value = 0;
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      g.connect(lp).connect(this.musicBus);
      for (const [f, type] of [[55, 'sawtooth'], [58.3, 'sawtooth'], [110, 'triangle'], [164.8, 'triangle'], [233.1, 'sine']]) {
        const o = c.createOscillator();
        o.type = type;
        o.frequency.value = f;
        const og = c.createGain();
        og.gain.value = f > 200 ? 0.05 : 0.12;
        o.connect(og).connect(g);
        o.start();
      }
      this.mus = { g, lp, k: 0, beatT: 0, n: 0 };
    }
    const m = this.mus;
    m.k += (k - m.k) * Math.min(1, dt * (k > m.k ? 3 : 0.6));
    m.g.gain.setTargetAtTime(m.k < 0.3 ? 0 : (m.k - 0.3) * 0.12, c.currentTime, 0.1);
    m.lp.frequency.setTargetAtTime(400 + m.k * 2200, c.currentTime, 0.2);
    if (m.k < 0.3) return;
    m.beatT -= dt;
    if (m.beatT <= 0) {
      m.beatT = 60 / (100 + m.k * 70) / 2;
      m.n++;
      const prev = this.out;
      this.out = m.g;
      if (m.n % 2) this.noise(0.12, 90, 0.25 * m.k, 0.8);
      else this.noise(0.05, 4500, 0.06 * m.k, 3);
      if (m.n % 8 === 0) this.tone(m.n % 16 ? 233 : 247, 0.5, 'sawtooth', 0.05 * m.k, -20);
      this.out = prev;
    }
  }

  musicOff() {
    if (!this.mus) return;
    this.mus.k = 0;
    this.mus.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
  }

  // ruídos do subsolo de vez em quando: gotas, terra caindo, arranhões e estalos ao longe
  ambient(dt) {
    if (!this.ctx) return;
    this.ambT = (this.ambT ?? 3) - dt;
    if (this.ambT > 0) return;
    this.ambT = 4 + Math.random() * 9;
    const r = Math.random();
    if (r < 0.3) {
      // gota
      const f = 1200 + Math.random() * 800;
      this.tone(f, 0.12, 'sine', 0.06, f * 0.8);
      if (Math.random() < 0.5) this.tone(f * 0.9, 0.1, 'sine', 0.04, f * 0.6, 0.9 + Math.random());
    } else if (r < 0.55) {
      // terra escorrendo
      for (let i = 0; i < 6; i++) this.noise(0.06 + Math.random() * 0.1, 1200 + Math.random() * 1500, 0.05, 2, i * 0.05 + Math.random() * 0.1);
    } else if (r < 0.8) {
      // arranhado longe (algo andando)
      for (let i = 0; i < 4; i++) this.noise(0.15, 500 + Math.random() * 300, 0.05, 3, i * 0.22);
    } else {
      // estalos de raiz
      this.noise(0.05, 2500, 0.1, 6);
      this.noise(0.05, 2000, 0.07, 6, 0.18);
      this.tone(140, 0.6, 'triangle', 0.04, -40, 0.1);
    }
  }

  // susto: grito estridente
  scream() {
    this.caption('[grito do monstro]');
    this.tone(1400, 0.7, 'sawtooth', 0.4, -900);
    this.tone(1900, 0.6, 'square', 0.25, -1300);
    this.noise(0.9, 2400, 0.6, 0.6);
    this.tone(60, 0.9, 'sawtooth', 0.4, -30);
  }

  step(monster, gain = 1) {
    if (monster) {
      if (gain >= 1) this.caption('[passos pesados]'); // passo baixo não vira radar por legenda
      this.noise(0.09, 300 + Math.random() * 120, 0.34 * gain, 2);
    } else this.noise(0.04, 2400 + Math.random() * 800, 0.06, 4);
  }
  // v2.0.9: passo da formiga correndo, alto o bastante pra jogadora sentir que faz barulho
  runStep() {
    this.noise(0.07, 1300 + Math.random() * 700, 0.2, 2.2);
    this.tone(95 + Math.random() * 20, 0.06, 'sine', 0.09, -30);
  }
  rollTick() { this.tone(1400 + Math.random() * 300, 0.03, 'square', 0.025); } // v2.3.6 roleta do sorteio
  revealAnt() { [523, 784, 1047].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.16, 0, i * 0.05)); this.noise(0.2, 3000, 0.08, 2); }
  revealMonster() { this.tone(55, 0.9, 'sawtooth', 0.3, -25); this.noise(0.7, 180, 0.45, 0.7); this.tone(330, 0.5, 'square', 0.08, -220, 0.05); }
  collectTick() { this.tone(900 + Math.random() * 200, 0.05, 'triangle', 0.04); }
  collect() {
    [660, 880, 1320].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.18, 0, i * 0.09));
  }
  hit() {
    this.noise(0.4, 900, 0.6, 0.7);
    this.tone(140, 0.5, 'sawtooth', 0.25, -90);
  }
  swing() { this.noise(0.18, 1800, 0.25, 1.5); }
  web() { this.noise(0.5, 4000, 0.15, 6); this.tone(320, 0.4, 'triangle', 0.08, 300); }
  tongue() { this.tone(220, 0.3, 'square', 0.12, 500); this.noise(0.25, 1200, 0.2, 3); }
  jump() { this.tone(3800, 0.08, 'square', 0.06); this.tone(4200, 0.08, 'square', 0.06, 0, 0.1); this.noise(0.3, 600, 0.3, 1); }
  camo() { this.tone(500, 0.6, 'sine', 0.12, -350); }
  skitter() { for (let i = 0; i < 4; i++) this.noise(0.03, 2600 + Math.random() * 900, 0.05, 5, i * 0.07); } // patinhas da lacraia no buraco
  exit() {
    [392, 523, 659, 784].forEach((f, i) => this.tone(f, 0.9, 'sine', 0.15, 0, i * 0.18));
  }
  caught() {
    this.tone(220, 1.2, 'sawtooth', 0.2, -170);
    this.noise(1.0, 300, 0.4, 0.5);
  }
  rumble(v = 0.4) { this.noise(1.6, 90, v, 0.7); this.noise(0.5, 300, v * 0.4, 1, 0.3); }
  hatch() { this.tone(260, 0.5, 'triangle', 0.15, 120); this.noise(0.4, 900, 0.15, 2); }
  pickup() { this.tone(700, 0.08, 'triangle', 0.1, 300); }
  throwIt() { this.noise(0.2, 2500, 0.12, 2); }
  clack() { this.noise(0.12, 1800, 0.4, 3); this.noise(0.12, 1500, 0.3, 3, 0.15); }
  splat() { this.noise(0.35, 500, 0.3, 1); }
  spore() { this.noise(0.5, 3000, 0.25, 0.8); this.tone(1200, 0.4, 'sine', 0.12, -700); }
  croak() { this.tone(95, 0.5, 'sawtooth', 0.35, 30); this.tone(80, 0.45, 'square', 0.2, 20, 0.45); this.noise(0.9, 150, 0.4, 0.8); }
  vibrate() { for (let i = 0; i < 6; i++) this.tone(180 + i * 15, 0.12, 'triangle', 0.08, 40, i * 0.07); }
  charge() { this.noise(0.8, 400, 0.35, 0.6); for (let i = 0; i < 10; i++) this.noise(0.04, 2500, 0.08, 4, i * 0.07); }
  sting2() { this.tone(1800, 0.12, 'sawtooth', 0.1, -900); this.noise(0.15, 3000, 0.15, 3); }
  buzz(dur = 1.4) { this.tone(210, dur, 'sawtooth', 0.12, 20); this.tone(214, dur, 'sawtooth', 0.1, -15); }
  sting() { this.tone(70, 1.4, 'sawtooth', 0.35, -30); this.noise(0.8, 200, 0.3, 0.6); }
}
