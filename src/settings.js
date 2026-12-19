// Configurações persistentes do jogador.
// Contrato usado pelos outros módulos:
//   settings          -> objeto vivo (sempre o mesmo; leia os valores atuais dele)
//   loadSettings()    -> relê o localStorage, valida, aplica no DOM e devolve `settings`
//   saveSettings(p)   -> mescla/valida `p`, persiste, aplica no DOM e avisa ouvintes
//   onSettings(fn)    -> registra fn(settings); devolve função para cancelar
const KEY = 'formigueiro.settings.v1';
const QUALITIES = ['low', 'med', 'high', 'retro'];

// Celular/tablet fraco não pode abrir no médio pesado: sem escolha salva,
// aparelho de toque sem sinais fortes (memória/núcleos) começa em 'low'.
export function isCoarseTouch() {
  try {
    return (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches)
      || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches === false);
  } catch { return false; }
}
export function defaultQualityFor(env = {}) {
  const coarse = env.coarse ?? isCoarseTouch();
  if (!coarse) return 'med';
  const mem = env.deviceMemory ?? (typeof navigator !== 'undefined' ? navigator.deviceMemory : undefined);
  const cores = env.hardwareConcurrency ?? (typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined);
  // só abre em médio no toque se o aparelho se declarar forte nos dois sinais
  return (mem >= 8 && cores >= 8) ? 'med' : 'low';
}

const DEFAULTS = {
  // playtest: sensibilidade inicial era baixa demais no celular
  mouseSens: 1.15,
  touchSens: 1.5,
  sensChosen: false,
  invertY: false,
  fov: 72,
  volMaster: 0.8,
  volMusic: 0.35,
  volSfx: 0.9,
  muted: false,
  quality: defaultQualityFor(),
  qualityChosen: false,
  // Desligado por padrão: o Windows com "animações desligadas" ligava isso sozinho
  // e a interface ficava toda dura. Só vale se a pessoa marcar nas configurações.
  reduceEffects: false,
  fxChosen: false,
  colorblind: false,
  captions: false, // v1.8: legenda de som enchia a tela; liga nas configurações
  capChosen: false,
  buttonScale: 1,
  buttonOpacity: 0.85,
  buttonOffsetX: 0,
  buttonOffsetY: 0,
  leftHanded: false,
  sprintPush: false,    // v2.0.3: botão CORRER por padrão; empurrar o joystick só anda
  sprintPushChosen: false,
};

export const settings = { ...DEFAULTS };

const listeners = new Set();
const clamp = (v, lo, hi, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};
const bool = (v, fallback) => (typeof v === 'boolean' ? v : fallback);

function sanitize(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    mouseSens: clamp(src.mouseSens, 0.2, 3, DEFAULTS.mouseSens),
    touchSens: clamp(src.touchSens, 0.2, 3, DEFAULTS.touchSens),
    sensChosen: bool(src.sensChosen, false),
    invertY: bool(src.invertY, DEFAULTS.invertY),
    fov: clamp(src.fov, 55, 100, DEFAULTS.fov),
    volMaster: clamp(src.volMaster, 0, 1, DEFAULTS.volMaster),
    volMusic: clamp(src.volMusic, 0, 1, DEFAULTS.volMusic),
    volSfx: clamp(src.volSfx, 0, 1, DEFAULTS.volSfx),
    muted: bool(src.muted, DEFAULTS.muted),
    quality: QUALITIES.includes(src.quality) ? src.quality : DEFAULTS.quality,
    qualityChosen: bool(src.qualityChosen, false),
    fxChosen: bool(src.fxChosen, false),
    reduceEffects: src.fxChosen === true ? bool(src.reduceEffects, false) : false,
    colorblind: bool(src.colorblind, DEFAULTS.colorblind),
    capChosen: bool(src.capChosen, false),
    captions: src.capChosen === true ? bool(src.captions, false) : false,
    buttonScale: clamp(src.buttonScale, 0.6, 1.8, DEFAULTS.buttonScale),
    buttonOffsetX: clamp(src.buttonOffsetX, -160, 160, 0),
    buttonOffsetY: clamp(src.buttonOffsetY, -220, 60, 0),
    buttonOpacity: clamp(src.buttonOpacity, 0.35, 1, DEFAULTS.buttonOpacity),
    leftHanded: bool(src.leftHanded, DEFAULTS.leftHanded),
    sprintPush: bool(src.sprintPush, DEFAULTS.sprintPush),
    sprintPushChosen: bool(src.sprintPushChosen, false),
  };
}

function applyToDom() {
  try {
    const root = document.documentElement;
    const body = document.body;
    root.style.setProperty('--btn-scale', String(settings.buttonScale));
    root.style.setProperty('--btn-opacity', String(settings.buttonOpacity));
    root.style.setProperty('--btn-x', settings.buttonOffsetX + 'px');
    root.style.setProperty('--btn-y', settings.buttonOffsetY + 'px');
    if (!body) return;
    body.dataset.quality = settings.quality;
    body.dataset.reduceEffects = String(settings.reduceEffects);
    body.dataset.colorblind = String(settings.colorblind);
    body.dataset.leftHanded = String(settings.leftHanded);
    body.classList.toggle('reduce-effects', settings.reduceEffects);
    body.classList.toggle('colorblind', settings.colorblind);
    body.classList.toggle('left-handed', settings.leftHanded);
    body.classList.toggle(`quality-${settings.quality}`, true);
    for (const q of QUALITIES) if (q !== settings.quality) body.classList.remove(`quality-${q}`);
    body.style.setProperty('--btn-scale', String(settings.buttonScale));
    body.style.setProperty('--btn-opacity', String(settings.buttonOpacity));
    body.style.setProperty('--btn-x', settings.buttonOffsetX + 'px');
    body.style.setProperty('--btn-y', settings.buttonOffsetY + 'px');
  } catch {
    // Ambiente sem DOM (teste em Node): as configurações continuam válidas em memória.
  }
}

function notify() {
  for (const fn of [...listeners]) {
    try { fn(settings); } catch { /* um ouvinte quebrado não bloqueia os outros */ }
  }
}

export function loadSettings() {
  let saved = null;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) saved = JSON.parse(raw);
  } catch {
    saved = null;
  }
  const clean = sanitize(saved || {});
  // migração: qualidade média herdada do padrão antigo (nunca escolhida)
  // em celular fraco vira 'low'; escolha explícita do jogador é respeitada
  if (saved && !clean.qualityChosen && clean.quality === 'med' && defaultQualityFor() === 'low') clean.quality = 'low';
  // migração: sensibilidade herdada do padrão antigo (1, nunca escolhida)
  // sobe para o novo padrão; quem já ajustou mantém o seu valor
  if (saved && !clean.sensChosen) {
    if (clean.touchSens === 1) clean.touchSens = DEFAULTS.touchSens;
    if (clean.mouseSens === 1) clean.mouseSens = DEFAULTS.mouseSens;
  }
  // migração v2.0.3: 'correr empurrando o joystick' vinha ligado por padrão e
  // escondia o botão CORRER (a formiga corria sozinha). Quem nunca escolheu volta pro botão.
  if (saved && !clean.sprintPushChosen) clean.sprintPush = false;
  Object.assign(settings, clean);
  applyToDom();
  return settings;
}

export function saveSettings(patch = {}) {
  const p = patch && typeof patch === 'object' ? patch : {};
  if ('quality' in p && !('qualityChosen' in p)) p.qualityChosen = true;
  if ('sprintPush' in p && !('sprintPushChosen' in p)) p.sprintPushChosen = true;
  if (('touchSens' in p || 'mouseSens' in p) && !('sensChosen' in p)) p.sensChosen = true;
  Object.assign(settings, sanitize({ ...settings, ...p }));
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Sem armazenamento (modo privado etc.): vale só nesta sessão.
  }
  applyToDom();
  notify();
  return settings;
}

export function onSettings(fn) {
  if (typeof fn !== 'function') return () => {};
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Carrega já na importação, de forma segura (nunca quebra quem importou).
try { loadSettings(); } catch { applyToDom(); }
