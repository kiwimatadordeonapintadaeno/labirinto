// Menus, sorteio, HUD e laço principal.
import * as THREE from 'three';
import { Game } from './game.js';
import { Controls } from './controls.js';
import { Sfx } from './audio.js';
import { MONSTERS, MONSTER_KEYS, ANT_NAMES, ANT_COLORS, BURY_TIME, ANT, LEAF_HP, TWIG_HP, ITEMS, MON_SPRINT } from './config.js';
import { angDiff, yawTo } from './util.js';
import { Minimap } from './minimap.js';
import { silStage } from './revealsil.js';
import { settings, saveSettings, onSettings } from './settings.js';
import { STYLES } from './styles.js';
import { CUSTOM_COLORS, ACCESSORIES, getCustom, saveCustom } from './custom.js';
import { Room, MIN_PLAYERS, MAX_PLAYERS, cleanNick, cleanCode } from './net.js';
import { NetSync, MONSTER_SLOT } from './netsync.js';
import { plugNetEvents } from './netevents.js';

const $ = (id) => document.getElementById(id);
const coarse = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: !coarse, powerPreference: 'high-performance' });
function applyQuality() {
  const dpr = devicePixelRatio || 1;
  const ratio = settings.quality === 'low' ? (coarse ? 0.9 : 1)
    : settings.quality === 'retro' ? 0.75
    : settings.quality === 'high' ? Math.min(dpr, coarse ? 1.5 : 2)
    : Math.min(dpr, coarse ? 1 : 1.25);
  renderer.setPixelRatio(ratio);
  renderer.setSize(innerWidth, innerHeight, false);
}
applyQuality();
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
// símbolo de cada habilidade (botão mobile é ícone grande + nome pequeno)
Object.assign(IC, {
  web: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7"/><path d="M12 2v20M2 12h20M5 5l14 14M19 5L5 19"/>',
  eyeOff: '<path d="M3 12s3.5-6 9-6c2 0 3.8.8 5.3 2M21 12s-3.5 6-9 6c-2 0-3.8-.8-5.3-2"/><path d="M4 4l16 16"/>',
  tongue: '<path d="M4 8c5 0 9 1 12 4l4-3M16 12l4 3M4 8v8c4 0 8-1 11-3"/>',
  jump: '<path d="M12 20V6M6 11l6-6 6 6M4 22h16"/>',
  bolt: '<path d="M13 2L4 14h6l-1 8 9-12h-6z"/>',
  sting: '<path d="M5 19C9 13 14 8 21 4c-1 7-5 12-11 15l-5 0zM5 19l-2 2"/>',
  wave: '<circle cx="12" cy="12" r="2"/><path d="M7.5 7.5a6.5 6.5 0 0 0 0 9M16.5 7.5a6.5 6.5 0 0 1 0 9M4.6 4.6a10.5 10.5 0 0 0 0 14.8M19.4 4.6a10.5 10.5 0 0 1 0 14.8"/>',
  claw: '<path d="M6 3c1 6 0 11-3 16 5-2 8-6 9-12M13 3c1 6 0 11-3 16 5-2 8-6 9-12M20 4c.5 5-.5 9-3 13"/>',
  sound: '<path d="M4 10v4h4l6 5V5l-6 5H4zM17 9a4.5 4.5 0 0 1 0 6M19.5 6.5a8.5 8.5 0 0 1 0 11"/>',
  wind: '<path d="M3 8h10a3 3 0 1 0-3-3M2 12h14a3 3 0 1 1-3 3M4 16h7"/>',
  drop: '<path d="M12 3c3.5 4.5 6 8.5 6 12a6 6 0 0 1-12 0c0-3.5 2.5-7.5 6-12z"/>',
  shield: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/>',
  item: '<path d="M9 3h6M10 3v5l-4 9a3 3 0 0 0 3 4h6a3 3 0 0 0 3-4l-4-9V3M8 15h8"/>',
});
const ABIL_ICON = { Teia: 'web', Camuflagem: 'eyeOff', 'Língua': 'tongue', Salto: 'jump', Atropelo: 'bolt', Ferroada: 'sting', 'Ferrão': 'sting', 'Vibração': 'wave', Emboscada: 'eyeOff', Coaxar: 'sound', Disparada: 'wind', Veneno: 'drop', Zumbido: 'sound', 'Couraça': 'shield' };
const svgIcon = (k) => (k ? `<svg viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>` : '');
// botão mobile: ícone grande + rótulo pequeno; só reescreve quando muda
function setBtn(id, icon, label, aria) {
  const el = $(id), sig = icon + '|' + label;
  if (el.dataset.v === sig) return;
  el.dataset.v = sig;
  el.innerHTML = svgIcon(icon) + `<span>${esc(label)}</span>`;
  if (aria) el.setAttribute('aria-label', aria);
}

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
    // correr empurrando o joystick (padrão) dispensa o botão Correr: menos botão na tela
    $('btns').dataset.role = ant ? 'ant' : 'monster'; // v2.0.4: layout D por papel
    $('bSprint').hidden = !coarse || settings.sprintPush;
    $('bSlide').hidden = !ant || !coarse;
    $('bAttack').hidden = ant || !coarse;
    $('bAbility').hidden = ant || !coarse;
    setBtn('bAbility', ABIL_ICON[g.monster.def.ability.name] || 'bolt', g.monster.def.ability.name.toLowerCase(), 'Habilidade: ' + g.monster.def.ability.name);
    $('bAbility2').hidden = ant || !coarse;
    setBtn('bAbility2', ABIL_ICON[g.monster.def.ability2.name] || 'wave', g.monster.def.ability2.name.toLowerCase(), 'Habilidade 2: ' + g.monster.def.ability2.name);
    $('bLunge').hidden = ant || !coarse;
    $('bPing').hidden = !ant || !coarse;
    setBtn('bLunge', 'jump', 'investida', 'Investida: pulo imediato, recarga de 8 segundos');
    $('bCollect').hidden = true;
    $('bSprint').classList.remove('on');
    $('hint').hidden = coarse;
    $('hint').innerHTML = ant
      ? 'WASD mover · mouse olhar · Shift correr · C/Espaço deslizar · martele E coletar / ajudar · G avisar a equipe · F usar item · M mapa · Esc pausa'
      : 'WASD mover · mouse olhar · segure clique atacar (corpo a corpo) · Espaço/C investida (pulo a cada 8 s) · Q ou clique direito: ' + esc(g.monster.def.ability.name) + ' · R: ' + esc(g.monster.def.ability2.name) + ' · Shift correr · E carregar / enterrar · M mapa · Esc pausa';
    clearTimeout(this.hintT);
    this.hintT = setTimeout(() => ($('hint').hidden = true), 6000);
    $('carryEgg').hidden = true;
    $('caption').hidden = true;
    $('dangerDir').style.opacity = 0;
    $('tutSkip').hidden = !g.tut;
  },
  updateHud(g, { aim, help, fear, viewer, markers, camera }) {
    const L = g.local;
    $('bSprint').hidden = !coarse || settings.sprintPush;
    minimap.draw(g, viewer.kind === 'ant' && viewer.state === 'buried' ? null : viewer);
    const spec = !g.local.inGame && g.local.kind === 'ant';
    $('specBar').hidden = !spec;
    if (spec) $('specName').textContent = viewer.name;
    if (!$('specBar').dataset.wired) { $('specBar').dataset.wired = 1;
      $('specPrev').onclick = () => { const l = g.ants.filter((a) => a.inGame); if (l.length) g.spectate = l[(l.indexOf(g.spectate) - 1 + l.length) % l.length]; };
      $('specNext').onclick = () => { const l = g.ants.filter((a) => a.inGame); if (l.length) g.spectate = l[(l.indexOf(g.spectate) + 1) % l.length]; }; }
    // ovos entregues x/4 + indicador separado de ovo na mão
    const totalEggs = g.eggs.length || 7;
    const escapedNow = g.ants.filter((a) => a.state === 'escaped').length;
    const carrying = !!(L && L.egg);
    const es = `${g.eggsTaken}/${totalEggs}|${g.exitsPowered ? escapedNow : ''}`;
    if (es !== this.sig.eggs) {
      this.sig.eggs = es;
      $('eggs').innerHTML = g.exitsPowered
        ? `<span>↗ ${escapedNow}/3</span>`
        : Array.from({ length: totalEggs }, (_, i) => eggSvg(i < g.eggsTaken)).join('') + `<span>&nbsp;${g.eggsTaken}/${totalEggs}</span>`;
      $('eggs').setAttribute('aria-label', g.exitsPowered ? `Fugiram ${escapedNow} de 5; maioria é 3` : `Ovos entregues: ${g.eggsTaken} de ${totalEggs}`);
    }
    if (carrying !== this.sig.carry) {
      this.sig.carry = carrying;
      $('carryEgg').hidden = !carrying;
    }
    $('tutSkip').hidden = !(g.tut && !g.tut.done);
    // time compacto: saudável é só um pontinho discreto; estado relevante ganha símbolo + nome
    const ts = g.ants.map((a) => a.state).join() + (g.spectate ? g.spectate.name : '');
    if (ts !== this.sig.team) {
      this.sig.team = ts;
      const label = { ok: 'bem', hurt: 'ferida', down: 'caída', carried: 'carregada', buried: 'enterrada', caught: 'eliminada', escaped: 'escapou' };
      const sym = { ok: '●', hurt: '✚', down: '▼', carried: '⛓', buried: '⛓', caught: '✕', escaped: '↗' };
      $('team').innerHTML = g.ants
        .map((a, i) => {
          const dot = `<i style="background:#${ANT_COLORS[i % ANT_COLORS.length].toString(16).padStart(6, '0')}"></i>`;
          const title = `${esc(a.name)}: ${label[a.state] || a.state}`;
          if (a.state === 'ok' && a !== viewer) return `<div class="ok" title="${title}" aria-label="${title}">${dot}<span class="sym" aria-hidden="true">●</span></div>`;
          return `<div class="${a.state}" title="${title}" aria-label="${title}">${dot}<span class="sym" aria-hidden="true">${sym[a.state] || '●'}</span></div>`;
        })
        .join('');
    }
    avoidMiniOverlap(); // v2.0.3: minimapa sai de cima dos botões em tela baixa
    // vigor / habilidade
    $('meter').firstChild.style.width = (L.stamina / (L.kind === 'ant' ? ANT.stamina : (L.run || MON_SPRINT).stamina)) * 100 + '%';
    $('meter').classList.toggle('low', L.exhausted);
    $('meter').hidden = !L.alive;
    $('loud').hidden = !(L.kind === 'ant' && L.alive && (L.runFor || 0) > 1.5); // v2.0.9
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
      setBtn('bAbility', ABIL_ICON[m.def.ability.name] || 'bolt', left > 0 && !m.camo ? Math.ceil(left) + 's' : m.def.ability.name.toLowerCase());
      const l2 = m.ability2Ready - g.now, n2 = m.def.ability2.name;
      const ll = (m.lungeReady || 0) - g.now;
      $('abil').textContent = t + ` · ${l2 > 0 ? `${n2} ${Math.ceil(l2)}s` : `${n2} pronta`} · ${ll > 0 ? `investida ${Math.ceil(ll)}s` : 'investida pronta'}`;
      $('bLunge').disabled = ll > 0 || !!m.carrying;
      setBtn('bLunge', 'jump', ll > 0 ? Math.ceil(ll) + 's' : 'investida');
      $('bAbility2').disabled = l2 > 0 || !!m.carrying;
      setBtn('bAbility2', ABIL_ICON[n2] || 'wave', l2 > 0 ? Math.ceil(l2) + 's' : n2.toLowerCase());
    }
    // avisos no centro + anel de progresso + botão de ação (celular)
    let prompt = '', ring = 0, btn = '';
    // v1.8: segurar funciona, martelar acelera até 1,6×
    const key = (txt, b) => { btn = b; return coarse ? `Martele ${b.toUpperCase()} para ${txt}` : `Martele E para ${txt}`; };
    if (g.role === 'ant') {
      if (L.state === 'down') {
        // v1.4.0: migalhas levam aos cogumelos; segurar lá levanta sozinha
        if (L.action?.kind === 'fungusrevive') { prompt = 'Os cogumelos estão te levantando… martele!'; ring = L.fungusProg || 0; btn = 'Curar'; }
        else if (g.fungusSpotNear(L) && g.now >= L.poisonUntil) { prompt = key('se levantar nos cogumelos', 'Curar'); ring = L.fungusProg || 0; }
        else { prompt = 'Caída! Siga as migalhas até os cogumelos'; ring = Math.max(L.rescue, L.fungusProg || 0); }
      } else if (L.state === 'carried') {
        prompt = '⛓ APERTE TUDO!';
        ring = Math.min(1, (L.struggle || 0) / g.struggleNeed());
      } else if (L.state === 'buried') {
        prompt = `Enterrada! ${Math.ceil(L.buryT)} s pra te tirarem`;
        ring = L.rescue;
      } else if (L.feigning) {
        btn = 'Levantar';
        prompt = coarse ? 'Martele LEVANTAR' : 'Martele E pra levantar';
        ring = L.feigning.taps / 3;
      } else if (L.hidden) {
        btn = 'Sair';
        prompt = coarse ? 'Escondida · toque SAIR' : 'Escondida · E para sair';
      } else if (L.alive) {
        if (help) {
          const t = help.target;
          if (help.kind === 'heal' || help.kind === 'selfheal') {
            prompt = L.action ? (help.kind === 'heal' ? `Curando ${t.name}...` : 'Se curando nos fungos...') : key(help.kind === 'heal' ? `curar ${t.name}` : 'se curar nos fungos', 'Curar');
            ring = t.heal;
          } else if (help.kind === 'pick') {
            btn = 'Pegar';
            const d = ITEMS[t.type];
            prompt = (coarse ? 'Toque PEGAR: ' : 'E para pegar: ') + d.name + (L.item ? ` (troca ${ITEMS[L.item].name})` : '');
          } else if (help.kind === 'hide') {
            btn = 'Esconder';
            prompt = coarse ? 'Toque ESCONDER' : 'Aperte E para se esconder nas folhas';
          } else if (help.kind === 'break') {
            prompt = L.action ? 'Quebrando as pedras…' : key('quebrar as pedras do desabamento', 'Cavar');
            ring = t.maxHp ? 1 - Math.max(0, t.hp) / t.maxHp : 0;
          } else if (help.kind === 'twig') {
            prompt = L.action ? 'Derrubando o graveto…' : key('derrubar o graveto (bloqueia o monstro)', 'Derrubar');
            ring = t.dropProg || 0;
          } else if (help.kind === 'clod') {
            prompt = L.action ? 'Derrubando o torrão…' : key('derrubar o torrão', 'Derrubar');
            ring = t.prog || 0;
          } else if (help.kind === 'wallbuild') {
            prompt = L.action ? 'Tapando com terra…' : key('tapar com terra', 'Cavar');
            ring = t.buildProg || 0;
          } else {
            const verb = help.kind === 'dig' ? 'desenterrar' : 'levantar';
            prompt = help.kind === 'dig' ? `APERTE sem parar pra desenterrar ${t.name}!` : L.action ? `Levantando ${t.name}...` : key(`levantar ${t.name}`, 'Ajudar');
            ring = t.rescue;
          }
        } else if (aim) {
          prompt = L.collecting ? (coarse ? '' : '') : key('coletar o ovo', 'Coletar');
          btn = 'Coletar';
          ring = aim.progress;
        }
        else if (g.feign?.canStart(L)) { btn = 'Fingir'; prompt = coarse ? 'Toque FINGIR' : 'E: fingir de morta'; }
        if (L.stuckUntil > g.now) prompt = 'Presa na teia!';
        if (L.wrapped) { btn = 'Soltar'; prompt = coarse ? 'Martele!' : 'Martele E'; ring = Math.min(1, L.wrapped.presses / L.wrapped.need); } // v2.2 armadilha da aranha
      } else if (viewer !== L) prompt = `Assistindo ${viewer.name} · ${coarse ? 'toque' : 'espaço'} para trocar`;
    } else {
      const m = L;
      if (m.carrying) {
        const s = g.nearestFreeSpot(m, 2.4);
        prompt = s ? (coarse ? 'Toque ENTERRAR' : `E para enterrar ${m.carrying.name} na parede`) : `Carregando ${m.carrying.name} · leve até uma parede marcada`;
        if (s) btn = 'Enterrar';
        ring = Math.min(1, (m.carrying.struggle || 0) / g.struggleNeed());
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
        prompt = coarse ? 'Segure ATACAR para quebrar!' : `Segure o clique para ${b.kind === 'leaf' ? 'rasgar a folha' : b.kind === 'dirtwall' ? 'derrubar a parede de terra' : 'quebrar o graveto'}!`;
        ring = 1 - b.hp / (b.maxHp || (b.kind === 'leaf' ? LEAF_HP : TWIG_HP));
      }
    }
    if (g.role === 'ant' && L.alive && L.shieldUntil > g.now && !prompt) prompt = `Escudo ativo · ${Math.ceil(L.shieldUntil - g.now)} s`;
    $('ring').style.strokeDashoffset = 113.1 * (1 - Math.min(ring, 1));
    // v1.8: medidor do martelar (×1,0 a ×1,6) colado na mira
    {
      const busy = g.role === 'ant' && (L.collecting || L.action) && L.mash > 1.01;
      const mb = $('mash');
      if (!busy) { if (!mb.hidden) mb.hidden = true; }
      else {
        const txt = '×' + L.mash.toFixed(1).replace('.', ',');
        mb.hidden = false;
        if (mb.dataset.t !== txt) {
          mb.dataset.t = txt;
          mb.textContent = L.mash >= 1.59 ? txt + ' MÁXIMO' : txt;
          mb.classList.toggle('max', L.mash >= 1.59);
          mb.classList.remove('bump'); void mb.offsetWidth; mb.classList.add('bump');
        }
      }
      $('ring').classList.toggle('mashing', !!busy);
    }
    $('bCollect').hidden = !coarse || !btn;
    if (btn && $('bCollect').dataset.b !== btn) {
      $('bCollect').dataset.b = btn;
      const holdBtn = ['Coletar', 'Morder', 'Curar', 'Cavar', 'Ajudar', 'Derrubar'].includes(btn);
      $('bCollect').innerHTML = svgIcon(BTN_ICON[btn]) + `<span>${esc(btn.toLowerCase())}</span>`;
      $('bCollect').setAttribute('aria-label', holdBtn ? `Toque sem parar para ${btn.toLowerCase()}` : btn);
    }
    // ícone + tecla em destaque no aviso
    if (prompt !== this.lastPrompt) {
      this.lastPrompt = prompt;
      $('prompt').innerHTML = prompt ? svgIcon(btn && BTN_ICON[btn]) + esc(prompt).replace(/Segure E\b/g, 'Segure <kbd>E</kbd>').replace(/\bE para /g, '<kbd>E</kbd> para ') : '';
    }
    // marcadores no mundo (formigas precisando de ajuda, buracos para o monstro)
    this.drawMarks(markers, camera);
    this.drawBarks(g, camera, viewer);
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
        setBtn('bUse', 'item', it.name.split(' ')[0].toLowerCase(), 'Usar ' + it.name);
      }
    }
    $('vig').style.opacity = fear > 0 ? (settings.reduceEffects ? fear * 0.45 : fear * (0.55 + 0.25 * Math.sin(g.now * (5 + fear * 6)))).toFixed(3) : 0;
    // bússola: saída aberta mais perto, senão saída para cavar, senão escotilha aberta
    let goal = null, sym = '↗'; // ↗ saída aberta, ⬆ escotilha (v2.1.7)
    if (viewer.alive && viewer.kind === 'ant') {
      goal = g.nearestExit(viewer, true);
      if (!goal && g.exitsPowered) goal = g.nearestExit(viewer);
      if (g.hatch.open && (!goal || g.ants.filter((a) => a.inGame).length === 1)) { goal = g.hatch; sym = '⬆'; }
    }
    $('compass').hidden = !goal;
    if (goal) {
      const dx = goal.x - viewer.x, dz = goal.z - viewer.z;
      const a = angDiff(viewer.yaw, yawTo(dx, dz));
      $('compassArrow').style.transform = `rotate(${-a}rad)`;
      const dy = goal.y - viewer.y;
      const dist = Math.hypot(dx, dz);
      const compassTxt = `${sym} ${Math.round(dist * 10)} cm${dy > 2.5 ? ' ↑' : dy < -2.5 ? ' ↓' : ''}`;
      if ($('compassD').textContent !== compassTxt) $('compassD').textContent = compassTxt;
    }
    // desabamento
    const cl = g.collapseEnd !== null && isFinite(g.collapseEnd) ? Math.max(0, g.collapseEnd - g.now) : null;
    $('collapse').hidden = cl === null;
    if (cl !== null) $('collapse').textContent = `⏳ ${Math.floor(cl / 60)}:${String(Math.floor(cl % 60)).padStart(2, '0')}`;
    // última formiga: contagem de 5:00 no alto da tela (pra todo mundo)
    const st = g.lastStand && !g.over ? Math.max(0, g.lastStand.end - g.now) : null;
    $('standTimer').hidden = st === null;
    if (st !== null) {
      const s = Math.ceil(st), txt = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      if ($('standTimer').textContent !== txt) $('standTimer').textContent = txt;
      $('standTimer').classList.toggle('low', st < 30);
    }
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
    // v1.8: nada de marcador por cima de marcador ou do aviso do centro.
    // Obstáculos fixos: aviso do centro e nome do lugar. Cada marcador que
    // bater em algo já colocado é empurrado pra longe (até 6 tentativas).
    const placed = [];
    for (const id of ['prompt', 'place', 'stunPop']) {
      const el = $(id);
      if (!el || el.hidden || !el.textContent || getComputedStyle(el).opacity === '0') continue;
      const r = el.getBoundingClientRect();
      if (r.width) placed.push({ l: r.left - 4, r: r.right + 4, t: r.top - 4, b: r.bottom + 4 });
    }
    const hit = (a) => placed.find((p) => a.l < p.r && a.r > p.l && a.t < p.b && a.b > p.t);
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
      const clean = String(mk.text).replace(/\s*·\s*\d+\s*m\b/g, '').replace(/\s*\d+\s*m\b/g, '');
      if (d.textContent !== clean) d.textContent = clean;
      const w = d.offsetWidth || 80, h = d.offsetHeight || 26;
      for (let k = 0; k < 6; k++) {
        const box = { l: x - w / 2, r: x + w / 2, t: y - h / 2, b: y + h / 2 };
        const o = hit(box);
        if (!o) break;
        y = y < (o.t + o.b) / 2 ? o.t - h / 2 - 3 : o.b + h / 2 + 3;
        if (y < 50 || y > H - 30) { y = Math.min(Math.max(y, 50), H - 30); x += x < W / 2 ? -(w * 0.6) : w * 0.6; }
      }
      placed.push({ l: x - w / 2, r: x + w / 2, t: y - h / 2, b: y + h / 2 });
      d.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
    });
  },
  // v1.8: falas das bots. Perto e à vista: balão em cima da cabeça.
  // Longe ou atrás de parede: linha de "rádio" embaixo da equipe.
  drawBarks(g, cam, viewer) {
    const box = $('barks'), radio = $('radio');
    this.bk = this.bk || new Map();
    if (this.bkGame !== g) { for (const el of this.bk.values()) el.remove(); this.bk.clear(); this.bkGame = g; }
    const live = new Set();
    const v = this.v3b || (this.v3b = new THREE.Vector3());
    const W = innerWidth, H = innerHeight;
    for (const b of g.barks) {
      const age = g.now - b.t;
      if (age > 3.2) continue;
      live.add(b.id);
      const a = b.ant;
      const dist = Math.hypot(a.x - viewer.x, a.y - viewer.y, a.z - viewer.z);
      v.set(a.x, a.y + 0.75, a.z).applyMatrix4(cam.matrixWorldInverse);
      const front = v.z < -0.3;
      v.applyMatrix4(cam.projectionMatrix);
      const x = (v.x * 0.5 + 0.5) * W, y = (-v.y * 0.5 + 0.5) * H;
      const seen = a.model?.root?.visible !== false && a.state !== 'escaped' && front && dist < 26 && x > 20 && x < W - 20 && y > 30 && y < H - 30
        && g.map.los(viewer.x, viewer.y + (viewer.eye || 0.3), viewer.z, a.x, a.y + 0.4, a.z, 0.05);
      let el = this.bk.get(b.id);
      const want = seen ? 'bubble' : 'radio';
      if (el && el.dataset.k !== want) { el.remove(); el = null; }
      if (!el) {
        el = document.createElement('div');
        el.dataset.k = want;
        const col = '#' + ANT_COLORS[g.ants.indexOf(a) % ANT_COLORS.length].toString(16).padStart(6, '0');
        el.className = 'bark ' + want + (b.kind === 'grabbed' || b.kind === 'down' || b.kind === 'flee' ? ' scared' : '');
        el.innerHTML = want === 'bubble' ? esc(b.text) : `<b style="color:${col}">${esc(a === g.local ? 'Você' : a.name)}:</b> ${esc(b.text)}`;
        (want === 'bubble' ? box : radio).append(el);
        this.bk.set(b.id, el);
      }
      if (seen) {
        const s = Math.max(0.7, Math.min(1.15, 9 / Math.max(dist, 1)));
        el.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px) translate(-50%,-100%) scale(${s.toFixed(2)})`;
      }
      el.classList.toggle('old', age > 2.6);
    }
    for (const [id, el] of this.bk) if (!live.has(id)) { el.remove(); this.bk.delete(id); }
  },
  // v1.8: "ATORDOADO!" grande com estrelinhas; barra mostra quanto tempo falta
  stunPop(text, secs, mine) {
    const d = $('stunPop');
    d.querySelector('b').textContent = text;
    d.querySelector('em').textContent = mine ? 'foi você!' : '';
    const bar = d.querySelector('i');
    bar.style.transition = 'none'; bar.style.width = '100%';
    d.hidden = false;
    d.classList.remove('go'); void d.offsetWidth; d.classList.add('go');
    requestAnimationFrame(() => { bar.style.transition = `width ${secs}s linear`; bar.style.width = '0%'; });
    clearTimeout(this.stunT);
    this.stunT = setTimeout(() => { d.hidden = true; }, secs * 1000 + 200);
  },
  fadeBlack(sec = 2.2) { const d = document.createElement('div'); d.style.cssText = `position:fixed;inset:0;background:#000;opacity:0;transition:opacity ${sec}s;z-index:99;pointer-events:none`; document.body.appendChild(d); requestAnimationFrame(() => d.style.opacity = '1'); },
  toast(msg, type = '', dur = 2.8) {
    // Mateus: texto demais. Confirmacao da propria acao some pra sempre;
    // evento de colega vira simbolo. No maximo 1 aviso por vez.
    let t = String(msg);
    if (/levantada|quebrado|armada|cavado|\bsolto\b|no chão|jogada|Escondida|Vazio|largou|derrubado|foi ferida|Camuflado/.test(t)) return;
    t = t.replace(/^.*foi enterrada!.*?(\d+) s/, '⚰ $1s').replace(/^.*foi capturada!.*/, '⛓')
      .replace(/^(?!Você\b).*caiu!.*/, '▼').replace(/\s*·\s*\d+\s*m\b/g, '').replace(/\s+\d+\s*m\b/g, '');
    if (t.length > 42) t = t.slice(0, 42).replace(/\s+\S*$/, '');
    const d = document.createElement('div');
    d.textContent = t;
    if (type) d.className = type;
    $('toasts').prepend(d);
    while ($('toasts').children.length > 1) $('toasts').lastChild.remove();
    setTimeout(() => d.remove(), Math.min(dur, 2) * 1000);
  },
  // nome do lugar (câmara marcante ou andar) no alto da tela
  // transição do fim: a imagem do jogo desbota (derrota) ou estoura de luz (vitória)
  endFx(kind) {
    const c = $('c');
    if (!kind) c.style.transition = 'none';
    document.body.classList.remove('end-lose', 'end-win');
    if (kind) document.body.classList.add('end-' + kind);
    if (!kind) { void c.offsetWidth; c.style.transition = ''; }
  },
  lastAnt(on) {
    const el = $('lastAnt');
    if (!el) return;
    el.hidden = !on;
    el.classList.remove('pop');
    if (on) { void el.offsetWidth; el.classList.add('pop'); }
  },
  place(text) {
    const el = $('place');
    el.textContent = text;
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  },
  // legenda de som importante: ui.caption('[arranhões]', dir)
  // dir: texto ('à esquerda'...) ou ângulo do game: atan2(dx,dz)-yaw
  // (frente = π, direita = π/2, esquerda = -π/2, atrás = 0)
  caption(text, dir) {
    if (!settings.captions || !text) return;
    let where = '';
    if (typeof dir === 'string' && dir) where = dir;
    else if (typeof dir === 'number' && Number.isFinite(dir)) {
      const a = Math.atan2(Math.sin(dir), Math.cos(dir));
      where = Math.abs(a) > 2.5 ? 'à frente' : Math.abs(a) < 0.6 ? 'atrás' : a > 0 ? 'à direita' : 'à esquerda';
    }
    const el = $('caption');
    const clean = String(text).replace(/^\[|\]$/g, '');
    el.textContent = `[${clean}${where ? ' ' + where : ''}]`;
    el.hidden = false;
    clearTimeout(this.captionT);
    this.captionT = setTimeout(() => (el.hidden = true), 2600);
  },
  // indicador direcional acessível do perigo: seta na borda, sem piscar se reduzir efeitos
  // angle na convenção do game (atan2(dx,dz)-yaw; frente = π)
  dangerDir(angle, intensity = 1) {
    const el = $('dangerDir');
    if (!Number.isFinite(angle) || !(intensity > 0)) { el.style.opacity = 0; return; }
    el.style.transform = `rotate(${Math.PI - angle}rad)`;
    el.style.opacity = Math.min(1, Math.max(0.25, intensity)).toFixed(2);
    clearTimeout(this.dangerT);
    this.dangerT = setTimeout(() => (el.style.opacity = 0), settings.reduceEffects ? 1600 : 1100);
  },
  scare() {
    if (settings.reduceEffects) { this.dangerDir(Math.PI, 0.9); return; }
    const f = $('flash');
    f.classList.remove('on');
    void f.offsetWidth;
    f.classList.add('on');
    document.body.classList.remove('shake');
    void document.body.offsetWidth;
    document.body.classList.add('shake');
  },
  flashWhite() {
    if (settings.reduceEffects) return; // sem clarão
    const f = $('flashW');
    f.classList.remove('on');
    void f.offsetWidth;
    f.classList.add('on');
  },
  // seta na borda da tela apontando de onde veio o golpe (ang relativo à visão)
  hitFrom(ang) {
    this.dangerDir(ang, 1);
    if (settings.reduceEffects) return;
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
    if (settings.reduceEffects) { this.dangerDir(Math.PI, 0.7); return; }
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
sfx.applySettings();
sfx.onCaption = (text, dir) => ui.caption(text, dir);
const controls = new Controls($('c'), ui);
controls.bindHold($('bCollect'), 'interact'); // segurar é o principal
controls.bindTap($('bSprint'), 'sprint'); // botão Correr continua liga/desliga
controls.bindHold($('bAttack'), 'attack'); // segure para atacar/quebrar
controls.bindTap($('bUse'), 'use');
controls.bindTap($('bPing'), 'ping'); // v1.8 ping de antena
controls.bindTap($('bSlide'), 'slide');
controls.bindTap($('bAbility'), 'ability');
controls.bindTap($('bAbility2'), 'ability2');
controls.bindTap($('bLunge'), 'lunge'); // v1.5.0 pulo imediato, recarga 8 s

// ---------- menu ----------
let game = null, running = false, paused = false, last = performance.now();

function show(id) {
  for (const s of ['menu', 'pick', 'reveal', 'end', 'pause', 'rotate', 'settings', 'visuals', 'custom', 'online']) $(s).hidden = s !== id;
  if (id === 'menu') menuEnter();
}

// cortina de terra: cai cobrindo a tela, troca o que tem atrás e sai caindo
let wiping = false;
function wipe(fn, kind = '') {
  const w = $('wipe');
  if (wiping) { fn(); return; }
  wiping = true;
  w.hidden = false;
  w.className = 'in ' + kind;
  sfx.whoosh?.();
  setTimeout(() => {
    try { fn(); } finally {
      sfx.thud?.();
      w.className = 'out ' + kind;
      setTimeout(() => { w.hidden = true; w.className = ''; wiping = false; }, 600);
    }
  }, 400);
}
// o clique precisa abrir som/tela cheia/mouse na hora (o navegador exige o gesto)
function viaWipe(fn, { lock = false, kind = '' } = {}) {
  return (...a) => {
    sfx.start();
    goFull();
    if (lock && !coarse) { try { $('c').requestPointerLock()?.catch?.(() => {}); } catch {} }
    wipe(() => fn(...a), kind);
  };
}

// ---------- menu vivo ----------
// título: cada letra cai com quique; de vez em quando uma se mexe
(() => {
  const h = document.querySelector('#menu h1');
  const txt = h.textContent;
  h.setAttribute('aria-label', txt);
  h.innerHTML = [...txt].map((ch, i) => `<span class="lt" aria-hidden="true" style="animation-delay:${0.15 + i * 0.06}s">${ch}</span>`).join('');
})();
let menuTimers = [];
function menuEnter() {
  for (const t of menuTimers) clearTimeout(t);
  menuTimers = [];
  const beast = $('mBeast');
  beast.classList.remove('hide', 'peek');
  const loop = () => {
    if ($('menu').hidden) return;
    const r = Math.random();
    if (r < 0.45) {
      // some na fresta e volta de supetão
      beast.classList.add('hide');
      menuTimers.push(setTimeout(() => { beast.classList.remove('hide'); beast.classList.add('peek'); }, 1300 + Math.random() * 1500));
      menuTimers.push(setTimeout(() => beast.classList.remove('peek'), 3600));
    } else {
      const lts = document.querySelectorAll('#menu h1 .lt');
      const el = lts[(Math.random() * lts.length) | 0];
      el.style.animationDelay = '0s';
      el.classList.remove('wob'); void el.offsetWidth; el.classList.add('wob');
    }
    menuTimers.push(setTimeout(loop, 3500 + Math.random() * 4500));
  };
  menuTimers.push(setTimeout(loop, 4000));
}
// os olhos acompanham o mouse/dedo
addEventListener('pointermove', (e) => {
  if ($('menu').hidden) return;
  const b = $('mBeast');
  if (b.classList.contains('hide')) return;
  const dx = (e.clientX / innerWidth - 0.5) * 2, dy = (e.clientY / innerHeight - 0.3) * 2;
  b.style.transform = `translate(${(dx * 22).toFixed(1)}px,${(Math.max(-0.4, dy) * 10).toFixed(1)}px)`;
}, { passive: true });
// terra espirrando do botão clicado
addEventListener('pointerdown', (e) => {
  const btn = e.target.closest?.('.mPlay,.mBtn,.big,.mon');
  if (!btn) return;
  for (let i = 0; i < 10; i++) {
    const d = document.createElement('i');
    d.className = 'dirtPop';
    const a = Math.random() * Math.PI * 2, r = 40 + Math.random() * 60;
    d.style.left = e.clientX + 'px'; d.style.top = e.clientY + 'px';
    d.style.setProperty('--dx', `${Math.cos(a) * r}px`); d.style.setProperty('--dy', `${Math.sin(a) * r - 20}px`);
    d.style.background = i % 3 ? '#6b4024' : '#ffcf4d';
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 650);
  }
}, { passive: true });

// ---------- configurações (menu e pausa) ----------
let settingsReturn = 'menu';
let settingsReturnFocus = null;
const SET_FIELDS = [
  ['setMouseSens', 'mouseSens', 'outMouseSens', (v) => v.toFixed(2) + '×'],
  ['setTouchSens', 'touchSens', 'outTouchSens', (v) => v.toFixed(2) + '×'],
  ['setFov', 'fov', 'outFov', (v) => Math.round(v) + '°'],
  ['setVolMaster', 'volMaster', 'outVolMaster', (v) => Math.round(v * 100) + '%'],
  ['setVolMusic', 'volMusic', 'outVolMusic', (v) => Math.round(v * 100) + '%'],
  ['setVolSfx', 'volSfx', 'outVolSfx', (v) => Math.round(v * 100) + '%'],
  ['setButtonScale', 'buttonScale', 'outButtonScale', (v) => Math.round(v * 100) + '%'],
  ['setButtonOpacity', 'buttonOpacity', 'outButtonOpacity', (v) => Math.round(v * 100) + '%'],
  ['setButtonX', 'buttonOffsetX', 'outButtonX', (v) => Math.round(v) + 'px'],
  ['setButtonY', 'buttonOffsetY', 'outButtonY', (v) => Math.round(v) + 'px'],
];
const SET_CHECKS = [
  ['setInvertY', 'invertY'], ['setMuted', 'muted'], ['setReduceEffects', 'reduceEffects'],
  ['setColorblind', 'colorblind'], ['setCaptions', 'captions'], ['setLeftHanded', 'leftHanded'],
  ['setSprintPush', 'sprintPush'],
];
// v2.0.3: em celular baixo deitado (ou com botões maiores/movidos nas
// configurações) as fileiras de botões subiam por baixo do minimapa e o
// CORRER ficava coberto. Confere 2x por segundo e empurra o minimapa pra
// esquerda dos botões quando encostam.
let miniCheckAt = 0;
function avoidMiniOverlap() {
  const now = performance.now();
  if (now < miniCheckAt) return;
  miniCheckAt = now + 500;
  const mini = $('mini'), btns = $('btns');
  if (!mini || !btns || mini.hidden || btns.hidden) return;
  mini.style.right = mini.style.left = mini.style.top = mini.style.transform = '';
  const rs = [...btns.querySelectorAll('button')].filter((b) => !b.hidden).map((b) => b.getBoundingClientRect()).filter((r) => r.width);
  const hits = () => {
    const m = mini.getBoundingClientRect();
    return rs.some((r) => r.left < m.right + 6 && r.right > m.left - 6 && r.top < m.bottom + 6 && r.bottom > m.top - 6);
  };
  if (!hits()) return;
  // 1) canto de cima do outro lado, embaixo das bolinhas da equipe
  const team = $('team')?.getBoundingClientRect();
  mini.style.right = 'auto';
  mini.style.left = 'calc(10px + var(--sl))';
  if (team && team.height) mini.style.top = Math.round(team.bottom + 8) + 'px';
  if (!hits()) return;
  // 2) não coube: menor, no canto original
  mini.style.left = mini.style.top = '';
  mini.style.right = '';
  mini.style.transformOrigin = 'top right';
  mini.style.transform = 'scale(0.62)';
}
function syncSettingsUi() {
  for (const [id, key, out, fmt] of SET_FIELDS) { $(id).value = settings[key]; $(out).textContent = fmt(settings[key]); }
  for (const [id, key] of SET_CHECKS) $(id).checked = !!settings[key];
  $('setQuality').value = settings.quality;
}
function openSettings(from) {
  settingsReturn = from;
  settingsReturnFocus = document.activeElement;
  syncSettingsUi();
  show('settings');
  $('settingsBack').focus();
}
function closeSettings() {
  show(settingsReturn);
  if (settingsReturnFocus && settingsReturnFocus.focus) settingsReturnFocus.focus();
}
for (const [id, key] of SET_FIELDS) $(id).addEventListener('input', (e) => saveSettings({ [key]: Number(e.target.value) }));
for (const [id, key] of SET_CHECKS) $(id).addEventListener('change', (e) => saveSettings(key === 'reduceEffects' ? { reduceEffects: e.target.checked, fxChosen: true } : key === 'captions' ? { captions: e.target.checked, capChosen: true } : { [key]: e.target.checked }));
$('setQuality').addEventListener('change', (e) => saveSettings({ quality: e.target.value }));
// v2.3.12 (pedido do Mateus): aba Visuais no menu e no pause. Escolher aplica na hora
// (no pause remonta os bichos com a anatomia da identidade) e fica salvo.
let visualsReturn = 'menu';
const VISUALS = [{ id: '', name: 'Padrão', img: 'terror' }, ...STYLES.filter((s) => s.fresh).map((s) => ({ id: s.id, name: s.name, img: s.id }))];
function syncVisuals() {
  for (const b of $('visGrid').children) b.setAttribute('aria-checked', String(b.dataset.id === (settings.visual || '')));
}
for (const v of VISUALS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'vis-item';
  b.setAttribute('role', 'radio');
  b.dataset.id = v.id;
  b.innerHTML = '<img loading="lazy" alt="" src="img/visuais/' + v.img + '.jpg"><span></span>';
  b.querySelector('span').textContent = v.name;
  b.onclick = () => {
    saveSettings({ visual: v.id });
    syncVisuals();
    sfx.click?.();
    if (game) game.applyVisual();
  };
  $('visGrid').appendChild(b);
}
function openVisuals(from) {
  visualsReturn = from;
  syncVisuals();
  show('visuals');
  ($('visGrid').querySelector('[aria-checked="true"]') || $('visualsBack')).focus();
}
$('openVisuals').onclick = () => openVisuals('menu');
$('psVisuals').onclick = () => openVisuals('pause');
$('visualsBack').onclick = () => show(visualsReturn);
// personalização da formiga (#14)
function syncCustom(){ const c=getCustom(); $('custNick').value=c.nick;
  for(const b of $('custColors').children) b.style.outline=+b.dataset.c===c.color?'3px solid #fff':'none';
  for(const b of $('custAcc').children) b.style.outline=b.dataset.a===c.accessory?'3px solid #fff':'none'; }
for(const col of CUSTOM_COLORS){ const b=document.createElement('button'); b.dataset.c=col;
  b.style.cssText=`width:38px;height:38px;border-radius:50%;background:#${col.toString(16).padStart(6,'0')};border:none`;
  b.onclick=()=>{saveCustom({color:col});syncCustom();sfx.click?.();}; $('custColors').appendChild(b); }
for(const a of ACCESSORIES){ const b=document.createElement('button'); b.dataset.a=a.id; b.textContent=a.name; b.className='mBtn';
  b.onclick=()=>{saveCustom({accessory:a.id});syncCustom();sfx.click?.();}; $('custAcc').appendChild(b); }
$('custNick').addEventListener('input',e=>saveCustom({nick:e.target.value}));
$('openCustom').onclick=()=>{syncCustom();show('custom');};
$('customBack').onclick=()=>show('menu');
$('openSettings').onclick = () => openSettings('menu');
$('psSettings').onclick = () => openSettings('pause');
$('settingsBack').onclick = closeSettings;
// v2.1.5 (pedido do Mateus): botão de tela cheia nas configurações (liga/desliga, PC e celular)
{
  const de = document.documentElement, fsBtn = $('setFullscreen');
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  const canFs = !!(de.requestFullscreen || de.webkitRequestFullscreen);
  const fsSync = () => { fsBtn.textContent = !canFs ? 'Tela cheia indisponível aqui' : fsEl() ? 'Sair da tela cheia' : 'Tela cheia'; fsBtn.disabled = !canFs; };
  fsBtn.onclick = () => {
    try {
      if (fsEl()) (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
      else {
        const p = (de.requestFullscreen || de.webkitRequestFullscreen).call(de, { navigationUI: 'hide' });
        p && p.then?.(() => coarse && screen.orientation?.lock?.('landscape').catch(() => {})).catch?.(() => {});
      }
    } catch {}
  };
  document.addEventListener('fullscreenchange', fsSync);
  document.addEventListener('webkitfullscreenchange', fsSync);
  fsSync();
}
$('resetButtons').onclick = () => saveSettings({ buttonScale: 1, buttonOffsetX: 0, buttonOffsetY: 0 });
let lastQuality = settings.quality;
onSettings(() => {
  syncSettingsUi();
  if (settings.quality !== lastQuality) { lastQuality = settings.quality; applyQuality(); if (game) game.resize(); }
  sfx.applySettings();
  if (game && game.camera && game.camera.fov !== settings.fov) { game.camera.fov = settings.fov; game.camera.updateProjectionMatrix(); }
});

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
  const role = Math.random() < 1 / 6 ? 'monster' : 'ant'; // 5 formigas + 1 monstro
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
    b.innerHTML = `<b style="color:${d.color}">${esc(d.name)}</b><span><i>Q</i> ${esc(d.ability.name)} · <i>R</i> ${esc(d.ability2.name)} · <i>Passiva</i> ${esc(d.passive.name)}${d.trait ? ' · <i>' + esc(d.trait) + '</i>' : ''}</span>`;
    b.style.animationDelay = `${list.children.length * 0.05}s`;
    b.onclick = viaWipe(() => chooseMonster(k));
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
  if (lastMode === 'online') { leaveRoom(); openOnline(); return; }
  if (lastMode === 'ant') beginAnt();
  else if (lastMode === 'monster') chooseMonster(lastType);
  else begin();
}

// v2.3.6 sorteio: roleta FORMIGA/MONSTRO (2 s, troca rápida e constante)
// -> para, pulsa e soa. Formiga: já entra no jogo. Monstro: o texto sobe,
// roleta das silhuetas 3D dos modelos reais (2 s) -> ganha cor, pulsa,
// soa, mostra o nome e começa.
const ROLL_MS = 2000, ROLL_EVERY = 80;
let rvRun = 0;
function roulette(run, items, final, showItem, done) {
  const n = Math.round(ROLL_MS / ROLL_EVERY);
  const off = (items.indexOf(final) - n + items.length * 99) % items.length; // termina exatamente no sorteado
  let i = 0;
  const tick = () => {
    if (run !== rvRun) return;
    showItem(items[(off + i) % items.length], i === n);
    sfx.rollTick?.();
    if (i++ < n) setTimeout(tick, ROLL_EVERY);
    else done();
  };
  tick();
}
function pulse(el, glow) {
  el.animate([
    { transform: 'scale(1)', filter: 'brightness(1)' },
    { transform: 'scale(1.32)', filter: `brightness(1.8) drop-shadow(0 0 18px ${glow})` },
    { transform: 'scale(1)', filter: 'brightness(1)' },
  ], { duration: 520, easing: 'cubic-bezier(.2,1.4,.4,1)' });
}
function reveal(role, type, onGo = null) {
  const run = ++rvRun;
  show('reveal');
  $('rvBody').hidden = true;
  $('rvK').textContent = '';
  const roll = $('rvRoll'), stageEl = $('rvStage'), name = $('rvName');
  stageEl.hidden = true; stageEl.classList.remove('lit'); name.textContent = ''; name.classList.remove('on');
  roll.classList.add('huge');
  const go = (ms) => setTimeout(() => { if (run === rvRun) viaWipe(() => { roll.classList.remove('huge'); onGo ? onGo() : start(role, type); }, { lock: true })(); }, ms);
  roulette(run, ['FORMIGA', 'MONSTRO'], role === 'monster' ? 'MONSTRO' : 'FORMIGA', (w) => {
    roll.textContent = w;
    roll.style.color = w === 'MONSTRO' ? '#ff5a4a' : '#ffd34d';
  }, () => {
    const mon = role === 'monster';
    pulse(roll, mon ? '#ff3a2a' : '#ffd34d');
    mon ? sfx.revealMonster?.() : sfx.revealAnt?.();
    if (!mon) return go(900);
    setTimeout(() => {
      if (run !== rvRun) return;
      // texto sobe e abre espaço no meio (FLIP: anima da posição antiga)
      const y0 = roll.getBoundingClientRect().top;
      stageEl.hidden = false;
      const dy = y0 - roll.getBoundingClientRect().top;
      roll.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.3,1.2,.5,1)' });
      const st = silStage($('rvSil'));
      if (!st) { name.textContent = MONSTERS[type].name; name.classList.add('on'); return go(1200); }
      st.start();
      setTimeout(() => roulette(run, MONSTER_KEYS, type, (k, last) => st.show(k, false), () => {
        st.show(type, true);
        stageEl.classList.add('lit');
        stageEl.style.setProperty('--mc', MONSTERS[type].color);
        pulse(stageEl, MONSTERS[type].color);
        sfx.revealMonster?.();
        name.textContent = MONSTERS[type].name;
        name.style.color = MONSTERS[type].color;
        name.classList.add('on');
        setTimeout(() => { if (run === rvRun) st.stop(); }, 1700);
        go(1500);
      }), 400);
    }, 700);
  });
}

function card(role, type) {
  const d = MONSTERS[type];
  $('rvBody').hidden = false;
  $('rvRoll').textContent = '';
  const cleanDesc = (t) => String(t || '')
    .replace(/revelad[ao]s?/gi, 'ouvida por perto')
    .replace(/através das paredes/gi, 'pelo som')
    .replace(/\s*·\s*\d+\s*m\b/g, '')
    .replace(/\b\d+\s*m\b/g, 'perto');
  if (role === 'monster') {
    $('rvK').textContent = 'Você é o monstro';
    $('rvWho').textContent = d.name;
    $('rvWho').style.color = d.color;
    $('rvText').textContent = `${d.tagline} São 5 formigas e 7 ovos. Derrube (4 golpes), carregue até uma parede marcada e enterre — depois defenda o enterro dos resgates. Em ${BURY_TIME} s enterrada, ela é eliminada. Ouça passos, arranhões e o barulho dos ovos; se a maioria (3 de 5) escapar, elas vencem.`;
    $('rvAbil').innerHTML = `<b>${esc(d.ability.name)}</b> (Q ou clique direito) · ${esc(cleanDesc(d.ability.desc))}<br><b>${esc(d.ability2.name)}</b> (R) · ${esc(cleanDesc(d.ability2.desc))}<br><b>Passiva: ${esc(d.passive.name)}</b> · ${esc(cleanDesc(d.passive.desc))}${d.trait ? '<br><i>' + esc(d.trait) + '</i>' : ''}`;
  } else {
    $('rvK').textContent = 'Você é uma formiga';
    $('rvWho').textContent = 'Sobreviva';
    $('rvWho').style.color = '#ffd34d';
    $('rvText').textContent = `O monstro desta partida é: ${d.name}. Vocês são 5 formigas: segure E (ou segure COLETAR) para pegar cada um dos 7 ovos e leve à rainha. Depois encostem numa saída liberada pra fugir — maioria (3 de 5) escapando vence. Quatro golpes e você cai; aperte sem parar pra desenterrar colegas do casulo, segure pra levantar caídas (${BURY_TIME} s). O coração acelera com o monstro perto: fuja ou se esconda.`;
    $('rvAbil').innerHTML = `Cuidado: <b>${esc(d.ability.name)}</b> · ${esc(cleanDesc(d.ability.desc))}<br><b>${esc(d.ability2.name)}</b> · ${esc(cleanDesc(d.ability2.desc))}<br><b>Passiva: ${esc(d.passive.name)}</b> · ${esc(cleanDesc(d.passive.desc))}${d.trait ? '<br><i>' + esc(d.trait) + '</i>' : ''}`;
  }
  $('rvGo').onclick = viaWipe(() => start(role, type), { lock: true });
  $('rvGo').focus();
}

// seed opcional pela URL (?seed=123) para repetir um mapa; mostrada na pausa e no fim
const urlSeed = (() => {
  try {
    const raw = new URLSearchParams(location.search).get('seed');
    if (raw === null || raw === '') return null;
    const n = Number(raw);
    if (Number.isFinite(n)) return Math.abs(Math.floor(n)) % 1000000000;
    let h = 0;
    for (const ch of raw) h = (h * 31 + ch.codePointAt(0)) % 1000000000;
    return h;
  } catch { return null; }
})();
let currentSeed = urlSeed;

function start(role, type, tutorial = false, themeId = null, net = null) {
  if (game) { game.dispose(); game = null; }
  lastTutorial = tutorial;
  currentSeed = net ? net.seed : urlSeed !== null ? urlSeed : (Math.random() * 1e9) | 0;
  sfx.start();
  sfx.applySettings();
  applyQuality();
  if (!coarse) {
    try { $('c').requestPointerLock()?.catch?.(() => {}); } catch {}
  }
  ui.endFx(null);
  clearTimeout(winTimer);
  game = new Game({ renderer, ui, sfx, controls, role, monsterType: type, seed: currentSeed, onEnd: end, tutorial, coarse, themeId, settings, intro: !net, net: net && { slot: net.slot, humans: net.humans } });
  if (net) { new NetSync(game, { room: net.room, slot: net.slot, humans: net.humans }); plugNetEvents(game); }
  if (game.camera) { game.camera.fov = settings.fov; game.camera.updateProjectionMatrix(); }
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
const fmtT = (t) => { t = Math.max(0, Math.floor(t || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const antColor = (st) => st === 'escaped' ? (settings.colorblind ? '#4da3ff' : '#58ffc8') : st === 'caught' ? (settings.colorblind ? '#ff8c1a' : '#ff4a3a') : '#8a8a8a';
const antSvg = (color, cls = '') => `<svg class="${cls}" viewBox="0 0 120 70" style="color:${color}" aria-hidden="true"><use href="#antIco"/></svg>`;
let winTimer = 0;

// recorde (só fora do tutorial); devolve o HTML da linha de pontos
function recordLine(r) {
  if (lastTutorial || !r.points) return '';
  const key = 'formigueiro.best.' + r.role;
  let best = 0;
  try { best = +localStorage.getItem(key) || 0; } catch {}
  if (r.points > best) { try { localStorage.setItem(key, String(r.points)); } catch {} return `<b>${r.points}</b> pontos · ${best ? 'NOVO RECORDE!' : 'primeiro recorde'}`; }
  return `<b>${r.points}</b> pontos · recorde ${best}`;
}

function end(r) {
  running = false;
  sfx.play(false);
  controls.enabled = false;
  try { document.exitPointerLock?.(); } catch {}
  clearTimeout(winTimer);
  const youWin = r.role === 'ant' ? r.antsWin : !r.antsWin;
  const fx = youWin ? $('whiteout') : $('iris');
  fx.hidden = false;
  fx.className = youWin ? 'on' : 'close';
  if (!youWin) sfx.thud?.();
  setTimeout(() => {
    ui.endFx(null);
    $('hud').hidden = true;
    showEnd(r, youWin);
    fx.className = 'fade';
    setTimeout(() => { fx.hidden = true; fx.className = ''; }, 800);
  }, youWin ? 450 : 760);
}

function showEnd(r, youWin) {
  show('end');
  const seed = currentSeed !== null ? `Seed do mapa: ${currentSeed} (repita com ?seed=${currentSeed})` : '';
  $('end').classList.toggle('win', youWin);
  $('end').classList.toggle('lose', !youWin);
  $('endWin').hidden = !youWin;
  $('endLose').hidden = youWin;
  if (youWin) endWin(r, seed); else endLose(r, seed);
}

// derrota: álbum do predador (foto do momento + linha do tempo)
function endLose(r, seed) {
  const ant = r.role === 'ant';
  const you = (r.ants || []).find((a) => a.you);
  const caught = ant && r.you !== 'escaped';
  const img = $('alPhoto');
  if (r.snap) { img.src = r.snap; img.hidden = false; } else { img.removeAttribute('src'); img.hidden = true; }
  $('alX').style.display = caught ? '' : 'none';
  const when = ant && you && you.at != null ? you.at : r.time;
  $('alCap').textContent = `${ant ? 'você' : r.monster.toLowerCase()} · ${fmtT(when)}`;
  if (ant) {
    $('alK').textContent = r.you === 'escaped' ? 'Você escapou, a colônia não' : r.you === 'caught' ? 'Capturada' : 'Ninguém pra te salvar';
    $('alT').textContent = r.you === 'escaped' ? `O ninho ficou com ${r.monsterOf.replace(/^d/, '')}` : `Virou presa ${r.monsterOf}`;
  } else {
    $('alK').textContent = 'Derrota';
    $('alT').textContent = r.lastStand ? 'A última formiga te venceu' : 'As formigas escaparam';
  }
  const log = (r.story || []).filter((e, i, l) => !(e.text === 'pegou um ovo' && l[i + 1] && l[i + 1].text === 'entregou um ovo à rainha')).slice(-6);
  $('alLog').innerHTML = log.length
    ? log.map((e, i) => `<li class="${e.kind}" style="animation-delay:${1.5 + i * 0.22}s"><b>${fmtT(e.t)}</b> · ${esc(e.text)}</li>`).join('')
    : `<li style="animation-delay:1.5s">nada pra contar: a partida foi curta demais</li>`;
  $('alAnts').innerHTML = (r.ants || []).map((a) => antSvg(antColor(a.state))).join('');
  $('alAnts').setAttribute('aria-label', (r.ants || []).map((a) => `${a.name}: ${a.state === 'escaped' ? 'escapou' : a.state === 'caught' ? 'capturada' : 'ficou'}`).join(', '));
  $('alPts').innerHTML = recordLine(r);
  $('enSeed').textContent = seed;
  // a polaroide "cai" na mesa: reinicia as animações
  for (const el of [$('alPol'), $('alK'), $('alT')]) { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; }
  setTimeout(() => sfx.clack?.(), 650);
  setTimeout(() => sfx.sting?.(), 1250);
  $('enAgain').focus();
}

// vitória: superfície (A) e em seguida os cards das 5 (B)
function endWin(r, seed) {
  const ant = r.role === 'ant';
  const sf = $('surface');
  sf.classList.toggle('nest', !ant);
  $('cards').hidden = true;
  sf.hidden = false;
  for (const el of sf.querySelectorAll('.sfFlash,.sfT,.sfS,.sfSkip,.sfA1,.sfA2,.sfA3')) { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; }
  const esc5 = `${r.escaped} de 5 escaparam`;
  if (ant) {
    $('sfT').textContent = r.lastStand ? 'SOBREVIVEU!' : 'SUPERFÍCIE!';
    $('sfS').textContent = r.lastStand ? `${r.monster} não te pegou a tempo` : `${esc5} · ${r.monsterOf.replace(/^d/, '')} ficou com fome`;
  } else {
    $('sfT').textContent = 'O NINHO É SEU';
    $('sfS').textContent = `${r.caught} formigas capturadas · ${r.eggs}/7 ovos salvos`;
  }
  sfx.exit?.();
  setTimeout(() => sfx.collect?.(), 300);
  const next = () => { if (!$('cards').hidden || $('endWin').hidden) return; clearTimeout(winTimer); showCards(r, seed); };
  sf.onclick = next;
  sf.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); next(); } };
  winTimer = setTimeout(next, 3200);
  sf.focus();
}

function showCards(r, seed) {
  const ant = r.role === 'ant';
  $('surface').hidden = true;
  const w = $('cards');
  w.hidden = false;
  w.classList.toggle('monwin', !ant);
  w.style.animation = 'none'; void w.offsetWidth; w.style.animation = '';
  $('cdT').textContent = ant ? (r.lastEscape ? 'A ÚLTIMA ESCAPOU' : r.lastStand ? 'A ÚLTIMA SOBREVIVEU' : 'VITÓRIA DA COLÔNIA') : 'VITÓRIA DO PREDADOR';
  $('cdS').textContent = `${r.eggs}/7 ovos · ${r.escaped} escaparam · ${r.caught} capturadas · ${fmtT(r.time)}`;
  const list = (r.ants || []).map((a) => ({ ...a, score: a.you ? r.points || a.score : a.score }));
  if (!ant) list.unshift({ name: 'Você', you: true, monster: true, state: 'monster', score: r.points || r.monsterScore, eggs: 0, saves: 0 });
  const top = list.reduce((m, a) => (a.score > (m ? m.score : 0) ? a : m), null);
  const note = (a) => {
    if (a.monster) return `${r.monster} · ${r.caught} capturadas`;
    const bits = [];
    if (a.eggs) bits.push(`${a.eggs} ovo${a.eggs > 1 ? 's' : ''}`);
    if (a.saves) bits.push(`${a.saves} resgate${a.saves > 1 ? 's' : ''}`);
    if (a.clutch) bits.unshift(`🦸 ${a.clutch > 1 ? a.clutch + ' salvamentos' : 'salvou'} no último segundo`);
    if (a.state === 'caught' && a.at != null) bits.push(`aos ${fmtT(a.at)}`);
    if (a.state === 'escaped' && !bits.length) bits.push(`saiu aos ${fmtT(a.at)}`);
    return bits.join(' · ') || '—';
  };
  const stTxt = (a) => a.monster ? '<span style="color:#ff7a60">☠ PREDADOR</span>'
    : a.state === 'escaped' ? `<span style="color:${antColor('escaped')}">↗ ESCAPOU</span>`
    : a.state === 'caught' ? `<span style="color:${antColor('caught')}">✕ CAPTURADA</span>`
    : `<span style="color:#bbb">● FICOU</span>`;
  $('cdList').innerHTML = list.map((a, i) => {
    const out = !a.monster && a.state !== 'escaped' && !(ant && r.lastStand && a.state !== 'caught');
    const color = a.monster ? '#ff5a40' : a === top ? '#ffcf3a' : antColor(a.state === 'escaped' || a.state === 'ok' || a.state === 'hurt' ? 'escaped' : a.state);
    const icon = a.monster
      ? `<svg viewBox="0 0 120 70" aria-hidden="true"><g fill="#ff5a40"><ellipse cx="60" cy="44" rx="22" ry="18"/><ellipse cx="60" cy="24" rx="14" ry="11"/></g><g stroke="#ff5a40" stroke-width="5" fill="none" stroke-linecap="round"><path d="M44 36 L20 14 L6 30M42 44 L14 40 L4 60M76 36 L100 14 L114 30M78 44 L106 40 L116 60"/></g><g fill="#fff"><circle cx="55" cy="22" r="3"/><circle cx="65" cy="22" r="3"/></g></svg>`
      : antSvg(color).replace('<svg class=""', '<svg');
    return `<div class="cd${out ? ' out' : ''}${a === top ? ' mvp' : ''}" style="animation-delay:${0.15 + i * 0.18}s">${a === top ? `<div class="crown" style="animation-delay:${0.4 + list.length * 0.18 + 1.1}s">👑</div>` : ''}${icon}<div class="nm">${esc(a.name)}</div><div class="st">${stTxt(a)}</div><div class="pt" data-v="${a.score | 0}">0</div><div class="nt">${a === top ? 'MVP · ' : ''}${esc(note(a))}</div></div>`;
  }).join('');
  // pontos contam subindo
  const t0 = performance.now() + 500;
  const els = [...$('cdList').querySelectorAll('.pt')];
  const tick = (now) => {
    const k = Math.min(1, Math.max(0, (now - t0) / 1300)), e = 1 - Math.pow(1 - k, 3);
    for (const el of els) el.textContent = Math.round(+el.dataset.v * e).toLocaleString('pt-BR');
    if (k < 1 && !w.hidden) requestAnimationFrame(tick);
    else if (k >= 1) { for (const el of els) el.classList.add('done'); sfx.collect?.(); }
  };
  requestAnimationFrame(tick);
  $('cdPts').innerHTML = recordLine(r);
  $('winSeed').textContent = seed;
  $('winAgain').focus();
}

function pause(on) {
  if (!game || !running) return;
  paused = on;
  sfx.play(!on);
  controls.enabled = !on;
  $('psSeed').textContent = currentSeed !== null ? `Seed do mapa: ${currentSeed}` : '';
  show(on ? 'pause' : null);
  if (on) $('psGo').focus();
  if (!on && !coarse) {
    try { $('c').requestPointerLock()?.catch?.(() => {}); } catch {}
  }
  last = performance.now();
}

function toMenu() {
  leaveRoom();
  ui.endFx(null);
  clearTimeout(winTimer);
  running = false;
  sfx.play(false);
  paused = false;
  controls.enabled = false;
  $('hud').hidden = true;
  if (game) { game.dispose(); game = null; }
  show('menu');
}

// ---------- online (issue #14) ----------
let room = null;
const NICK_KEY = 'formigueiro.nick';
function leaveRoom() { if (room) { room.leave(); room = null; } }
function openOnline(msg = '') {
  sfx.start();
  show('online');
  $('olStart').hidden = false;
  $('olRoom').hidden = true;
  olBusy(false, msg);
  try { if (!$('olNick').value) $('olNick').value = localStorage.getItem(NICK_KEY) || getCustom().nick || ''; } catch {}
  (coarse ? $('olCreate') : $('olNick')).focus();
}
function olNick() {
  const n = cleanNick($('olNick').value);
  $('olNick').value = n;
  try { localStorage.setItem(NICK_KEY, n); } catch {}
  return n;
}
function olBusy(on, msg = '') {
  $('olCreate').disabled = $('olJoin').disabled = on;
  $('olMsg').textContent = msg;
  $('olMsg').style.color = on ? 'var(--dim)' : '';
}
const olErr = (e) => (e && e.type === 'browser-incompatible' ? 'Este navegador não suporta o online' : e && e.type === 'network' ? 'Sem conexão com o servidor de salas' : (e && e.message) || 'Não deu pra conectar');
function bindRoom(r) {
  r.on('lobby', (players) => { if (r === room) renderLobby(players); });
  r.on('msg', (m) => { if (r === room && m.t === 'go') netStart(m); });
  r.on('hostLeft', () => {
    if (r !== room) return;
    const over = game && game.net && game.over;
    leaveRoom();
    if (over) return; // fim de partida: o host só fechou a sala
    if (game && game.net) toMenu();
    openOnline('O host saiu da sala.');
  });
  r.on('kicked', (msg) => { if (r === room) { leaveRoom(); openOnline(msg); } });
}
async function olEnter(join) {
  const code = cleanCode($('olCode').value);
  if (join && code.length < 5) { $('olMsg').textContent = 'Digita o código de 5 letras'; $('olCode').focus(); return; }
  const nick = olNick();
  leaveRoom();
  olBusy(true, join ? 'Entrando na sala…' : 'Criando sala…');
  const r = (room = new Room());
  bindRoom(r);
  const c = getCustom(), look = { color: c.color, accessory: c.accessory }; // cor/acessório da "Minha formiga" (Muse)
  try { if (join) await r.join(code, nick, look); else await r.create(nick, look); } catch (e) {
    if (r === room) { leaveRoom(); olBusy(false, olErr(e)); }
    return;
  }
  if (r !== room) return;
  olBusy(false);
  $('olStart').hidden = true;
  $('olRoom').hidden = false;
  $('olCodeShow').textContent = r.code;
  $('olGo').hidden = !r.isHost;
  renderLobby(r.players);
  (r.isHost ? $('olCopy') : $('olLeave')).focus();
}
function renderLobby(players) {
  if (!room) return;
  const list = $('olList');
  list.innerHTML = '';
  for (const p of players) {
    const li = document.createElement('li');
    li.innerHTML = `<span>${esc(p.nick)}</span><small>${p.host ? 'host' : ''}${p.id === room.myId ? (p.host ? ' · tu' : 'tu') : ''}</small>`;
    list.appendChild(li);
  }
  for (let i = players.length; i < MAX_PLAYERS; i++) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.innerHTML = '<span>vaga</span><small>bot</small>';
    list.appendChild(li);
  }
  const enough = players.length >= MIN_PLAYERS;
  $('olGo').disabled = !enough;
  $('olWait').style.color = 'var(--dim)';
  $('olWait').textContent = room.isHost
    ? (enough ? `${players.length} jogadores · as vagas viram bots` : 'Esperando mais alguém entrar…')
    : 'Esperando o host começar…';
}
function olCopy() {
  if (!room) return;
  const code = room.code, b = $('olCopy');
  const ok = () => { b.classList.add('ok'); b.setAttribute('aria-label', 'Código copiado'); setTimeout(() => { b.classList.remove('ok'); b.setAttribute('aria-label', 'Copiar código'); }, 1400); };
  try { navigator.clipboard.writeText(code).then(ok, () => fallbackCopy(code) && ok()); } catch { if (fallbackCopy(code)) ok(); }
}
function fallbackCopy(text) {
  const t = document.createElement('textarea');
  t.value = text; t.style.cssText = 'position:fixed;opacity:0';
  document.body.appendChild(t); t.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch {}
  t.remove();
  return ok;
}
// host: sorteia papéis (6 vagas: 5 formigas + monstro; cada um tem 1/6 de ser o monstro, igual ao offline)
function olStart() {
  if (!room || !room.isHost || room.players.length < MIN_PLAYERS || room.started) return;
  room.started = true;
  const slots = [0, 1, 2, 3, 4, MONSTER_SLOT];
  for (let i = slots.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [slots[i], slots[j]] = [slots[j], slots[i]]; }
  const humans = {};
  room.players.forEach((p, i) => { humans[slots[i]] = { id: p.id, nick: p.nick, look: p.look || {} }; });
  const m = { t: 'go', seed: (Math.random() * 1e9) | 0, type: randomMonster(), humans };
  room.broadcast(m);
  netStart(m);
}
function netStart(m) {
  if (!room) return;
  const mine = Object.keys(m.humans).find((s) => m.humans[s].id === room.myId);
  if (mine === undefined) return;
  const slot = +mine, role = slot === MONSTER_SLOT ? 'monster' : 'ant';
  lastMode = 'online';
  goFull();
  const net = { room, slot, humans: m.humans, seed: m.seed };
  reveal(role, m.type, () => start(role, m.type, false, null, net));
}
$('playOnline').onclick = viaWipe(() => openOnline());
$('olBack').onclick = viaWipe(() => { leaveRoom(); show('menu'); });
$('olCreate').onclick = () => olEnter(false);
$('olJoin').onclick = () => olEnter(true);
$('olCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') olEnter(true); });
$('olCode').addEventListener('input', () => { const v = cleanCode($('olCode').value); if (v !== $('olCode').value) $('olCode').value = v; });
$('olCopy').onclick = olCopy;
$('olGo').onclick = olStart;
$('olLeave').onclick = () => { leaveRoom(); openOnline(); };

$('play').onclick = viaWipe(begin);
$('playAnt').onclick = viaWipe(beginAnt);
$('playMon').onclick = viaWipe(pickMonster);
$('tutAnt').onclick = viaWipe(() => { lastMode = 'ant'; start('ant', 'aranha', true); }, { lock: true });
$('tutMon').onclick = viaWipe(() => { lastMode = 'monster'; lastType = 'aranha'; start('monster', 'aranha', true); }, { lock: true });
$('pkBack').onclick = viaWipe(() => show('menu'));
$('pkRand').onclick = viaWipe(() => chooseMonster(randomMonster()));
$('enAgain').onclick = viaWipe(again);
$('enMenu').onclick = viaWipe(toMenu);
$('winAgain').onclick = viaWipe(again);
$('winMenu').onclick = viaWipe(toMenu);
$('psGo').onclick = () => pause(false);
$('psMenu').onclick = viaWipe(toMenu);
$('bPause').onclick = () => pause(true);
$('tutSkip').onclick = () => { if (game && game.tut) game.tut.skip(); $('tutSkip').hidden = true; };
const minimap = new Minimap($('mini'), $('bigmap'));
$('mini').onclick = () => running && minimap.toggle();
$('bigmap').onclick = () => minimap.toggle(false);
$('rtGo').onclick = () => show(null);
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && running && !paused && !coarse) pause(true);
});
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && !$('settings').hidden) { closeSettings(); return; }
  if (e.code === 'Escape' && !$('visuals').hidden) { show(visualsReturn); return; }
  if (e.code === 'Escape' && !$('online').hidden && !running) { leaveRoom(); show('menu'); return; }
  if (e.code === 'Escape' && running) pause(!paused);
  if (e.code === 'KeyM' && running && !paused) minimap.toggle();
  if (e.code === 'KeyP' && running && !paused && game && game.tut && !game.tut.done) { game.tut.skip(); $('tutSkip').hidden = true; }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause(true);
});
addEventListener('resize', () => {
  applyQuality();
  if (game && game.camera) { game.camera.fov = settings.fov; }
  game && game.resize();
  if (running && coarse) $('rotate').hidden = innerHeight <= innerWidth || $('rotate').hidden;
});

// resolução dinâmica: se o aparelho não segura o FPS, baixa a resolução
// interna aos poucos (e volta a subir se sobrar folga), com histerese
let dynScale = 1, dynAcc = 0, dynN = 0, dynGood = 0;
function adaptResolution(dt) {
  if (!game || !game.look || dt <= 0 || dt > 0.25) return;
  dynAcc += dt; dynN++;
  if (dynAcc < 1.5) return;
  const fps = dynN / dynAcc;
  dynAcc = 0; dynN = 0;
  if (fps < 24 && dynScale > 0.5) { dynScale = Math.max(0.5, dynScale - 0.18); dynGood = 0; }
  else if (fps < 32 && dynScale > 0.55) { dynScale = Math.max(0.55, dynScale - 0.1); dynGood = 0; }
  else if (fps > 55 && dynScale < 1) { if (++dynGood >= 3) { dynScale = Math.min(1, dynScale + 0.08); dynGood = 0; } }
  else dynGood = 0;
  game.look.setDynScale(dynScale);
}

function loop(t) {
  requestAnimationFrame(loop);
  const dt = (t - last) / 1000;
  last = t;
  if (game && running && (!paused || game.net)) { adaptResolution(dt); game.update(dt * (game.over ? 0.35 : 1)); }
  else if (game && !running) game.render(0);
}
requestAnimationFrame(loop);
// online: aba escondida não roda requestAnimationFrame; a partida segue (o host não congela a sala)
setInterval(() => {
  if (!document.hidden || !game || !running || !game.net) return;
  const t = performance.now(), dt = (t - last) / 1000;
  last = t;
  game.update(Math.min(dt, 0.25) * (game.over ? 0.35 : 1));
}, 50);

// menu pronto: some a tela de carregamento (o vigia no index.html cuida de falhas)
syncSettingsUi();
menuEnter();
document.body.dataset.booted = '1';
$('loading').hidden = true;
$('loadError').hidden = true;

// depuração só com ?debug=1 na URL
try {
  if (new URLSearchParams(location.search).get('debug') === '1') {
    window.__formigueiro = { get game() { return game; }, start, settings };
  }
} catch {}
