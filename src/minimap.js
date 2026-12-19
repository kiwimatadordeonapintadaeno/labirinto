// Mapa grosseiro de propósito: minimapa pequeno (gira com você, só o andar
// atual) e mapa grande simplificado (M ou toque). Mostra você, perigo/resgate
// aproximado (posição arredondada) e rainha/saída quando relevante — nada de
// colegas saudáveis. Ovos só aparecem depois que alguma formiga os viu.
import { SIZE, LEVELS, LEVEL_NAMES } from './map.js';
import { fwdX, fwdZ } from './util.js';
import { settings } from './settings.js';

const rough = (v) => Math.round(v / 4) * 4; // aproxima para uma grade de ~4 m

const levelOf = (y) => (y < (LEVELS[0] + LEVELS[1]) / 2 ? 0 : y < (LEVELS[1] + LEVELS[2]) / 2 ? 1 : 2);

export class Minimap {
  constructor(mini, big) {
    this.mini = mini;
    this.big = big;
    this.map = null;
    this.open = false;
    this.lastDraw = 0;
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
      // vertical só-de-formiga: violeta, como a boca no mundo
      const vert = !!n.vertical;
      // túneis na cor da região (bioma): ajuda a saber onde está
      const th = map.themeAt ? map.themeAt(n.x, n.y, n.z) : null;
      const tc = th?.mapColor || '#a07a52';
      const col = vert ? '#b18cff' : ramp ? '#f1e6d4' : n.mon ? tc : '#3fd8e8';
      ctxs[L].fillStyle = col;
      ctxs[L].fillRect(n.cx, n.cz, 1, 1);
      // rampa/vertical aparece nos dois andares que ela liga
      if (ramp || vert) {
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
    this.lastDraw = 0; // redesenha já ao abrir/fechar
    this.lastBig = 0;
  }

  pois(g, me) {
    const out = [];
    const monster = g.role === 'monster';
    const danger = settings.colorblind ? '#ff8c1a' : '#ff5a4a';
    const exitC = settings.colorblind ? '#4da3ff' : '#5fe0d0';
    // só quem precisa de resgate (ou defender o enterro), em posição aproximada
    for (const a of g.ants) {
      if (a === me) continue;
      if (a.state === 'down' || a.state === 'carried')
        out.push({ x: rough(a.x), y: a.y, z: rough(a.z), c: danger, r: 1.6, alert: true });
      else if (a.state === 'buried' && a.spot)
        out.push({ x: rough(a.spot.x), y: a.spot.y, z: rough(a.spot.z), c: '#ffd34d', r: 1.6, alert: !monster });
    }
    // ovos que alguma formiga já viu: marcados para a equipe toda
    if (!monster && !me.egg && !g.exitsPowered)
      for (const e of g.eggs) if (e.known && !e.taken) out.push({ x: e.x, y: e.floor ?? e.y, z: e.z, c: '#ffd34d', r: 1.5, egg: true });
    if (!monster && me.egg) out.push({ x: g.map.hall.x, y: g.map.hall.f, z: g.map.hall.z, c: '#ffd34d', r: 2.2, sq: true });
    if (g.exitsPowered) for (const ex of g.exits) out.push({ x: ex.x, y: ex.y, z: ex.z, c: exitC, r: 1.8, sq: true });
    if (g.hatch.open) out.push({ x: g.hatch.x, y: g.hatch.y, z: g.hatch.z, c: exitC, r: 1.5, sq: true });
    return out;
  }

  dot(ctx, p, s) {
    ctx.fillStyle = p.c;
    ctx.beginPath();
    if (p.sq) ctx.rect(p.x - p.r, p.z - p.r, p.r * 2, p.r * 2);
    else if (p.egg) ctx.ellipse(p.x, p.z, p.r * 0.8, p.r * 1.1, 0, 0, Math.PI * 2);
    else ctx.arc(p.x, p.z, p.r, 0, Math.PI * 2);
    ctx.fill();
    if (p.alert) {
      const pulse = settings.reduceEffects ? 0 : Math.sin(performance.now() / 200) * 0.6;
      if (settings.reduceEffects || Math.sin(performance.now() / 120) > -0.2) {
        ctx.strokeStyle = settings.colorblind ? '#ff8c1a' : '#ff3a2a';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.arc(p.x, p.z, p.r + 1.8 + pulse, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  draw(g, me) {
    if (!this.map || !me) return;
    const nowMs = performance.now();
    // minimapa gira junto com você: precisa ser fluido (era 8 fps e parecia travado)
    if (nowMs - this.lastDraw < 30) return;
    this.lastDraw = nowMs;
    const bigDue = this.open && nowMs - (this.lastBig || 0) >= 125;
    if (bigDue) this.lastBig = nowMs;
    const L = levelOf(me.y);
    const pois = this.pois(g, me);
    // ---- minimapa: centrado em você, sua frente para cima ----
    {
      const c = this.mini, ctx = c.getContext('2d');
      const W = c.width, s = W / 52; // mostra uns 52 m: visão geral, sem precisão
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
      // alvo em outro andar: seta ↑/↓ na borda do minimapa (direção + vertical)
      ctx.font = 'bold 13px system-ui,sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const p of pois) {
        const pl = levelOf(p.y);
        if (pl === L) continue;
        const dx = p.x - me.x, dz = p.z - me.z;
        let sx = cx + (dx * rx + dz * rz) * s, sy = cy - (dx * fx + dz * fz) * s;
        const vx = sx - cx, vy = sy - cy, vl = Math.hypot(vx, vy) || 1, max = W / 2 - 11;
        if (vl > max) { sx = cx + (vx / vl) * max; sy = cy + (vy / vl) * max; }
        ctx.fillStyle = 'rgba(0,0,0,.7)';
        ctx.beginPath(); ctx.arc(sx, sy, 9, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = p.c;
        ctx.fillText(pl > L ? '↑' : '↓', sx, sy + 0.5);
      }
      ctx.textBaseline = 'alphabetic';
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
      ctx.fillRect(cx - tw / 2 - 4, W - 30, tw + 8, 14);
      ctx.fillStyle = '#f1e6d4';
      ctx.fillText(LEVEL_NAMES[L], cx, W - 19);
    }
    if (!bigDue) return;
    // ---- mapa grande: os 3 andares lado a lado, norte para cima ----
    const c = this.big.querySelector('canvas'), ctx = c.getContext('2d');
    const vertical = innerHeight > innerWidth;
    const cell = vertical ? Math.min(innerWidth * 0.9, (innerHeight - 90) / 3.2) : Math.min((innerWidth - 40) / 3.15, innerHeight - 140);
    const pad = cell * 0.05;
    const cw = Math.round(vertical ? cell : cell * 3 + pad * 2), ch = Math.round(vertical ? cell * 3 + pad * 2 : cell);
    if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; } // redimensionar zera e realoca o canvas
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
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
