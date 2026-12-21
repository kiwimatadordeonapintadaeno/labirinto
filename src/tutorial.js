// Tutorial curto e pulável (botão "Pular tutorial" ou tecla P, via main):
// passo a passo dentro de uma partida de verdade, com o perigo controlado.
// Formiga: martelar (ou segurar) para pegar ovo -> entregar -> fugir/esconder lendo o
// coração -> resgatar uma colega caída. Monstro: derrubar -> carregar ->
// enterrar -> defender o resgate. Segurar é eficiente; nada de apertar rápido.
import { MonsterBot, AntBot } from './ai.js';
import { settings } from './settings.js';
import { ANT } from './config.js';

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
    if (g.events) g.events.next = Infinity;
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
      this.rescuee = g.ants.find((a) => a !== L) || null;
      this.steps = [
        { text: c ? 'Arraste o joystick para andar e o outro lado da tela para olhar' : 'Ande com W A S D e olhe com o mouse', ok: () => hyp(L, this.start) > 3.5 },
        { text: c ? (settings.sprintPush ? 'Empurre o joystick até o fim para correr e toque no botão de deslizar (seta curvada) correndo' : 'Toque CORRER e, correndo, toque no botão de deslizar (seta curvada)') : 'Segure Shift para correr e, correndo, aperte C (ou Espaço) para deslizar', ok: () => L.slideT > 0 },
        { text: c ? 'Siga o marcador até um ovo e MARTELE COLETAR até pegar (segurar também vai, mais devagar)' : 'Siga o marcador até um ovo e MARTELE E até pegar (segurar também vai, mais devagar)', ok: () => !!L.egg, mark: () => this.nearestEgg() },
        { text: 'Ovo pesado: leve até a Câmara da Rainha (siga o marcador). São 7 ovos no total', ok: () => g.eggsTaken > 0, mark: () => { const h = g.map.hall; return { x: h.x, y: h.f + 2, z: h.z, text: 'rainha' }; } },
        { text: c ? 'Olhos vermelhos no escuro = monstro vindo. Ouça o coração, fuja pelas frestas violeta (só formiga passa, sempre têm saída) e se esconda nas folhas (ESCONDER)' : 'Olhos vermelhos no escuro = monstro vindo. Ouça o coração, fuja pelas frestas violeta (só formiga passa, sempre têm saída) e se esconda nas folhas (E)', ok: () => !!L.hidden, init: () => this.wakeMonster(), mark: () => this.nearestHide() },
        { text: c ? 'Uma colega caiu! Saia do esconderijo, chegue perto e MARTELE AJUDAR para levantar' : 'Uma colega caiu! Saia do esconderijo (E), chegue perto e MARTELE E para levantar', ok: () => !this.rescuee || this.rescuee.state !== 'down', init: () => this.stageRescue(), mark: () => this.rescuee && this.rescuee.state === 'down' && { x: this.rescuee.x, y: this.rescuee.y + 0.9, z: this.rescuee.z, text: 'colega caída' } },
        { text: c ? 'Se o monstro te derrubar, ele te AGARRA direto (jumpscare!) — aperte TODOS os botões bem rápido pra se debater e se soltar (colega não salva carregada). Caída no chão (quando ele já carrega outra): siga as migalhas brilhantes no chão (cada vez mais juntas) até os cogumelos e MARTELE CURAR para levantar sozinha' : 'Se o monstro te derrubar, ele te AGARRA direto (jumpscare!) — aperte TODOS os botões bem rápido pra se debater e se soltar (colega não salva carregada). Caída no chão (quando ele já carrega outra): siga as migalhas brilhantes no chão (cada vez mais juntas) até os cogumelos e MARTELE E para levantar sozinha', ok: () => this.t > 5 },
      ];
    } else {
      const prey = g.ants[1];
      this.prey = prey;
      this.steps = [
        { text: c ? 'Arraste o joystick para andar e o outro lado da tela para olhar' : 'Ande com W A S D e olhe com o mouse', ok: () => hyp(L, this.start) > 3.5 },
        { text: c ? 'Vá até a formiga marcada e aperte ATACAR sem parar (ou segure): combo rápido corpo a corpo: o 4º golpe AGARRA direto' : 'Vá até a formiga marcada e clique sem parar (ou segure o clique): combo rápido corpo a corpo, o 4º golpe AGARRA direto', ok: () => prey.state === 'carried' || prey.state === 'buried', init: () => this.placePrey(), mark: () => prey.state !== 'carried' && prey.state !== 'buried' && { x: prey.x, y: prey.y + 0.9, z: prey.z, text: 'formiga' } },
        { text: c ? 'Longe da presa? Toque INVESTIDA: você PULA na hora na direção que está olhando (recarga de 8 s, o botão mostra a contagem)' : 'Longe da presa? Aperte Espaço (ou C): você PULA na hora na direção que está olhando (investida, recarga de 8 s)', ok: () => L.lungeReady > g.now, init: () => { L.lungeReady = g.now; } },
        { text: 'Você já agarrou direto! Carregando, você não corre — e ela pode se debater apertando tudo pra se soltar ferida', ok: () => this.t > 4 },
        { text: c ? 'Siga até uma parede marcada e toque ENTERRAR' : 'Siga até uma parede marcada e aperte E para enterrar', ok: () => prey.state === 'buried', mark: () => this.nearestSpot() },
        { text: 'Enterrada! Agora defenda: as colegas vão tentar desenterrar. Fique por perto e espante quem chegar', ok: () => this.t > 6, init: () => this.stageDefense(), mark: () => prey.spot && { x: prey.spot.x, y: prey.spot.y + 1.4, z: prey.spot.z, text: 'defenda aqui' } },
        { text: c ? `Habilidades: ${g.monster.def.ability.name} e ${g.monster.def.ability2.name} (botões na tela)` : `Habilidades: Q ou clique direito (${g.monster.def.ability.name}) e R (${g.monster.def.ability2.name})`, ok: () => L.abilityReady > g.now || L.ability2Ready > g.now + 1 },
      ];
    }
    this.steps.push({ text: g.role === 'ant' ? 'Pronto! Agora é pra valer: 7 ovos na rainha, encostem na saída liberada e a maioria (3 de 5) precisa escapar' : 'Pronto! Agora é pra valer: impeça os 7 ovos e que a maioria escape', ok: () => this.t > 4.5, last: true });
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

  nearestSpot() {
    const g = this.g, L = g.local;
    let best = null;
    for (const sp of g.spots || []) if (!sp.ant && (!best || hyp(sp, L) < hyp(best, L))) best = sp;
    return best && { x: best.x, y: best.y + 1.3, z: best.z, text: 'enterrar aqui' };
  }

  // colega caída perto, monstro longe e parado: resgate seguro para aprender
  stageRescue() {
    const g = this.g, L = g.local, a = this.rescuee;
    this.slowMon = false;
    if (g.monster.ctrl) { this.saved.set(g.monster, g.monster.ctrl); g.monster.ctrl = null; }
    let far = null, fd = 0;
    for (const n of g.map.nodes) {
      if (!n.mon || n.narrow || !g.map.reach[n.i]) continue;
      const d = Math.hypot(n.x - L.x, n.y - L.y, n.z - L.z);
      if (d > fd) { fd = d; far = n; }
    }
    if (far) g.place(g.monster, far.x, far.y, far.z);
    if (!a) return;
    let best = null;
    for (const n of g.map.nodes) {
      if (!n.mon || n.narrow) continue;
      const d = Math.hypot(n.x - L.x, n.z - L.z);
      if (d > 3.5 && d < 7 && Math.abs(n.y - L.y) < 1.5 && (!best || d < best.d)) best = { n, d };
    }
    if (best) g.place(a, best.n.x, best.n.y, best.n.z);
    a.state = 'down';
    a.hp = 0;
    a.downT = 0;
    a.rescue = 0;
    a.ctrl = null;
  }

  // uma colega vem tentar o resgate: o monstro aprende a defender o enterro
  stageDefense() {
    const g = this.g;
    const rescuer = g.ants.find((a) => a !== this.prey && a.state !== 'buried');
    if (!rescuer) return;
    rescuer.state = 'ok';
    rescuer.hp = Math.ceil(ANT.hp / 2);
    rescuer.ctrl = new AntBot();
    this.saved.delete(rescuer);
  }

  // pular: encerra o tutorial e libera a partida de verdade
  skip() {
    if (this.done) return;
    this.finish();
    this.g.ui?.toast?.('Tutorial pulado. Boa caçada!', '', 2.5);
  }


  show() {
    const s = this.steps[this.i];
    this.el.innerHTML = `<b>Tutorial ${Math.min(this.i + 1, this.steps.length)}/${this.steps.length} · pular: botão ou tecla P</b>${s.text}`;
    s.init && s.init();
    this.t = 0;
  }

  update(dt) {
    if (this.done) return;
    const g = this.g;
    this.t += dt;
    if (this.slowMon) g.monster.slowUntil = g.now + 0.1; // monstro do tutorial é devagar
    if (this.rescuee?.state === 'down') this.rescuee.downT = 0; // ela espera o seu resgate
    if (this.prey?.state === 'buried') this.prey.buryT = Math.max(this.prey.buryT, 12); // sem eliminação no tutorial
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
