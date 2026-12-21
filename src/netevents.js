// Online (issue #14, parte do Muse): eventos do MUNDO host -> clientes.
// O snapshot do netsync cobre entidades/ovos/globais; aqui vai o resto:
// torrão/parede de terra (gancho onV180), eventos da partida (events.js via
// game.netEvent), barreiras (folha/graveto/entulho), teias, armadilhas,
// seiva, itens no chão e pedrinha voando. Host manda; cliente só desenha —
// quem decide continua sendo o host (cliente não atordoa, não prende, não pega).
import * as THREE from 'three';
import { V180 } from './game.js';

const r3 = (v) => Math.round(v * 1000) / 1000;
const nearIn = (arr, x, z, max = 1.2) => {
  let best = null, bd = max;
  for (const o of arr || []) { const d = Math.hypot(o.x - x, o.z - z); if (d < bd) { bd = d; best = o; } }
  return best;
};

export function plugNetEvents(game) {
  const net = game.net;
  if (!net) return null;
  const ents = () => [...game.ants, game.monster];
  const slotOf = (e) => (e ? ents().indexOf(e) : -1);
  let lastWorld = '';
  const seenStones = new WeakSet();

  if (net.isHost) {
    game.onV180 = (ev) => net.send('v180', { type: ev.type, x: r3(ev.x), y: r3(ev.y), z: r3(ev.z), by: slotOf(ev.by) });
    game.netEvent = (kind, data) => net.send('match', { kind, ...data });
  } else {
    net.on('v180', (d) => applyV180(game, d, ents));
    net.on('match', (d) => game.events.applyRemote(d.kind, d));
    net.on('world', (d) => applyWorld(game, d));
    net.on('stone', (d) => {
      const by = ents()[d.by] || game.ants[0];
      game.throwStone({ from: d.from, to: d.to, land: d.land, hit: d.hit ? game.monster : null, dist: d.dist }, by);
      game.near(d.land) && game.sfx.throwIt?.();
    });
  }

  // host: manda o estado do mundo só quando muda (listas pequenas)
  function frame() {
    if (!net.isHost) return;
    for (const s of game.stones || []) {
      if (seenStones.has(s)) continue;
      seenStones.add(s);
      net.send('stone', { from: s.p.from, to: s.p.to, land: s.p.land, hit: !!s.p.hit, dist: s.p.dist, by: slotOf(s.by) });
    }
    const world = {
      blockers: game.blockers.map((b) => ({ kind: b.kind, x: r3(b.x), y: r3(b.y), z: r3(b.z), hp: b.hp, broken: !!b.broken, up: !!b.up })),
      webs: game.webs.map((w) => [r3(w.x), r3(w.y), r3(w.z)]),
      traps: game.webtrap.traps.map((t) => [r3(t.x), r3(t.y), r3(t.z), r3(t.yaw)]),
      puddles: game.puddles.map((p) => [r3(p.x), r3(p.y), r3(p.z)]),
      items: game.items.map((i) => ({ type: i.type, x: r3(i.x), y: r3(i.y), z: r3(i.z), gone: !!i.gone })),
    };
    const sig = JSON.stringify(world);
    if (sig === lastWorld) return;
    lastWorld = sig;
    net.send('world', world);
  }

  const api = { frame };
  game.netEvents = api;
  return api;
}

function applyV180(game, d, ents) {
  const by = d.by >= 0 ? ents()[d.by] : null;
  if (d.type.startsWith('clod')) {
    const c = nearIn(game.clods, d.x, d.z, 2);
    if (!c) return;
    if (d.type === 'clodDrop') { c.fallAt = game.now + V180.clodFall; c.droppedBy = by; game.near(c) && game.sfx.hit(); }
    else { c.fallAt = 0; c.readyAt = game.now + V180.clodCooldown; c.hp = V180.clodHp; c.group.visible = false; if (d.type !== 'clodBreak') game.debris?.emit(c.x, c.y + 0.4, c.z, 0x8a6a4a, 40, 2.6, 2.0); game.near(c) && game.sfx.hit(); }
    return;
  }
  if (d.type === 'wallBuild') {
    const s = nearIn(game.wallSpots, d.x, d.z, 2);
    if (s && !s.wall) game.buildDirtWall(by || game.ants[0], s);
    return;
  }
  // wallExpire / wallBreak
  const b = nearIn(game.blockers.filter((q) => q.kind === 'dirtwall' && !q.broken), d.x, d.z, 2);
  if (b) {
    b.broken = true; b.group.visible = false;
    if (b.spot) b.spot.wall = null;
    game.debris?.emit(b.x, b.y + 0.6, b.z, 0x8a6a4a, 30, 2.2, 1.6);
    game.near(b) && game.sfx.hit();
  }
}

function applyWorld(game, d) {
  // barreiras: atualiza as que existem; parede/entulho que sumiu no host some aqui
  const hostKeys = new Set();
  for (const hb of d.blockers || []) {
    const b = nearIn(game.blockers.filter((q) => q.kind === hb.kind), hb.x, hb.z, 1.5);
    if (!b) continue;
    hostKeys.add(b);
    if (b.hp !== hb.hp) { b.hp = hb.hp; b.shakeT = 0.28; game.applyBlockerWear?.(b); }
    if (hb.up !== !!b.up && b.kind === 'twig') { b.up = hb.up; game.poseTwig?.(b); }
    if (hb.broken && !b.broken) { b.broken = true; if (b.spot) b.spot.wall = null; }
    if (b.group) b.group.visible = !b.broken;
  }
  for (const b of game.blockers)
    if ((b.kind === 'dirtwall' || b.kind === 'rubble') && !b.broken && !hostKeys.has(b) &&
        !nearIn(d.blockers.filter((q) => q.kind === b.kind), b.x, b.z, 1.5)) {
      b.broken = true; if (b.group) b.group.visible = false; if (b.spot) b.spot.wall = null;
    }
  // teias de chão / armadilhas / seiva: lista do host manda
  syncList(game.webs, d.webs, (w) => game.removeWeb(w), ([x, y, z]) => {
    let mesh = null;
    if (game.webTex) {
      mesh = new THREE.Mesh(new THREE.CircleGeometry(0.95, 24), new THREE.MeshBasicMaterial({ map: game.webTex, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
      mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, y + 0.04, z); game.scene.add(mesh);
    }
    game.webs.push({ x, y, z, mesh });
  });
  syncList(game.webtrap.traps, d.traps, (t) => game.webtrap.remove(t), ([x, y, z, yaw]) => {
    game.webtrap.traps.push({ x, y, z, yaw, mesh: game.webtrap.mesh(x, y, z, yaw), born: game.now });
  });
  syncList(game.puddles, d.puddles, (p) => { game.scene.remove(p.mesh); game.puddles.splice(game.puddles.indexOf(p), 1); }, ([x, y, z]) => {
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.9, 20), new THREE.MeshStandardMaterial({ color: 0xc8c030, emissive: 0x3a3a08, transparent: true, opacity: 0.85, roughness: 0.1, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, y + 0.05, z); game.scene.add(mesh);
    game.puddles.push({ x, y, z, mesh, until: game.now + 45 });
  });
  // itens no chão (inclui vagalume soltado): some/aparece igual ao host
  for (const hi of d.items || []) {
    const it = nearIn(game.items.filter((q) => q.type === hi.type), hi.x, hi.z, 1.5);
    if (it) { it.gone = hi.gone; if (it.group) { it.group.visible = !hi.gone; if (!hi.gone && !it.group.parent) game.scene.add(it.group); } }
    else if (!hi.gone) game.items.push(game.spawnItem(hi.type, hi.x, hi.y, hi.z));
  }
  game.firefly?.update();
}

function syncList(local, remote, remove, add) {
  const want = remote || [];
  for (const o of [...local])
    if (!want.some(([x, , z]) => Math.hypot(o.x - x, o.z - z) < 0.6)) remove(o);
  for (const p of want)
    if (!local.some((o) => Math.hypot(o.x - p[0], o.z - p[2]) < 0.6)) add(p);
}
