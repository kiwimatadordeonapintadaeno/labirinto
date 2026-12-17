// Tutorial rápido: passo a passo dentro de uma partida de verdade, com o perigo desligado até o fim.
import { MonsterBot, AntBot } from './ai.js';

const hyp = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Tutorial {
  constructor(g, coarse) {
    this.g = g;
    this.c = coarse;
    this.i = 0;
    this.t = 0;
    this.done = false;
    this.el = document.getElementById('tut');
    this.el.hidden = false;
    const L = g.local;
    this.start = { x: L.x, z: L.z, yaw: L.yaw };
    // ninguém mais se mexe até o fim; perigo desligado
    this.saved = new Map();
    for (const e of g.entities) if (e !== L) { this.saved.set(e, e.ctrl); e.ctrl = null; }
    g.nextPing = Infinity;
    g.events.next = Infinity;
    const c = coarse;
    if (g.role === 'ant') {
      // monstro fica parado bem longe até a hora de fugir dele
      let far = null, fd = 0;
      for (const n of g.map.nodes) {
        if (!n.mon || n.narrow || !g.map.reach[n.i]) continue;
        const d = Math.hypot(n.x - L.x, n.y - L.y, n.z - L.z);
        if (d > fd) { fd = d; far = n; }
      }
      if (far) g.place(g.monster, far.x, far.y, far.z);
      this.steps = [
        { text: c ? 'Arraste o joystick (lado esquerdo) para andar' : 'Ande com W A S D', ok: () => hyp(L, this.start) > 4 },
        { text: c ? 'Arraste o lado direito da tela para olhar em volta' : 'Mexa o mouse para olhar em volta', ok: () => (this.turn += Math.abs(L.yaw - this.lastYaw), (this.lastYaw = L.yaw), this.turn > 2.5), init: () => { this.turn = 0; this.lastYaw = L.yaw; } },
        { text: c ? 'Toque CORRER e ande para correr (gasta fôlego)' : 'Segure Shift andando para correr (gasta fôlego)', ok: () => (this.run = L.running ? (this.run || 0) + 1 : this.run || 0) > 25 },
        { text: c ? 'Correndo, toque DESLIZAR: desvia dos golpes do monstro' : 'Correndo, aperte C para deslizar: desvia dos golpes do monstro', ok: () => L.slideT > 0 },
        { text: c ? 'Siga o marcador até um ovo e toque COLETAR sem parar' : 'Siga o marcador até um ovo e aperte E sem parar', ok: () => !!L.egg, mark: () => this.nearestEgg() },
        { text: 'Ovo pesado: leve até a Câmara da Rainha (siga o marcador)', ok: () => g.eggsTaken > 0, mark: () => { const h = g.map.hall; return { x: h.x, y: h.f + 2, z: h.z, text: 'rainha' }; } },
        { text: c ? 'O monstro chegou! Fuja e se esconda num monte de folhas (toque ESCONDER)' : 'O monstro chegou! Fuja e se esconda num monte de folhas (E)', ok: () => !!L.hidden, init: () => this.wakeMonster(), mark: () => this.nearestHide() },
      ];
    } else {
      const prey = g.ants[1];
      this.prey = prey;
      this.steps = [
        { text: c ? 'Arraste o joystick (lado esquerdo) para andar' : 'Ande com W A S D', ok: () => hyp(L, this.start) > 4 },
        { text: c ? 'Toque CORRER: o monstro também corre, mas não carregando' : 'Segure Shift para correr (não dá carregando formiga)', ok: () => (this.run = L.running ? (this.run || 0) + 1 : this.run || 0) > 25 },
        { text: c ? 'Vá até a formiga marcada e toque ATACAR: são 2 golpes para derrubar' : 'Vá até a formiga marcada e clique para atacar: são 2 golpes', ok: () => prey.state === 'down', init: () => this.placePrey(), mark: () => prey.state !== 'down' && { x: prey.x, y: prey.y + 0.9, z: prey.z, text: 'formiga' } },
        { text: c ? 'Toque CARREGAR perto dela' : 'Aperte E perto dela para carregar', ok: () => !!L.carrying },
        { text: 'Siga a linha vermelha até uma parede marcada e enterre (E)', ok: () => prey.state === 'buried' },
        { text: c ? `Use as habilidades: ${g.monster.def.ability.name} e ${g.monster.def.ability2.name}` : `Use as habilidades: Q (${g.monster.def.ability.name}) e R (${g.monster.def.ability2.name})`, ok: () => L.abilityReady > g.now || L.ability2Ready > g.now + 1 },
      ];
    }
    this.steps.push({ text: g.role === 'ant' ? 'Pronto! Agora é pra valer: 7 ovos na rainha e fuja pela saída' : 'Pronto! Agora é pra valer: as formigas vão começar a pegar ovos', ok: () => this.t > 4.5, last: true });
    this.show();
  }

  nearestEgg() {
    const g = this.g, L = g.local;
    let best = null;
    for (const e of g.eggs) if (!e.taken && (!best || hyp(e, L) < hyp(best, L))) best = e;
    return best && { x: best.x, y: best.y + 0.8, z: best.z, text: 'ovo' };
  }

  nearestHide() {
    const g = this.g, L = g.local;
    let best = null;
    for (const h of g.hides) if (!h.ant && (!best || hyp(h, L) < hyp(best, L))) best = h;
    return best && { x: best.x, y: best.y + 1.2, z: best.z, text: 'folhas' };
  }

  wakeMonster() {
    const g = this.g, m = g.monster, L = g.local;
    // aparece a uns 14 m e vem devagar
    let best = null;
    for (const n of g.map.nodes) {
      if (!n.mon || n.narrow || !g.map.reach[n.i]) continue;
      const d = Math.hypot(n.x - L.x, n.z - L.z);
      if (d > 11 && d < 16 && Math.abs(n.y - L.y) < 2 && (!best || Math.abs(d - 13) < Math.abs(best.d - 13))) best = { n, d };
    }
    if (best) g.place(m, best.n.x, best.n.y, best.n.z);
    m.ctrl = new MonsterBot();
    this.slowMon = true;
  }

  placePrey() {
    const g = this.g, L = g.local, a = this.prey;
    let best = null;
    for (const n of g.map.nodes) {
      if (!n.mon || n.narrow) continue;
      const d = Math.hypot(n.x - L.x, n.z - L.z);
      if (d > 5 && d < 9 && Math.abs(n.y - L.y) < 1 && (!best || d < best.d)) best = { n, d };
    }
    if (best) g.place(a, best.n.x, best.n.y, best.n.z);
  }

  show() {
    const s = this.steps[this.i];
    this.el.innerHTML = `<b>Tutorial ${Math.min(this.i + 1, this.steps.length)}/${this.steps.length}</b>${s.text}`;
    s.init && s.init();
    this.t = 0;
  }

  update(dt) {
    if (this.done) return;
    const g = this.g;
    this.t += dt;
    if (this.slowMon) g.monster.slowUntil = g.now + 0.1; // monstro do tutorial é devagar
    const s = this.steps[this.i];
    if (s.ok()) {
      g.sfx.collectTick();
      if (s.last) return this.finish();
      this.i++;
      this.show();
    }
  }

  finish() {
    const g = this.g;
    this.done = true;
    this.slowMon = false;
    this.el.hidden = true;
    for (const [e, c] of this.saved) e.ctrl = c || (e.kind === 'ant' ? new AntBot() : new MonsterBot());
    if (!g.monster.ctrl && g.local !== g.monster) g.monster.ctrl = new MonsterBot();
    g.nextPing = g.now + 25;
    g.events.next = g.now + 60;
    g.monster.calmSince = g.now;
  }

  markers() {
    if (this.done) return [];
    const s = this.steps[this.i];
    const m = s.mark && s.mark();
    return m ? [{ ...m, cls: 'exit' }] : [];
  }
}
