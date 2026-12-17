// Mapa: minimapa redondo no canto (gira junto com você, só o andar atual)
// e mapa grande (M ou toque no minimapa) com os 3 andares e os nomes das câmaras.
import { SIZE, LEVELS, LEVEL_NAMES, LANDMARKS } from './map.js';
import { fwdX, fwdZ } from './util.js';

const levelOf = (y) => (y < (LEVELS[0] + LEVELS[1]) / 2 ? 0 : y < (LEVELS[1] + LEVELS[2]) / 2 ? 1 : 2);

export class Minimap {
  constructor(mini, big) {
    this.mini = mini;
    this.big = big;
    this.map = null;
    this.open = false;
  }

  // desenha cada andar uma vez num bitmap 64x64 (1 pixel = 1 m)
  build(map) {
    this.map = map;
    this.layers = [0, 1, 2].map(() => {
      const c = document.createElement('canvas');
      c.width = c.height = SIZE;
      return c;
    });
    const ctxs = this.layers.map((c) => c.getContext('2d'));
    for (const n of map.nodes) {
      const L = levelOf(n.y);
      const off = n.y - LEVELS[L];
      const ramp = Math.abs(off) > 1.2 && n.mon;
      const col = ramp ? '#6fc38f' : n.mon ? '#a07a52' : '#8a5fc0';
      ctxs[L].fillStyle = col;
      ctxs[L].fillRect(n.cx, n.cz, 1, 1);
      // rampa aparece nos dois andares que ela liga
      if (ramp) {
        const L2 = off > 0 ? L + 1 : L - 1;
        if (L2 >= 0 && L2 < 3) {
          ctxs[L2].fillStyle = col;
          ctxs[L2].fillRect(n.cx, n.cz, 1, 1);
        }
      }
    }
  }

  toggle(on = !this.open) {
    this.open = on;
    this.big.hidden = !on;
  }

  pois(g, me) {
    const out = [];
    const monster = g.role === 'monster';
    if (monster) for (const e of g.eggs) if (!e.taken) out.push({ x: e.x, y: e.y, z: e.z, c: '#ffd34d', r: 1.3 });
    // colega em perigo pisca com um anel vermelho
    const help = (a) => !monster && (a.state === 'down' || a.state === 'carried' || a.state === 'buried');
    if (!monster)
      for (const a of g.ants) if (a !== me && a.inGame && a.state !== 'buried') out.push({ x: a.x, y: a.y, z: a.z, c: '#' + a.color.toString(16).padStart(6, '0'), r: 1.1, alert: help(a) });
    for (const a of g.ants) if (a.state === 'buried') out.push({ x: a.spot.x, y: a.spot.y, z: a.spot.z, c: '#ff5a4a', r: 1.3, alert: help(a) });
    if (!monster && me.egg) out.push({ x: g.map.hall.x, y: g.map.hall.f, z: g.map.hall.z, c: '#ffd34d', r: 2.2, sq: true });
    if (g.exitsPowered) for (const ex of g.exits) out.push({ x: ex.x, y: ex.y, z: ex.z, c: '#5fe0d0', r: 1.8, sq: true });
    if (g.hatch.open) out.push({ x: g.hatch.x, y: g.hatch.y, z: g.hatch.z, c: '#5fe0d0', r: 1.5, sq: true });
    return out;
  }

  dot(ctx, p, s) {
    ctx.fillStyle = p.c;
    ctx.beginPath();
    if (p.sq) ctx.rect(p.x - p.r, p.z - p.r, p.r * 2, p.r * 2);
    else ctx.arc(p.x, p.z, p.r, 0, Math.PI * 2);
    ctx.fill();
    if (p.alert && Math.sin(performance.now() / 120) > -0.2) {
      ctx.strokeStyle = '#ff3a2a';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(p.x, p.z, p.r + 1.8 + Math.sin(performance.now() / 200) * 0.6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  draw(g, me) {
    if (!this.map || !me) return;
    const L = levelOf(me.y);
    const pois = this.pois(g, me);
    // ---- minimapa: centrado em você, sua frente para cima ----
    {
      const c = this.mini, ctx = c.getContext('2d');
      const W = c.width, s = W / 44; // mostra uns 44 m de diâmetro
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, W);
      ctx.fillStyle = 'rgba(10,6,4,.78)';
      ctx.beginPath();
      ctx.arc(W / 2, W / 2, W / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.clip();
      const fx = fwdX(me.yaw), fz = fwdZ(me.yaw), rx = -fz, rz = fx;
      const cx = W / 2, cy = W / 2;
      ctx.setTransform(rx * s, -fx * s, rz * s, -fz * s, cx - (me.x * rx + me.z * rz) * s, cy + (me.x * fx + me.z * fz) * s);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.layers[L], 0, 0);
      for (const p of pois) if (levelOf(p.y) === L) this.dot(ctx, p, s);
      ctx.restore();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      // você
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 7);
      ctx.lineTo(cx + 5, cy + 5);
      ctx.lineTo(cx, cy + 2);
      ctx.lineTo(cx - 5, cy + 5);
      ctx.fill();
      ctx.font = 'bold 10px system-ui,sans-serif';
      ctx.textAlign = 'center';
      const tw = ctx.measureText(LEVEL_NAMES[L]).width;
      ctx.fillStyle = 'rgba(0,0,0,.7)';
      ctx.fillRect(cx - tw / 2 - 4, W - 21, tw + 8, 14);
      ctx.fillStyle = '#f1e6d4';
      ctx.fillText(LEVEL_NAMES[L], cx, W - 10);
    }
    if (!this.open) return;
    // ---- mapa grande: os 3 andares lado a lado, norte para cima ----
    const c = this.big.querySelector('canvas'), ctx = c.getContext('2d');
    const vertical = innerHeight > innerWidth;
    const cell = vertical ? Math.min(innerWidth * 0.9, (innerHeight - 90) / 3.2) : Math.min((innerWidth - 40) / 3.15, innerHeight - 140);
    const pad = cell * 0.05;
    c.width = vertical ? cell : cell * 3 + pad * 2;
    c.height = vertical ? cell * 3 + pad * 2 : cell;
    ctx.imageSmoothingEnabled = false;
    const s = cell / SIZE;
    for (let k = 2, i = 0; k >= 0; k--, i++) {
      const ox = vertical ? 0 : i * (cell + pad), oy = vertical ? i * (cell + pad) : 0;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = k === L ? 'rgba(40,24,14,.95)' : 'rgba(16,10,7,.9)';
      ctx.fillRect(ox, oy, cell, cell);
      ctx.strokeStyle = k === L ? '#ffd34d' : 'rgba(241,230,212,.25)';
      ctx.lineWidth = 2;
      ctx.strokeRect(ox + 1, oy + 1, cell - 2, cell - 2);
      ctx.setTransform(s, 0, 0, s, ox, oy);
      ctx.drawImage(this.layers[k], 0, 0);
      for (const p of pois) if (levelOf(p.y) === k) this.dot(ctx, p, s);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.font = `bold ${Math.max(11, cell / 26)}px system-ui,sans-serif`;
      ctx.textAlign = 'center';
      for (const o of this.map.landmarks) {
        if (levelOf(o.f + 0.5) !== k) continue;
        ctx.fillStyle = 'rgba(0,0,0,.6)';
        const t = LANDMARKS[o.landmark].name, w = ctx.measureText(t).width;
        ctx.fillRect(ox + o.x * s - w / 2 - 3, oy + o.z * s - 9, w + 6, 15);
        ctx.fillStyle = '#f1e6d4';
        ctx.fillText(t, ox + o.x * s, oy + o.z * s + 2);
      }
      ctx.textAlign = 'left';
      ctx.fillStyle = k === L ? '#ffd34d' : '#f1e6d4';
      ctx.fillText(LEVEL_NAMES[k] + (k === L ? ' (você)' : ''), ox + 8, oy + 18);
      if (k === L) {
        const px = ox + me.x * s, pz = oy + me.z * s, fx = fwdX(me.yaw), fz = fwdZ(me.yaw);
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.moveTo(px + fx * 9, pz + fz * 9);
        ctx.lineTo(px - fx * 5 - fz * 6, pz - fz * 5 + fx * 6);
        ctx.lineTo(px - fx * 5 + fz * 6, pz - fz * 5 - fx * 6);
        ctx.fill();
      }
    }
  }
}
