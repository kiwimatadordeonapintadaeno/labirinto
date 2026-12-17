// Recompensa na tela: pontos que pulam, faixas grandes nos momentos marcantes e o placar por categoria.
const CATS = {
  ant: { obj: ['Objetivo', '#ffd34d'], alt: ['Resgate', '#58ffc8'], cor: ['Coragem', '#ff8a5a'], sob: ['Sobrevivência', '#8ab8ff'] },
  monster: { caca: ['Caça', '#ff5a4a'], bru: ['Brutalidade', '#ff9a3a'], sac: ['Enterro', '#c88aff'], dev: ['Pressão', '#ffd34d'] },
};

export class Juice {
  constructor(role) {
    this.role = role;
    this.cats = {};
    for (const k of Object.keys(CATS[role])) this.cats[k] = 0;
    this.total = 0;
    this.pops = document.getElementById('pops');
    this.ban = document.getElementById('banner');
    this.pops.innerHTML = '';
    this.ban.className = '';
    this.streak = 0;
    this.streakT = 0;
  }

  // pontos para quem está jogando
  add(cat, pts, text) {
    const c = CATS[this.role][cat];
    if (!c) return;
    // sequência rápida rende bônus
    const now = performance.now();
    this.streak = now - this.streakT < 6000 ? this.streak + 1 : 1;
    this.streakT = now;
    const mult = this.streak >= 3 ? 1.5 : 1;
    pts = Math.round(pts * mult);
    this.cats[cat] += pts;
    this.total += pts;
    const d = document.createElement('div');
    d.innerHTML = `<b style="color:${c[1]}">+${pts}</b> ${text}${mult > 1 ? ` <i>x${this.streak}</i>` : ''}`;
    this.pops.prepend(d);
    while (this.pops.children.length > 5) this.pops.lastChild.remove();
    setTimeout(() => d.remove(), 2600);
  }

  // faixa grande no meio da tela
  banner(text, color = '#ffd34d', small = '') {
    const b = this.ban;
    b.innerHTML = `<span style="color:${color}">${text}</span>${small ? `<small>${small}</small>` : ''}`;
    b.className = '';
    void b.offsetWidth;
    b.className = 'on';
    clearTimeout(this.banT);
    this.banT = setTimeout(() => (b.className = ''), 2200);
  }

  summary() {
    return Object.entries(this.cats).map(([k, v]) => ({ name: CATS[this.role][k][0], color: CATS[this.role][k][1], v }));
  }
}
