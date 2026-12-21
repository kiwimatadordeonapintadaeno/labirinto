// Online (issue #14): salas P2P por WebRTC, sinalização pelo broker público do PeerJS.
// Quem cria a sala é o host (autoridade); o código de 5 letras vira o id do host.
// API: room.create(nick) / room.join(code, nick) / room.send(m) / room.on(tipo, fn).

const PEER_SRC = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sem I/L/O/0/1
const PREFIX = 'formigueiro-v1-';
export const MAX_PLAYERS = 6; // 5 formigas + 1 monstro
export const MIN_PLAYERS = 2;

let loading = null;
function loadPeer() {
  if (window.Peer) return Promise.resolve();
  return (loading ||= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = PEER_SRC;
    s.onload = () => res();
    s.onerror = () => { loading = null; s.remove(); rej(new Error('Sem conexão com a internet')); };
    document.head.appendChild(s);
  }));
}

export const cleanNick = (s) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 14) || 'Formiga';
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

export class Room {
  constructor() {
    this.peer = null;
    this.isHost = false;
    this.conns = new Map(); // host: peerId -> conexão
    this.hostConn = null;   // cliente: conexão com o host
    this.players = [];      // [{ id, nick, host, look }]
    this.handlers = {};
    this.myId = null;
    this.code = null;
    this.started = false;
    this.closed = false;
  }

  on(t, fn) { (this.handlers[t] ||= []).push(fn); return this; }
  off(t) { delete this.handlers[t]; }
  emit(t, ...a) { for (const f of this.handlers[t] || []) { try { f(...a); } catch (e) { console.error(e); } } }

  _open(id) {
    return new Promise((res, rej) => {
      const p = id ? new window.Peer(id, { debug: 0 }) : new window.Peer({ debug: 0 });
      let done = false;
      const fail = (e) => { if (done) return; done = true; try { p.destroy(); } catch {} rej(e); };
      const to = setTimeout(() => fail(Object.assign(new Error('O servidor de salas não respondeu'), { type: 'timeout' })), 12000);
      p.on('open', (myId) => {
        if (done) return;
        done = true; clearTimeout(to);
        this.peer = p; this.myId = myId;
        p.on('error', (e) => this.emit('error', e));
        p.on('disconnected', () => { if (!this.closed) try { p.reconnect(); } catch {} });
        res();
      });
      p.on('error', (e) => { clearTimeout(to); fail(e); });
    });
  }

  // ---------- host ----------
  async create(nick, look = {}) {
    await loadPeer();
    for (let tries = 0; ; tries++) {
      const code = Array.from({ length: 5 }, () => ABC[(Math.random() * ABC.length) | 0]).join('');
      try { await this._open(PREFIX + code); this.code = code; break; } catch (e) {
        if (e.type !== 'unavailable-id' || tries >= 4) throw e;
      }
    }
    this.isHost = true;
    this.players = [{ id: this.myId, nick: cleanNick(nick), host: true, look }];
    this.peer.on('connection', (c) => this._accept(c));
    this.emit('lobby', this.players);
  }

  _accept(c) {
    c.on('open', () => {
      if (this.closed) return c.close();
      if (this.started || this.players.length >= MAX_PLAYERS) {
        c.send({ t: this.started ? 'started' : 'full' });
        setTimeout(() => c.close(), 400);
        return;
      }
      this.conns.set(c.peer, c);
    });
    c.on('data', (m) => {
      if (!m || typeof m !== 'object' || !this.conns.has(c.peer)) return;
      if (m.t === 'hello') {
        if (this.started || this.players.some((p) => p.id === c.peer)) return;
        if (this.players.length >= MAX_PLAYERS) { c.send({ t: 'full' }); return; }
        this.players.push({ id: c.peer, nick: cleanNick(m.nick), host: false, look: m.look && typeof m.look === 'object' ? m.look : {} });
        this._lobby();
        return;
      }
      if (m.t === 'look') { const p = this.players.find((q) => q.id === c.peer); if (p && m.look && typeof m.look === 'object') { p.look = m.look; this._lobby(); } return; }
      this.emit('msg', m, c.peer);
    });
    const drop = () => this._drop(c.peer);
    c.on('close', drop);
    c.on('error', drop);
  }

  _lobby() {
    if (!this.started) this.broadcast({ t: 'lobby', players: this.players, code: this.code });
    this.emit('lobby', this.players);
  }

  _drop(id) {
    if (!this.conns.has(id)) return;
    this.conns.delete(id);
    const i = this.players.findIndex((p) => p.id === id);
    if (i < 0) return;
    const p = this.players.splice(i, 1)[0];
    this._lobby();
    this.emit('left', p);
  }

  broadcast(m, except = null) {
    for (const [id, c] of this.conns) if (id !== except && c.open) { try { c.send(m); } catch {} }
  }
  sendTo(id, m) { const c = this.conns.get(id); if (c && c.open) { try { c.send(m); } catch {} } }

  // ---------- cliente ----------
  async join(code, nick, look = {}) {
    code = cleanCode(code);
    if (code.length < 5) throw new Error('Código incompleto');
    await loadPeer();
    await this._open(null);
    this.code = code;
    await new Promise((res, rej) => {
      let ok = false;
      const fail = (msg) => { if (ok) return; ok = true; clearTimeout(to); rej(new Error(msg)); };
      const to = setTimeout(() => fail('Sala não encontrada'), 10000);
      this.on('error', (e) => { if (e && e.type === 'peer-unavailable') fail('Sala não encontrada'); });
      const c = this.peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      c.on('open', () => {
        if (ok) return;
        ok = true; clearTimeout(to);
        this.hostConn = c;
        c.send({ t: 'hello', nick: cleanNick(nick), look });
        res();
      });
      c.on('data', (m) => {
        if (!m || typeof m !== 'object') return;
        if (m.t === 'lobby') { this.players = m.players; this.emit('lobby', m.players); }
        else if (m.t === 'full') { fail('A sala está cheia'); this.emit('kicked', 'A sala está cheia'); }
        else if (m.t === 'started') { fail('A partida já começou'); this.emit('kicked', 'A partida já começou'); }
        else this.emit('msg', m, c.peer);
      });
      c.on('close', () => { if (!this.closed) this.emit('hostLeft'); });
    });
  }

  // host: manda pra todos; cliente: manda pro host
  send(m) {
    if (this.isHost) this.broadcast(m);
    else if (this.hostConn && this.hostConn.open) { try { this.hostConn.send(m); } catch {} }
  }
  setLook(look) {
    const me = this.players.find((p) => p.id === this.myId);
    if (me) me.look = look;
    if (this.isHost) this._lobby(); else this.send({ t: 'look', look });
  }

  leave() {
    this.closed = true;
    try { this.peer && this.peer.destroy(); } catch {}
    this.peer = null; this.hostConn = null;
    this.conns.clear();
    this.handlers = {};
  }
}
