// Entrada do jogador local: teclado + mouse no PC, joystick + arrastar no celular.
// Produz o mesmo objeto de "input" que os bots produzem (e que a rede vai mandar depois).
// Segurar é a interação principal (interact/attack segurados); `presses` conta só
// toques únicos (pegar item, esconder) — apertar repetido não acelera nada.
// Teclas: C ou Espaço desliza (formiga viva); Espaço também troca de espectador
// quando morta/assistindo — quem decide pelo estado é o game.
// Q (ou clique direito) = habilidade, R = habilidade 2.
// Monstro: C/Espaço (ou botão INVESTIDA) = pulo de investida a cada 8 s, na hora.
import { settings } from './settings.js';

export function emptyInput() {
  return { mx: 0, mz: 0, dyaw: 0, dpitch: 0, sprint: false, interact: false, attack: false, ability: false, ability2: false, use: false, slide: false, lunge: false, ping: false, presses: 0, anyPresses: 0 };
}

export class Controls {
  constructor(surface, ui) {
    this.surface = surface;
    this.ui = ui;
    this.keys = new Set();
    this.lookX = 0;
    this.lookY = 0;
    this.joy = { id: null, ox: 0, oy: 0, x: 0, y: 0, mag: 0 };
    this.lookId = null;
    this.lastLook = { x: 0, y: 0 };
    this.hold = { interact: false, attack: false };
    this.mouseAttack = false;
    this.sprintToggle = false;
    this.edges = { attack: false, ability: false, ability2: false, next: false, use: false, slide: false, lunge: false, ping: false };
    this.presses = 0; // apertos de E / do botão de ação
    this.anyPresses = 0; // QUALQUER botão/toque: debate da formiga carregada
    this.touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.enabled = false;
    this.sensMouse = 0.0022;
    this.sensTouch = 0.0055;

    addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (!this.keys.has(e.code)) {
        this.anyPresses++;
        if (e.code === 'KeyQ') this.edges.ability = true;
        if (e.code === 'KeyF') this.edges.use = true;
        if (e.code === 'KeyR') this.edges.ability2 = true;
        if (e.code === 'KeyE') this.presses++;
        if (e.code === 'KeyC') this.edges.slide = true;
        if (e.code === 'KeyG') this.edges.ping = true; // v1.8 ping de antena
        if (e.code === 'Space') this.edges.slide = this.edges.next = true; // deslizar viva / trocar espectador morta
      }
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());

    surface.addEventListener('mousedown', (e) => {
      if (!this.enabled || this.touch) return;
      if (document.pointerLockElement !== surface) {
        try {
          const p = surface.requestPointerLock();
          p && p.catch && p.catch(() => {});
        } catch {}
        return;
      }
      this.anyPresses++;
      if (e.button === 0) { this.edges.attack = this.edges.next = true; this.mouseAttack = true; }
      if (e.button === 2) this.edges.ability = true; // habilidade 2 é só no R
    });
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouseAttack = false; });
    addEventListener('blur', () => { this.mouseAttack = false; this.hold.interact = this.hold.attack = false; });
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === surface || (this.enabled && !this.touch && e.buttons & 1)) {
        this.lookX += e.movementX * this.sensMouse * settings.mouseSens;
        this.lookY += e.movementY * this.sensMouse * settings.mouseSens;
      }
    });

    // toque: um lado = joystick, outro = olhar (canhoto troca os lados)
    surface.addEventListener('pointerdown', (e) => {
      if (!this.enabled || e.pointerType === 'mouse') return;
      this.anyPresses++;
      const onJoySide = settings.leftHanded ? e.clientX > innerWidth * 0.58 : e.clientX < innerWidth * 0.42;
      if (onJoySide && this.joy.id === null) {
        this.joy = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 };
        ui.showJoy(e.clientX, e.clientY);
      } else if (!onJoySide && this.lookId === null) {
        this.lookId = e.pointerId;
        this.lastLook = { x: e.clientX, y: e.clientY };
        this.edges.next = true;
      }
      try { surface.setPointerCapture(e.pointerId); } catch {}
    });
    surface.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.joy.id) {
        let dx = (e.clientX - this.joy.ox) / 55, dy = (e.clientY - this.joy.oy) / 55;
        const raw = Math.hypot(dx, dy);
        this.joy.mag = Math.min(raw, 1.25); // empurrão bruto: até o fim = correr (se ligado)
        const DEAD = 0.18; // zona morta clara: tremida de dedo não anda
        if (raw <= DEAD) { dx = 0; dy = 0; }
        else {
          const scaled = Math.min((raw - DEAD) / (1 - DEAD), 1) / raw;
          dx *= scaled; dy *= scaled;
        }
        this.joy.x = dx;
        this.joy.y = dy;
        ui.moveJoy(dx, dy);
      } else if (e.pointerId === this.lookId) {
        this.lookX += (e.clientX - this.lastLook.x) * this.sensTouch * settings.touchSens;
        this.lookY += (e.clientY - this.lastLook.y) * this.sensTouch * settings.touchSens;
        this.lastLook = { x: e.clientX, y: e.clientY };
      }
    });
    const up = (e) => {
      if (e.pointerId === this.joy.id) {
        this.joy = { id: null, ox: 0, oy: 0, x: 0, y: 0, mag: 0 };
        ui.hideJoy();
      }
      if (e.pointerId === this.lookId) this.lookId = null;
    };
    surface.addEventListener('pointerup', up);
    surface.addEventListener('pointercancel', up);
  }

  // botões da tela (celular)
  bindHold(el, name) {
    const on = (e) => { e.preventDefault(); e.stopPropagation(); this.anyPresses++; this.hold[name] = true; if (name === 'interact') this.presses++; if (name === 'attack') this.edges.next = true; el.classList.add('on'); };
    const off = (e) => { this.hold[name] = false; el.classList.remove('on'); };
    el.addEventListener('pointerdown', on);
    el.addEventListener('pointerup', off);
    el.addEventListener('pointercancel', off);
    el.addEventListener('pointerleave', off);
  }
  bindTap(el, name) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.anyPresses++;
      if (name === 'sprint') {
        this.sprintToggle = !this.sprintToggle;
        el.classList.toggle('on', this.sprintToggle);
      } else this.edges[name] = true;
    });
  }

  read() {
    const k = this.keys;
    let mx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let mz = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    mx += this.joy.x;
    mz -= this.joy.y;
    const inp = {
      mx, mz,
      dyaw: -this.lookX,
      dpitch: settings.invertY ? this.lookY : -this.lookY,
      sprint: k.has('ShiftLeft') || k.has('ShiftRight') || this.sprintToggle
        || (settings.sprintPush && (this.joy.mag || 0) > 0.92),
      interact: k.has('KeyE') || this.hold.interact,
      attack: this.edges.attack || this.hold.attack || this.mouseAttack,
      ability: this.edges.ability,
      ability2: this.edges.ability2,
      next: this.edges.next,
      use: this.edges.use,
      slide: this.edges.slide,
      lunge: this.edges.lunge,
      ping: this.edges.ping,
      presses: this.presses,
      anyPresses: this.anyPresses,
    };
    this.presses = 0;
    this.anyPresses = 0;
    this.lookX = this.lookY = 0;
    this.edges.attack = this.edges.ability = this.edges.ability2 = this.edges.next = this.edges.use = this.edges.slide = this.edges.lunge = this.edges.ping = false;
    return inp;
  }

  stopSprint() {
    this.sprintToggle = false;
    this.ui.setSprint(false);
  }

  reset() {
    this.keys.clear();
    this.hold.interact = false;
    this.hold.attack = false;
    this.mouseAttack = false;
    this.presses = 0;
    this.anyPresses = 0;
    this.sprintToggle = false;
    this.joy = { id: null, ox: 0, oy: 0, x: 0, y: 0, mag: 0 };
    this.lookId = null;
    this.lookX = this.lookY = 0;
  }
}
