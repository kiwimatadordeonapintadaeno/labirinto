// Menus, sorteio, HUD e laço principal.
import * as THREE from 'three';
import { Game } from './game.js';
import { Controls } from './controls.js';
import { Sfx } from './audio.js';
import { MONSTERS, MONSTER_KEYS, ANT_NAMES, ANT_COLORS, ANT_COUNT, BURY_TIME, BITES_TO_DROP, ANT, LEAF_HP, TWIG_HP, ITEMS, MON_SPRINT } from './config.js';
import { angDiff, yawTo } from './util.js';
import { Minimap } from './minimap.js';

const $ = (id) => document.getElementById(id);
const coarse = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: !coarse, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.25 : 1.75));
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

// ---------- UI do HUD ----------
// ícones dos avisos de ação
const IC = {
  egg: '<path d="M12 3c4 0 7 6 7 10a7 7 0 0 1-14 0c0-4 3-10 7-10z"/>',
  hand: '<path d="M8 12V5a1.5 1.5 0 0 1 3 0v6m0-1V4a1.5 1.5 0 0 1 3 0v7m0-5a1.5 1.5 0 0 1 3 0v7c0 4-2.5 7-6.5 7S5 18 4 15l-1.5-3.5a1.5 1.5 0 0 1 2.7-1.3L8 14"/>',
  tooth: '<path d="M5 4c2-1 4 0 7 0s5-1 7 0 1 6-1 8l-1 8c-.3 1.5-2 1.5-2.3 0L13 15h-2l-1.7 5c-.3 1.5-2 1.5-2.3 0l-1-8C4 10 3 5 5 4z"/>',
  heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
  shovel: '<path d="M14 4l6 6M17 7l-7 7M7 11l6 6-2 2c-2 2-5 2-7 0s-2-5 0-7z"/>',
  leaf: '<path d="M5 19C5 10 11 5 20 4c-1 9-6 15-15 15zM5 19l7-7"/>',
  door: '<path d="M6 20V4h12v16M4 20h16M14 12h1"/>',
};
const BTN_ICON = { Coletar: 'egg', Morder: 'tooth', Curar: 'heart', Pegar: 'hand', Esconder: 'leaf', Derrubar: 'hand', Cavar: 'shovel', Ajudar: 'hand', Carregar: 'hand', Enterrar: 'shovel', Vasculhar: 'leaf', Fechar: 'door', Sair: 'leaf' };
const svgIcon = (k) => (k ? `<svg viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>` : '');

const eggSvg = (on) => `<svg viewBox="0 0 15 19"><ellipse cx="7.5" cy="10" rx="6.3" ry="8.2" fill="${on ? '#ffd34d' : 'none'}" stroke="${on ? '#ffd34d' : 'rgba(241,230,212,.55)'}" stroke-width="1.6"/></svg>`;
const ui = {
  sig: { eggs: '', team: '' },
  setupHud(g) {
    this.sig = { eggs: '', team: '', item: null };
    this.lastPrompt = null;
    const ant = g.role === 'ant';
    $('hud').hidden = false;
    $('toasts').innerHTML = '';
    $('marks').innerHTML = '';
    this.marks = [];
    $('meter').hidden = false;
    $('abil').hidden = ant;
    $('bSprint').hidden = !coarse;
    $('bSlide').hidden = !ant || !coarse;
    $('bAttack').hidden = ant || !coarse;
    $('bAbility').hidden = ant || !coarse;
    $('bAbility').textContent = g.monster.def.ability.name;
    $('bAbility2').hidden = ant || !coarse;
    $('bCollect').hidden = true;
    $('bSprint').classList.remove('on');
    $('hint').hidden = coarse;
    $('hint').innerHTML = ant
      ? 'WASD mover · mouse olhar · Shift correr · C deslizar · segure E coletar / ajudar · F usar item · M mapa · Esc pausa'
      : 'WASD mover · mouse olhar · clique atacar · Q ou botão direito: ' + esc(g.monster.def.ability.name) + ' · R ou botão do meio: ' + esc(g.monster.def.ability2.name) + ' · Shift correr · E carregar / enterrar · M mapa · Esc pausa';
    clearTimeout(this.hintT);
    this.hintT = setTimeout(() => ($('hint').hidden = true), 12000);
  },
  updateHud(g, { aim, help, fear, viewer, markers, camera }) {
    const L = g.local;
    minimap.draw(g, viewer.kind === 'ant' && viewer.state === 'buried' ? null : viewer);
    // ovos
    const eg = g.escapeGoal();
    const es = `${g.eggsTaken}/${g.eggs.length}` + (g.exitsPowered ? ` ${eg.escaped}/${eg.need}` : '');
    if (es !== this.sig.eggs) {
      this.sig.eggs = es;
      $('eggs').innerHTML = g.exitsPowered
        ? `<span>Fugiram ${eg.escaped}/${eg.need} vivas</span>`
        : g.eggs.map((e, i) => eggSvg(i < g.eggsTaken)).join('') + `<span>&nbsp;${g.eggsTaken}/${g.eggs.length}</span>`;
    }
    // time
    const ts = g.ants.map((a) => a.state).join() + (g.spectate ? g.spectate.name : '');
    if (ts !== this.sig.team) {
      this.sig.team = ts;
      const label = { ok: '', hurt: ' · ferida', down: ' · caída', carried: ' · carregada', buried: ' · enterrada', caught: ' · eliminada', escaped: ' · escapou' };
      $('team').innerHTML = g.ants
        .map((a, i) => `<div class="${a.state}"><i style="background:#${ANT_COLORS[i].toString(16).padStart(6, '0')}"></i>${esc(a.name)}${label[a.state]}${a === viewer && a !== L ? ' (vendo)' : ''}</div>`)
        .join('');
    }
    // vigor / habilidade
    $('meter').firstChild.style.width = (L.stamina / (L.kind === 'ant' ? ANT.stamina : MON_SPRINT.stamina)) * 100 + '%';
    $('meter').classList.toggle('low', L.exhausted);
    $('meter').hidden = !L.alive;
    if (g.role === 'ant') {
    } else {
      const m = L, left = m.abilityReady - g.now;
      let t;
      if (m.camo) t = `${m.def.ability.name} ativa · ${Math.ceil(m.camoUntil - g.now)}s`;
      else if (left > 0) t = `${m.def.ability.name} · ${Math.ceil(left)}s`;
      else t = `${m.def.ability.name} pronta`;
      $('abil').textContent = t;
      $('abil').classList.toggle('ready', left <= 0 || m.camo);
      $('bAbility').disabled = (left > 0 && !m.camo) || !!m.carrying;
      $('bAbility').textContent = left > 0 && !m.camo ? Math.ceil(left) + 's' : m.def.ability.name;
      const l2 = m.ability2Ready - g.now, n2 = m.def.ability2.name;
      $('abil').textContent = t + ` · ${l2 > 0 ? `${n2} ${Math.ceil(l2)}s` : `${n2} pronta`}`;
      $('bAbility2').disabled = l2 > 0 || !!m.carrying;
      $('bAbility2').textContent = l2 > 0 ? Math.ceil(l2) + 's' : n2;
    }
    // avisos no centro + anel de progresso + botão de ação (celular)
    let prompt = '', ring = 0, btn = '';
    const key = (txt, b) => { btn = b; return coarse ? `Toque ${b.toUpperCase()} sem parar` : `[E] [E] [E] ${txt}`; };
    const mash = (txt, b) => { btn = b; return coarse ? `Toque ${b.toUpperCase()} várias vezes!` : `[E] várias vezes: ${txt}!`; };
    if (g.role === 'ant') {
      if (L.state === 'down') {
        prompt = 'Você caiu! Rasteje até as outras para te levantarem';
        ring = L.rescue;
      } else if (L.state === 'carried') {
        const m = g.monster;
        prompt = `Você está sendo carregada! Só uma colega mordendo o monstro te solta (${m.bites}/${g.bitesToDrop()})`;
        ring = m.bites / g.bitesToDrop();
      } else if (L.state === 'buried') {
        prompt = `Enterrada na parede! ${Math.ceil(L.buryT)} s até alguém te desenterrar`;
        ring = L.rescue;
      } else if (L.hidden) {
        btn = 'Sair';
        prompt = coarse ? 'Escondida · toque SAIR' : 'Escondida · E para sair';
      } else if (L.alive) {
        if (help) {
          const t = help.target;
          if (help.kind === 'bite') {
            prompt = mash(`morder (${t.bites}/${g.bitesToDrop()})`, 'Morder');
            ring = t.bites / g.bitesToDrop();
          } else if (help.kind === 'heal' || help.kind === 'selfheal') {
            prompt = L.action ? (help.kind === 'heal' ? `Curando ${t.name}...` : 'Se curando nos fungos...') : key(help.kind === 'heal' ? `curar ${t.name}` : 'se curar nos fungos', 'Curar');
            ring = t.heal;
          } else if (help.kind === 'pick') {
            btn = 'Pegar';
            const d = ITEMS[t.type];
            prompt = (coarse ? 'Toque PEGAR: ' : 'E para pegar: ') + d.name + (L.item ? ` (troca ${ITEMS[L.item].name})` : '');
          } else if (help.kind === 'hide') {
            btn = 'Esconder';
            prompt = coarse ? 'Toque ESCONDER' : 'Aperte E para se esconder nas folhas';
          } else if (help.kind === 'twig') {
            btn = 'Derrubar';
            prompt = coarse ? 'Toque DERRUBAR: graveto bloqueia o monstro' : 'Aperte E para derrubar o graveto';
          } else if (help.kind === 'exitdig') {
            prompt = L.action ? `Cavando a saída... ${Math.round(t.dig * 100)}%` : key('cavar a saída', 'Cavar');
            ring = t.dig;
          } else {
            const verb = help.kind === 'dig' ? 'desenterrar' : 'levantar';
            prompt = L.action ? `${verb === 'desenterrar' ? 'Desenterrando' : 'Levantando'} ${t.name}...` : key(`${verb} ${t.name}`, 'Ajudar');
            ring = t.rescue;
          }
        } else if (aim) {
          prompt = L.collecting ? (coarse ? 'Toque mais rápido!' : '[E] [E] [E] mais rápido!') : key('coletar', 'Coletar');
          ring = aim.progress;
        }
        if (L.stuckUntil > g.now) prompt = 'Presa na teia!';
      } else if (viewer !== L) prompt = `Assistindo ${viewer.name} · ${coarse ? 'toque' : 'espaço'} para trocar`;
    } else {
      const m = L;
      if (m.carrying) {
        const s = g.nearestFreeSpot(m, 2.4);
        prompt = s ? (coarse ? 'Toque ENTERRAR' : `E para enterrar ${m.carrying.name} na parede`) : `Carregando ${m.carrying.name} · leve até uma parede marcada`;
        if (m.bites) prompt += ` · mordidas ${m.bites}/${g.bitesToDrop()} (${coarse ? 'ATACAR' : 'clique'} larga)`;
        if (s) btn = 'Enterrar';
        ring = m.bites / g.bitesToDrop();
      } else {
        const d = g.ants.find((a) => a.state === 'down' && Math.hypot(a.x - m.x, a.y - m.y, a.z - m.z) < 1.8);
        if (d) { prompt = coarse ? 'Toque CARREGAR' : `E para carregar ${d.name}`; btn = 'Carregar'; }
        else if (g.hideNear(m) && Math.hypot(g.hideNear(m).x - m.x, g.hideNear(m).z - m.z) < 2.2) { prompt = coarse ? 'Toque VASCULHAR' : 'E para vasculhar as folhas'; btn = 'Vasculhar'; }
        else if (g.hatch.open && Math.hypot(g.hatch.x - m.x, g.hatch.y - m.y, g.hatch.z - m.z) < 2.2) { prompt = coarse ? 'Toque FECHAR' : 'E para fechar a escotilha'; btn = 'Fechar'; }
      }
    }
    if (g.role === 'monster') {
      const b = g.blockerAhead(L);
      if (L.stunUntil > g.now) prompt = 'Tonto!';
      else if (b) {
        prompt = coarse ? 'Toque ATACAR várias vezes para quebrar!' : `Clique várias vezes para ${b.kind === 'leaf' ? 'rasgar a folha' : 'quebrar o graveto'}!`;
        ring = 1 - b.hp / (b.kind === 'leaf' ? LEAF_HP : TWIG_HP);
      }
    }
    if (g.role === 'ant' && L.alive && L.shieldUntil > g.now && !prompt) prompt = `Escudo ativo · ${Math.ceil(L.shieldUntil - g.now)} s`;
    $('ring').style.strokeDashoffset = 113.1 * (1 - Math.min(ring, 1));
    $('bCollect').hidden = !coarse || !btn;
    if (btn && $('bCollect').dataset.b !== btn) {
      $('bCollect').dataset.b = btn;
      $('bCollect').innerHTML = svgIcon(BTN_ICON[btn]) + esc(btn);
    }
    // ícone + tecla em destaque no aviso
    if (prompt !== this.lastPrompt) {
      this.lastPrompt = prompt;
      $('prompt').innerHTML = prompt ? svgIcon(btn && BTN_ICON[btn]) + esc(prompt).replace(/\[E\]/g, '<kbd>E</kbd>').replace(/\bE para /g, '<kbd>E</kbd> para ') : '';
    }
    // marcadores no mundo (formigas precisando de ajuda, buracos para o monstro)
    this.drawMarks(markers, camera);
    // medo
    $('hidev').hidden = !(viewer.hidden);
    // item na mão
    const it = g.role === 'ant' && L.alive && L.item ? ITEMS[L.item] : null;
    const sig = it ? L.item : '';
    if (sig !== this.sig.item) {
      this.sig.item = sig;
      $('itemSlot').hidden = !it;
      $('bUse').hidden = !it || !coarse;
      if (it) {
        $('itemSlot').innerHTML = `<i style="background:#${it.color.toString(16).padStart(6, '0')}"></i>${esc(it.name)}${coarse ? '' : ' · F para usar'}`;
        $('bUse').textContent = it.name.split(' ')[0];
      }
    }
    $('vig').style.opacity = fear > 0 ? (fear * (0.55 + 0.25 * Math.sin(g.now * (5 + fear * 6)))).toFixed(3) : 0;
    // bússola: saída aberta mais perto, senão saída para cavar, senão escotilha aberta
    let goal = null, what = '';
    if (viewer.alive && viewer.kind === 'ant') {
      goal = g.nearestExit(viewer, true);
      what = 'saída';
      if (!goal && g.exitsPowered) { goal = g.nearestExit(viewer); what = 'cavar saída'; }
      if (g.hatch.open && (!goal || g.ants.filter((a) => a.inGame).length === 1)) { goal = g.hatch; what = 'escotilha'; }
    }
    $('compass').hidden = !goal;
    if (goal) {
      const dx = goal.x - viewer.x, dz = goal.z - viewer.z;
      const a = angDiff(viewer.yaw, yawTo(dx, dz));
      $('compassArrow').style.transform = `rotate(${-a}rad)`;
      const dy = goal.y - viewer.y;
      $('compassD').textContent = `${what} · ${Math.round(Math.hypot(dx, dz))} m${dy > 2.5 ? ' · suba' : dy < -2.5 ? ' · desça' : ''}`;
    }
    // desabamento
    const cl = g.collapseEnd !== null && isFinite(g.collapseEnd) ? Math.max(0, g.collapseEnd - g.now) : null;
    $('collapse').hidden = cl === null;
    if (cl !== null) $('collapse').textContent = `Desabamento · ${Math.floor(cl / 60)}:${String(Math.floor(cl % 60)).padStart(2, '0')}`;
  },
  drawMarks(list, cam) {
    const box = $('marks');
    while (this.marks.length < list.length) {
      const d = document.createElement('div');
      box.append(d);
      this.marks.push(d);
    }
    const v = this.v3 || (this.v3 = new THREE.Vector3());
    const W = innerWidth, H = innerHeight;
    this.marks.forEach((d, i) => {
      const mk = list[i];
      if (!mk) { d.hidden = true; return; }
      d.hidden = false;
      v.set(mk.x, mk.y, mk.z).applyMatrix4(cam.matrixWorldInverse);
      const behind = v.z > 0;
      v.applyMatrix4(cam.projectionMatrix);
      let x = (v.x * 0.5 + 0.5) * W, y = (-v.y * 0.5 + 0.5) * H;
      if (behind) { x = W - x; y = H * 0.72; }
      x = Math.min(Math.max(x, 70), W - 70);
      y = Math.min(Math.max(y, 60), H - 40);
      d.className = 'mk ' + mk.cls;
      if (d.textContent !== mk.text) d.textContent = mk.text;
      d.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
    });
  },
  toast(msg, type = '', dur = 2.8) {
    const d = document.createElement('div');
    d.textContent = msg;
    if (type) d.className = type;
    $('toasts').prepend(d);
    while ($('toasts').children.length > (innerHeight < 500 ? 2 : 3)) $('toasts').lastChild.remove();
    setTimeout(() => d.remove(), dur * 1000);
  },
  // nome do lugar (câmara marcante ou andar) no alto da tela
  place(text) {
    const el = $('place');
    el.textContent = text;
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  },
  scare() {
    const f = $('flash');
    f.classList.remove('on');
    void f.offsetWidth;
    f.classList.add('on');
    document.body.classList.remove('shake');
    void document.body.offsetWidth;
    document.body.classList.add('shake');
  },
  flashWhite() {
    const f = $('flashW');
    f.classList.remove('on');
    void f.offsetWidth;
    f.classList.add('on');
  },
  // seta vermelha na borda da tela apontando de onde veio o golpe (ang relativo à visão)
  hitFrom(ang) {
    const h = $('hitDir');
    h.style.transform = `rotate(${-ang + Math.PI}rad)`;
    h.classList.remove('on');
    void h.offsetWidth;
    h.classList.add('on');
  },
  // marcador de acerto na mira (monstro)
  hitMark() {
    const c = $('cross');
    c.classList.remove('hit');
    void c.offsetWidth;
    c.classList.add('hit');
  },
  flash() {
    const f = $('flash');
    f.classList.remove('on');
    void f.offsetWidth;
    f.classList.add('on');
  },
  showJoy(x, y) {
    const j = $('joy');
    j.hidden = false;
    j.style.left = x + 'px';
    j.style.top = y + 'px';
    j.firstChild.style.transform = '';
  },
  moveJoy(dx, dy) { $('joy').firstChild.style.transform = `translate(${dx * 34}px,${dy * 34}px)`; },
  hideJoy() { $('joy').hidden = true; },
  setSprint(on) { $('bSprint').classList.toggle('on', on); },
};

const sfx = new Sfx();
const controls = new Controls($('c'), ui);
controls.bindHold($('bCollect'), 'interact'); // segurar funciona; tocar várias vezes é mais rápido
controls.bindTap($('bSprint'), 'sprint');
controls.bindTap($('bAttack'), 'attack');
controls.bindTap($('bUse'), 'use');
controls.bindTap($('bSlide'), 'slide');
controls.bindTap($('bAbility'), 'ability');
controls.bindTap($('bAbility2'), 'ability2');

// ---------- menu ----------
let game = null, running = false, paused = false, last = performance.now();

function show(id) {
  for (const s of ['menu', 'pick', 'reveal', 'end', 'pause', 'rotate']) $(s).hidden = s !== id;
}

function goFull() {
  if (!coarse) return;
  try {
    const p = document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    p && p.then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
  } catch {}
}

const randomMonster = () => MONSTER_KEYS[(Math.random() * MONSTER_KEYS.length) | 0];
let lastMode = 'random', lastType = null;

// sortear tudo: o papel (formiga ou monstro) e o monstro da partida
function begin() {
  sfx.start();
  goFull();
  lastMode = 'random';
  const role = Math.random() < 0.2 ? 'monster' : 'ant';
  reveal(role, randomMonster());
}

// formiga, com o monstro sorteado
function beginAnt() {
  sfx.start();
  goFull();
  lastMode = 'ant';
  show('reveal');
  card('ant', randomMonster());
}

// monstro: tela para escolher qual
function pickMonster() {
  sfx.start();
  goFull();
  const list = $('pickList');
  list.innerHTML = '';
  for (const k of MONSTER_KEYS) {
    const d = MONSTERS[k];
    const b = document.createElement('button');
    b.className = 'mon';
    b.innerHTML = `<b style="color:${d.color}">${esc(d.name)}</b><span><i>Q</i> ${esc(d.ability.name)} · <i>R</i> ${esc(d.ability2.name)} · <i>Passiva</i> ${esc(d.passive.name)}</span>`;
    b.onclick = () => chooseMonster(k);
    list.appendChild(b);
  }
  show('pick');
  list.firstChild.focus();
}

function chooseMonster(type) {
  lastMode = 'monster';
  lastType = type;
  show('reveal');
  card('monster', type);
}

function again() {
  if (lastMode === 'ant') beginAnt();
  else if (lastMode === 'monster') chooseMonster(lastType);
  else begin();
}

function reveal(role, type) {
  show('reveal');
  $('rvBody').hidden = true;
  $('rvK').textContent = 'Sorteando quem será o monstro...';
  const names = ['Você', ...ANT_NAMES.slice(0, ANT_COUNT)];
  const final = role === 'monster' ? 'Você' : names[1 + ((Math.random() * ANT_COUNT) | 0)];
  let i = 0, t = 0;
  const spin = () => {
    $('rvRoll').textContent = names[i++ % names.length];
    t += 1;
    if (t < 14) setTimeout(spin, 60 + t * 12);
    else {
      $('rvRoll').textContent = final;
      setTimeout(() => card(role, type), 500);
    }
  };
  spin();
}

function card(role, type) {
  const d = MONSTERS[type];
  $('rvBody').hidden = false;
  $('rvRoll').textContent = '';
  if (role === 'monster') {
    $('rvK').textContent = 'Você é o monstro';
    $('rvWho').textContent = d.name;
    $('rvWho').style.color = d.color;
    $('rvText').textContent = `${d.tagline} Derrube as formigas (2 golpes), carregue até uma parede marcada em vermelho e enterre. Em ${BURY_TIME} s enterrada, ela é eliminada. Você vê os ovos através das paredes e as pegadas das formigas em vermelho.`;
    $('rvAbil').innerHTML = `<b>${esc(d.ability.name)}</b> (Q) · ${esc(d.ability.desc)}<br><b>${esc(d.ability2.name)}</b> (R) · ${esc(d.ability2.desc)}<br><b>Passiva: ${esc(d.passive.name)}</b> · ${esc(d.passive.desc)}`;
  } else {
    $('rvK').textContent = 'Você é uma formiga';
    $('rvWho').textContent = 'Sobreviva';
    $('rvWho').style.color = '#ffd34d';
    $('rvText').textContent = `O monstro desta partida é: ${d.name}. Pegue os 7 ovos para abrir a saída. Dois golpes e você cai; o monstro te enterra na parede e as outras têm ${BURY_TIME} s para te desenterrar.`;
    $('rvAbil').innerHTML = `Cuidado: <b>${esc(d.ability.name)}</b> · ${esc(d.ability.desc)}<br><b>${esc(d.ability2.name)}</b> · ${esc(d.ability2.desc)}<br><b>Passiva: ${esc(d.passive.name)}</b> · ${esc(d.passive.desc)}`;
  }
  $('rvGo').onclick = () => start(role, type);
  $('rvGo').focus();
}

// equilíbrio: sequência de vitórias (+ monstro, - formigas)
function streak() {
  try { return +localStorage.getItem('formigueiro.streak') || 0; } catch { return 0; }
}
function setStreak(v) {
  try { localStorage.setItem('formigueiro.streak', String(v)); } catch {}
}

function start(role, type, tutorial = false, themeId = null) {
  if (game) { game.dispose(); game = null; }
  const s = streak();
  const balance = s >= 2 ? Math.min(s - 1, 3) : s <= -2 ? -Math.min(-s - 1, 3) : 0;
  lastTutorial = tutorial;
  sfx.start();
  if (!coarse) {
    try { $('c').requestPointerLock()?.catch?.(() => {}); } catch {}
  }
  game = new Game({ renderer, ui, sfx, controls, role, monsterType: type, seed: (Math.random() * 1e9) | 0, onEnd: end, tutorial, balance, coarse, themeId });
  minimap.build(game.map);
  minimap.toggle(false);
  controls.reset();
  controls.enabled = true;
  running = true;
  paused = false;
  sfx.play(true);
  show(null);
  if (coarse && innerHeight > innerWidth) show('rotate');
  last = performance.now();
}

let lastTutorial = false;
function end(r) {
  running = false;
  if (!lastTutorial) {
    const s = streak();
    setStreak(r.antsWin ? (s < 0 ? s - 1 : -1) : s > 0 ? s + 1 : 1);
  }
  sfx.play(false);
  controls.enabled = false;
  $('hud').hidden = true;
  try { document.exitPointerLock?.(); } catch {}
  show('end');
  const youWin = r.role === 'ant' ? r.antsWin : !r.antsWin;
  $('enK').textContent = youWin ? 'Vitória' : 'Derrota';
  $('enWho').textContent = r.antsWin ? 'As formigas escaparam' : `${r.monster} venceu`;
  $('enWho').style.color = r.antsWin ? '#58ffc8' : '#e0392b';
  // recorde pessoal por lado (formiga / monstro)
  let rec = '';
  if (!lastTutorial && r.points) {
    const key = 'formigueiro.best.' + r.role;
    let best = 0;
    try { best = +localStorage.getItem(key) || 0; } catch {}
    if (r.points > best) { try { localStorage.setItem(key, String(r.points)); } catch {} rec = best ? `<div class="rec">NOVO RECORDE!</div>` : ''; }
    else rec = `<div class="best">Recorde: ${best}</div>`;
  }
  $('enPts').innerHTML = r.cats ? rec + `<div class="tot">${r.points} pontos</div>` + r.cats.map((c) => `<div class="row"><span style="color:${c.color}">${c.name}</span><b>${c.v}</b></div>`).join('') : '';
  $('enStats').innerHTML = `<div><b>${r.eggs}/${r.total}</b>ovos</div><div><b>${r.escaped}</b>fugiram</div><div><b>${r.caught}</b>capturadas</div>`;
  $('enText').textContent = r.role === 'ant'
    ? r.you === 'escaped' ? 'Você chegou à superfície.' : 'Você ficou no fundo do formigueiro.'
    : 'As formigas só vencem se todas as que estão vivas escaparem.';
  $('enAgain').focus();
}

function pause(on) {
  if (!game || !running) return;
  paused = on;
  sfx.play(!on);
  controls.enabled = !on;
  show(on ? 'pause' : null);
  if (!on && !coarse) {
    try { $('c').requestPointerLock()?.catch?.(() => {}); } catch {}
  }
  last = performance.now();
}

function toMenu() {
  running = false;
  sfx.play(false);
  paused = false;
  controls.enabled = false;
  $('hud').hidden = true;
  if (game) { game.dispose(); game = null; }
  show('menu');
}

$('play').onclick = begin;
$('playAnt').onclick = beginAnt;
$('playMon').onclick = pickMonster;
$('tutAnt').onclick = () => { sfx.start(); goFull(); lastMode = 'ant'; start('ant', 'aranha', true); };
$('tutMon').onclick = () => { sfx.start(); goFull(); lastMode = 'monster'; lastType = 'aranha'; start('monster', 'aranha', true); };
$('pkBack').onclick = () => show('menu');
$('pkRand').onclick = () => chooseMonster(randomMonster());
$('enAgain').onclick = again;
$('enMenu').onclick = toMenu;
$('psGo').onclick = () => pause(false);
$('psMenu').onclick = toMenu;
$('bPause').onclick = () => pause(true);
const minimap = new Minimap($('mini'), $('bigmap'));
$('mini').onclick = () => running && minimap.toggle();
$('bigmap').onclick = () => minimap.toggle(false);
$('rtGo').onclick = () => show(null);
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && running && !paused && !coarse) pause(true);
});
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && running) pause(!paused);
  if (e.code === 'KeyM' && running && !paused) minimap.toggle();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause(true);
});
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight, false);
  game && game.resize();
  if (running && coarse) $('rotate').hidden = innerHeight <= innerWidth || $('rotate').hidden;
});

function loop(t) {
  requestAnimationFrame(loop);
  const dt = (t - last) / 1000;
  last = t;
  if (game && running && !paused) game.update(dt);
  else if (game && !running) game.render(0);
}
requestAnimationFrame(loop);

// para testes no console
window.__formigueiro = { get game() { return game; }, start };
