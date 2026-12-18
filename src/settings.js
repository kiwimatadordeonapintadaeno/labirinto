// Configurações persistentes do jogador.
// Contrato usado pelos outros módulos:
//   settings          -> objeto vivo (sempre o mesmo; leia os valores atuais dele)
//   loadSettings()    -> relê o localStorage, valida, aplica no DOM e devolve `settings`
//   saveSettings(p)   -> mescla/valida `p`, persiste, aplica no DOM e avisa ouvintes
//   onSettings(fn)    -> registra fn(settings); devolve função para cancelar
const KEY = 'formigueiro.settings.v1';
const QUALITIES = ['low', 'med', 'high', 'retro'];

const prefersReduced = () => {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

const DEFAULTS = {
  mouseSens: 1,
  touchSens: 1,
  invertY: false,
  fov: 72,
  volMaster: 0.8,
  volMusic: 0.35,
  volSfx: 0.9,
  muted: false,
  quality: 'med',
  // Sem nada salvo, quem pediu menos movimento no sistema já começa com efeitos reduzidos.
  reduceEffects: prefersReduced(),
  colorblind: false,
  captions: true,
  buttonScale: 1,
  buttonOpacity: 0.85,
  leftHanded: false,
  sprintPush: true,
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
    invertY: bool(src.invertY, DEFAULTS.invertY),
    fov: clamp(src.fov, 55, 100, DEFAULTS.fov),
    volMaster: clamp(src.volMaster, 0, 1, DEFAULTS.volMaster),
    volMusic: clamp(src.volMusic, 0, 1, DEFAULTS.volMusic),
    volSfx: clamp(src.volSfx, 0, 1, DEFAULTS.volSfx),
    muted: bool(src.muted, DEFAULTS.muted),
    quality: QUALITIES.includes(src.quality) ? src.quality : DEFAULTS.quality,
    reduceEffects: bool(src.reduceEffects, DEFAULTS.reduceEffects),
    colorblind: bool(src.colorblind, DEFAULTS.colorblind),
    captions: bool(src.captions, DEFAULTS.captions),
    buttonScale: clamp(src.buttonScale, 0.7, 1.5, DEFAULTS.buttonScale),
    buttonOpacity: clamp(src.buttonOpacity, 0.35, 1, DEFAULTS.buttonOpacity),
    leftHanded: bool(src.leftHanded, DEFAULTS.leftHanded),
    sprintPush: bool(src.sprintPush, DEFAULTS.sprintPush),
  };
}

function applyToDom() {
  try {
    const root = document.documentElement;
    const body = document.body;
    root.style.setProperty('--btn-scale', String(settings.buttonScale));
    root.style.setProperty('--btn-opacity', String(settings.buttonOpacity));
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
  Object.assign(settings, sanitize(saved || {}));
  applyToDom();
  return settings;
}

export function saveSettings(patch = {}) {
  Object.assign(settings, sanitize({ ...settings, ...(patch && typeof patch === 'object' ? patch : {}) }));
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
