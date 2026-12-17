// Menus, sorteio, HUD e laço principal.
import * as THREE from 'three';
import { Game } from './game.js';
import { Controls } from './controls.js';
import { Sfx } from './audio.js';
import { MONSTERS, MONSTER_KEYS, ANT_NAMES, ANT_COLORS } from './config.js';
import { angDiff, yawTo } from './util.js';

const $ = (id) => document.getElementById(id);
const coarse = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: !coarse, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.25 : 1.75));
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

// ---------- UI do HUD ----------
const eggSvg = (on) => `<svg viewBox="0 0 15 19"><ellipse cx="7.5" cy="10" rx="6.3" ry="8.2" fill="${on ? '#ffd34d' : 'none'}" stroke="${on ? '#ffd34d' : 'rgba(241,230,212,.55)'}" stroke-width="1.6"/></svg>`;
const ui = {
  sig: { eggs: '', team: '' },
  setupHud(g) {
    this.sig = { eggs: '', team: '' };
    const ant = g.role === 'ant';
    $('hud').hidden = false;
    $('toasts').innerHTML = '';
    $('meter').hidden = !ant;
    $('abil').hidden = ant;
    $('bSprint').hidden = !ant || !coarse;
    $('bAttack').hidden = ant || !coarse;
    $('bAbility').hidden = ant || !coarse;
    $('bAbility').textContent = g.monster.def.ability.name;
    $('bCollect').hidden = true;
    $('bSprint').classList.remove('on');
    $('hint').hidden = coarse;
    $('hint').innerHTML = ant
      ? 'WASD mover · mouse olhar · Shift correr · segure E coletar · Esc pausa'
      : 'WASD mover · mouse olhar · clique atacar · Q ou botão direito: ' + esc(g.monster.def.ability.name) + ' · Esc pausa';
    setTimeout(() => ($('hint').hidden = true), 9000);
  },
  updateHud(g, { aim, fear, viewer }) {
    const L = g.local;
    // ovos
    const es = `${g.eggsTaken}/${g.eggs.length}`;
    if (es !== this.sig.eggs) {
      this.sig.eggs = es;
      $('eggs').innerHTML = g.eggs.map((e, i) => eggSvg(i < g.eggsTaken)).join('') + `<span>&nbsp;${es}</span>`;
    }
    // time
    const ts = g.ants.map((a) => a.state).join() + (g.spectate ? g.spectate.name : '');
    if (ts !== this.sig.team) {
      this.sig.team = ts;
      const label = { ok: '', hurt: ' · ferida', caught: ' · capturada', escaped: ' · escapou' };
      $('team').innerHTML = g.ants
        .map((a, i) => `<div class="${a.state}"><i style="background:#${ANT_COLORS[i].toString(16).padStart(6, '0')}"></i>${esc(a.name)}${label[a.state]}${a === viewer && a !== L ? ' (vendo)' : ''}</div>`)
        .join('');
    }
    // vigor / habilidade
    if (g.role === 'ant') {
      $('meter').firstChild.style.width = (L.stamina / 4) * 100 + '%';
      $('meter').classList.toggle('low', L.exhausted);
      $('meter').hidden = !L.alive;
    } else {
      const m = L, left = m.abilityReady - g.now;
      let t;
      if (m.camo) t = `${m.def.ability.name} ativa · ${Math.ceil(m.camoUntil - g.now)}s`;
      else if (left > 0) t = `${m.def.ability.name} · ${Math.ceil(left)}s`;
      else t = `${m.def.ability.name} pronta`;
      $('abil').textContent = t;
      $('abil').classList.toggle('ready', left <= 0 || m.camo);
      $('bAbility').disabled = left > 0 && !m.camo;
      $('bAbility').textContent = left > 0 && !m.camo ? Math.ceil(left) + 's' : m.def.ability.name;
    }
    // mira / coleta
    let prompt = '';
    const ring = $('ring');
    if (g.role === 'ant' && L.alive) {
      if (aim) prompt = L.collecting ? 'Coletando...' : coarse ? 'Segure COLETAR' : 'Segure E para coletar';
      ring.style.strokeDashoffset = 113.1 * (1 - (aim ? aim.progress : 0));
      $('bCollect').hidden = !coarse || !aim;
      if (L.stuckUntil > g.now) prompt = 'Presa na teia!';
    } else {
      ring.style.strokeDashoffset = 113.1;
      $('bCollect').hidden = true;
      if (g.role === 'ant' && viewer !== L) prompt = `Assistindo ${viewer.name} · ${coarse ? 'toque' : 'espaço'} para trocar`;
    }
    $('prompt').textContent = prompt;
    // medo
    $('vig').style.opacity = fear > 0 ? (fear * (0.55 + 0.25 * Math.sin(g.now * (5 + fear * 6)))).toFixed(3) : 0;
    // bússola para a saída
    const showC = g.exitOpen && viewer.alive && viewer.kind === 'ant';
    $('compass').hidden = !showC;
    if (showC) {
      const dx = g.map.exit.x - viewer.x, dz = g.map.exit.z - viewer.z;
      const a = angDiff(viewer.yaw, yawTo(dx, dz));
      $('compassArrow').style.transform = `rotate(${-a}rad)`;
      $('compassD').textContent = `saída · ${Math.round(Math.hypot(dx, dz))} m`;
    }
  },
  toast(msg, type = '', dur = 2.8) {
    const d = document.createElement('div');
    d.textContent = msg;
    if (type) d.className = type;
    $('toasts').prepend(d);
    while ($('toasts').children.length > 3) $('toasts').lastChild.remove();
    setTimeout(() => d.remove(), dur * 1000);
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
controls.bindHold($('bCollect'), 'interact');
controls.bindTap($('bSprint'), 'sprint');
controls.bindTap($('bAttack'), 'attack');
controls.bindTap($('bAbility'), 'ability');

// ---------- menu ----------
let pick = 'random';
function chips() {
  const opts = [['random', 'Sorteado'], ...MONSTER_KEYS.map((k) => [k, MONSTERS[k].name])];
  $('chips').innerHTML = opts.map(([k, n]) => `<button class="chip" data-k="${k}" aria-pressed="${k === pick}">${n}</button>`).join('');
  $('help').textContent = pick === 'random' ? 'O monstro é sorteado a cada partida.' : MONSTERS[pick].tagline + ' ' + MONSTERS[pick].ability.name + ': ' + MONSTERS[pick].ability.desc;
}
$('chips').addEventListener('click', (e) => {
  const b = e.target.closest('.chip');
  if (!b) return;
  pick = b.dataset.k;
  chips();
});
chips();

let game = null, running = false, paused = false, last = performance.now(), lastSetup = null;

function show(id) {
  for (const s of ['menu', 'reveal', 'end', 'pause', 'rotate']) $(s).hidden = s !== id;
}

function goFull() {
  if (!coarse) return;
  try {
    const p = document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    p && p.then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
  } catch {}
}

function begin(mode) {
  sfx.start();
  goFull();
  const type = pick === 'random' ? MONSTER_KEYS[(Math.random() * MONSTER_KEYS.length) | 0] : pick;
  const role = mode === 'random' ? (Math.random() < 0.2 ? 'monster' : 'ant') : mode;
  lastSetup = { mode };
  reveal(role, type);
}

function reveal(role, type) {
  show('reveal');
  $('rvBody').hidden = true;
  $('rvK').textContent = 'Sorteando quem será o monstro...';
  const names = ['Você', ...ANT_NAMES.slice(0, 4)];
  const final = role === 'monster' ? 'Você' : names[1 + ((Math.random() * 4) | 0)];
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
    $('rvText').textContent = d.tagline + ' Capture as 4 formigas antes que levem os 7 ovos e fujam pela superfície. Formigas correndo aparecem em vermelho para você.';
    $('rvAbil').innerHTML = `<b>${esc(d.ability.name)}</b> · ${esc(d.ability.desc)}`;
  } else {
    $('rvK').textContent = 'Você é uma formiga';
    $('rvWho').textContent = 'Sobreviva';
    $('rvWho').style.color = '#ffd34d';
    $('rvText').textContent = `O monstro desta noite é: ${d.name}. Mire nos ovos e segure para coletar. Com os 7, a saída abre. Dois golpes e você vira casulo.`;
    $('rvAbil').innerHTML = `Cuidado com a <b>${esc(d.ability.name)}</b>: ${esc(d.ability.desc)}`;
  }
  $('rvGo').onclick = () => start(role, type);
  $('rvGo').focus();
}

function start(role, type) {
  if (game) { game.dispose(); game = null; }
  sfx.start();
  if (!coarse) {
    try { $('c').requestPointerLock()?.catch?.(() => {}); } catch {}
  }
  game = new Game({ renderer, ui, sfx, controls, role, monsterType: type, seed: (Math.random() * 1e9) | 0, onEnd: end });
  controls.reset();
  controls.enabled = true;
  running = true;
  paused = false;
  show(null);
  if (coarse && innerHeight > innerWidth) show('rotate');
  last = performance.now();
}

function end(r) {
  running = false;
  controls.enabled = false;
  $('hud').hidden = true;
  try { document.exitPointerLock?.(); } catch {}
  show('end');
  const youWin = r.role === 'ant' ? r.antsWin : !r.antsWin;
  $('enK').textContent = youWin ? 'Vitória' : 'Derrota';
  $('enWho').textContent = r.antsWin ? 'As formigas escaparam' : `${r.monster} venceu`;
  $('enWho').style.color = r.antsWin ? '#58ffc8' : '#e0392b';
  $('enStats').innerHTML = `<div><b>${r.eggs}/${r.total}</b>ovos</div><div><b>${r.escaped}</b>fugiram</div><div><b>${r.caught}</b>capturadas</div>`;
  $('enText').textContent = r.role === 'ant'
    ? r.you === 'escaped' ? 'Você chegou à superfície.' : 'Você virou casulo no fundo do formigueiro.'
    : 'Você precisa capturar 3 das 4 formigas para vencer.';
  $('enAgain').focus();
}

function pause(on) {
  if (!game || !running) return;
  paused = on;
  controls.enabled = !on;
  show(on ? 'pause' : null);
  if (!on && !coarse) {
    try { $('c').requestPointerLock()?.catch?.(() => {}); } catch {}
  }
  last = performance.now();
}

function toMenu() {
  running = false;
  paused = false;
  controls.enabled = false;
  $('hud').hidden = true;
  if (game) { game.dispose(); game = null; }
  show('menu');
}

$('playRandom').onclick = () => begin('random');
$('playAnt').onclick = () => begin('ant');
$('playMonster').onclick = () => begin('monster');
$('enAgain').onclick = () => begin(lastSetup?.mode || 'random');
$('enMenu').onclick = toMenu;
$('psGo').onclick = () => pause(false);
$('psMenu').onclick = toMenu;
$('bPause').onclick = () => pause(true);
$('rtGo').onclick = () => show(null);
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && running && !paused && !coarse) pause(true);
});
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && running) pause(!paused);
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
