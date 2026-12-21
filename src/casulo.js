// Casulo por dentro (v2.3.14): quem está enterrada vê uma casca 3D de terra e
// seda parada no mundo em volta da cabeça. Os buracos fecham conforme o tempo
// do enterro passa. Antes isso era um filtro de tela que girava junto com a câmera.
import * as THREE from 'three';

let _tex = null;
function textures() {
  if (_tex) return _tex;
  let s = 91;
  const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const W = 512, H = 256;
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  // cor: terra escura com torrões, fios de seda claros por cima
  const col = mk(), g = col.getContext('2d');
  g.fillStyle = '#3a2614'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) {
    const v = 30 + R() * 70;
    g.fillStyle = `rgb(${v * 1.25 | 0},${v * 0.85 | 0},${v * 0.5 | 0})`;
    g.beginPath(); g.arc(R() * W, R() * H, 1 + R() * (R() < 0.9 ? 4 : 12), 0, 7); g.fill();
  }
  g.lineCap = 'round';
  for (let i = 0; i < 420; i++) {
    g.strokeStyle = `rgba(235,225,200,${0.15 + R() * 0.45})`;
    g.lineWidth = 0.6 + R() * 1.8;
    g.beginPath();
    let x = R() * W, y = R() * H;
    g.moveTo(x, y);
    const a = R() * 7;
    for (let k = 0; k < 8; k++) { x += Math.cos(a + (R() - 0.5)) * 22; y += Math.sin(a + (R() - 0.5)) * 12; g.lineTo(x, y); }
    g.stroke();
  }
  // alfa: manchas macias (onde a terra ainda não cobriu); o limite sobe/desce no jogo
  const al = mk(), h = al.getContext('2d');
  h.fillStyle = '#c0c0c0'; h.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) {
    const x = R() * W, y = R() * H, r = 18 + R() * 40;
    const gr = h.createRadialGradient(x, y, 0, x, y, r);
    const v = 0;
    gr.addColorStop(0, `rgba(${v},${v},${v},0.9)`); gr.addColorStop(0.5, `rgba(${v},${v},${v},0.45)`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
    h.fillStyle = gr; h.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // os fios de seda nunca viram buraco
  h.strokeStyle = '#fff';
  s = 91; // mesma semente: não precisa bater com a cor, só ser denso
  for (let i = 0; i < 90; i++) {
    h.lineWidth = 1.5 + R() * 2;
    h.beginPath();
    let x = R() * W, y = R() * H;
    h.moveTo(x, y);
    const a = R() * 7;
    for (let k = 0; k < 8; k++) { x += Math.cos(a + (R() - 0.5)) * 22; y += Math.sin(a + (R() - 0.5)) * 12; h.lineTo(x, y); }
    h.stroke();
  }
  const t1 = new THREE.CanvasTexture(col), t2 = new THREE.CanvasTexture(al);
  t1.colorSpace = THREE.SRGBColorSpace;
  for (const t of [t1, t2]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 1); }
  // terra que vai tomando conta: sobe do chão em torrões (alfa alto = cobre primeiro)
  const dc = mk(), d = dc.getContext('2d');
  d.fillStyle = '#5a3a1c'; d.fillRect(0, 0, W, H);
  for (let i = 0; i < 3200; i++) {
    const v = 45 + R() * 85;
    d.fillStyle = `rgb(${v * 1.3 | 0},${v * 0.88 | 0},${v * 0.5 | 0})`;
    d.beginPath(); d.arc(R() * W, R() * H, 1 + R() * (R() < 0.85 ? 3 : 9), 0, 7); d.fill();
  }
  const da = mk(), e = da.getContext('2d');
  const lg = e.createLinearGradient(0, 0, 0, H);
  lg.addColorStop(0, '#383838'); lg.addColorStop(0.55, '#8a8a8a'); lg.addColorStop(1, '#f0f0f0');
  e.fillStyle = lg; e.fillRect(0, 0, W, H);
  for (let i = 0; i < 160; i++) {
    const x = R() * W, y = R() * H, r = 12 + R() * 50;
    const gr = e.createRadialGradient(x, y, 0, x, y, r);
    const v = R() < 0.55 ? 255 : 0;
    gr.addColorStop(0, `rgba(${v},${v},${v},0.5)`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
    e.fillStyle = gr; e.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t3 = new THREE.CanvasTexture(dc), t4 = new THREE.CanvasTexture(da);
  t3.colorSpace = THREE.SRGBColorSpace;
  t3.wrapS = t3.wrapT = THREE.RepeatWrapping; t3.repeat.set(3, 2);
  t4.wrapS = THREE.RepeatWrapping;
  return (_tex = { col: t1, al: t2, dirt: t3, dirtA: t4 });
}

// casca irregular: esfera amassada com ruído fixo
function shellGeo(r, seed) {
  const geo = new THREE.SphereGeometry(r, 64, 40);
  const p = geo.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = Math.sin(x * 9 + seed) * Math.cos(z * 8 - seed) * 0.5 + Math.sin(y * 11 + x * 4) * 0.35 + Math.sin(z * 17 + y * 13) * 0.15;
    const k = 1 + n * 0.16;
    p.setXYZ(i, x * k, y * k * 0.92, z * k);
    // sombra nas reentrâncias
    const sh = 0.55 + 0.45 * (n * 0.5 + 0.5);
    c.set([sh, sh, sh], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  geo.computeVertexNormals();
  return geo;
}

export class CocoonShell {
  constructor(scene) {
    const { col, al, dirt, dirtA } = textures();
    this.group = new THREE.Group();
    this.group.visible = false;
    // casca de fora: terra e seda, buracos fecham com o tempo
    this.outer = new THREE.Mesh(shellGeo(0.5, 1.3), new THREE.MeshBasicMaterial({
      map: col, alphaMap: al, alphaTest: 0.5, side: THREE.BackSide, vertexColors: true, fog: false, color: 0xb09070,
    }));
    // camada de dentro: só fios de seda, mais perto do rosto
    this.inner = new THREE.Mesh(shellGeo(0.34, 4.1), new THREE.MeshBasicMaterial({
      map: col, alphaMap: al, alphaTest: 0.9, side: THREE.DoubleSide, vertexColors: true, fog: false, color: 0xe8dcc8,
    }));
    this.inner.rotation.set(0.6, 1.1, 0.2);
    // terra por dentro de tudo: começa invisível e no fim tapa a visão inteira
    this.dirt = new THREE.Mesh(shellGeo(0.24, 7.7), new THREE.MeshBasicMaterial({
      map: dirt, alphaMap: dirtA, alphaTest: 1, side: THREE.DoubleSide, vertexColors: true, fog: false, color: 0x9a7a5a,
    }));
    this.dirt.visible = false;
    this.group.add(this.dirt);
    for (const m of [this.outer, this.inner, this.dirt]) { m.renderOrder = 5; m.frustumCulled = false; m.userData.noLook = true; }
    this.group.add(this.outer, this.inner);
    scene.add(this.group);
    this.spot = null;
  }

  // close: 0 = acabou de ser enterrada (muitos buracos), 1 = casulo quase fechado
  update(on, pos, spot, close, now, calm) {
    if (!on) { this.group.visible = false; this.spot = null; return; }
    if (this.spot !== spot) {
      // fica parado no mundo: posição fixa onde a formiga foi enterrada
      this.spot = spot;
      this.group.position.copy(pos);
      this.group.rotation.y = Math.random() * Math.PI * 2;
    }
    this.group.visible = true;
    const c = Math.min(1, Math.max(0, close));
    this.outer.material.alphaTest = 0.5 - c * 0.42;
    this.inner.material.alphaTest = 0.97 - c * 0.25;
    // respira devagar, apertando um pouco conforme fecha
    const br = calm ? 0 : Math.sin(now * 1.6) * 0.02;
    this.group.scale.setScalar(1 - c * 0.18 + br);
    // a terra entra a partir de ~1/4 do tempo e cobre tudo um pouco antes do fim
    const d = Math.min(1, Math.max(0, (c - 0.25) / 0.68));
    this.dirt.visible = d > 0;
    this.dirt.material.alphaTest = Math.max(0.001, 1 - d * 1.02);
    this.dirt.material.color.set(0xd0a878).multiplyScalar(1 - d * 0.4);
  }

  dispose() {
    this.group.parent?.remove(this.group);
    for (const m of [this.outer, this.inner, this.dirt]) { m.geometry.dispose(); m.material.dispose(); }
  }
}
