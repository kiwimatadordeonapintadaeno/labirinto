// Som 100% gerado (Web Audio): ambiente do subsolo, coração, passos e efeitos.
export class Sfx {
  constructor() {
    this.ctx = null;
    this.beatT = 0;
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
    this.master.gain.value = 0.8;
    this.master.connect(c.destination);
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
    g.gain.value = 0.5;
    src.connect(lp).connect(g).connect(this.master);
    src.start();
    this.amb = g;
  }

  env(node, t, a, peak, dec) {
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
    o.connect(g).connect(this.master);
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
    s.connect(f).connect(g).connect(this.master);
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

  step(monster) {
    if (monster) this.noise(0.09, 300 + Math.random() * 120, 0.22, 2);
    else this.noise(0.04, 2400 + Math.random() * 800, 0.05, 4);
  }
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
  buzz() { this.tone(210, 1.4, 'sawtooth', 0.12, 20); this.tone(214, 1.4, 'sawtooth', 0.1, -15); }
  sting() { this.tone(70, 1.4, 'sawtooth', 0.35, -30); this.noise(0.8, 200, 0.3, 0.6); }
}
