// v2.3.6: palco do sorteio — silhuetas 3D dos modelos reais dos monstros.
// Renderer próprio num canvas pequeno, criado só na 1ª vez que cai monstro
// e reaproveitado depois. show(k, lit): troca o modelo; lit=false é a
// silhueta escura, lit=true ganha as cores.
import * as THREE from 'three';
import { builders } from './models.js';

let stage = null;

function build(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 100);
  const lights = new THREE.Group();
  lights.add(new THREE.HemisphereLight(0xffe2c0, 0x2a1408, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(3, 5, -4);
  lights.add(key);
  const rim = new THREE.DirectionalLight(0xff9a50, 1.2);
  rim.position.set(-4, 2, 4);
  lights.add(rim);
  scene.add(lights);
  const sil = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const pivot = new THREE.Group();
  scene.add(pivot);
  const models = {};
  for (const [k, make] of Object.entries(builders)) {
    const m = make();
    m.root.traverse((o) => { if (o.userData?.isBlobShadow) o.visible = false; });
    // centraliza e mede uma vez (a lacraia é comprida: enquadra pelo tamanho)
    const box = new THREE.Box3().setFromObject(m.root);
    const c = box.getCenter(new THREE.Vector3());
    const r = box.getBoundingSphere(new THREE.Sphere()).radius;
    m.root.position.sub(c);
    const holder = new THREE.Group();
    holder.add(m.root);
    holder.visible = false;
    pivot.add(holder);
    models[k] = { holder, r };
  }
  let cur = null, raf = 0, t0 = performance.now();
  const size = () => {
    const w = canvas.clientWidth || 300, h = canvas.clientHeight || 300;
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  };
  const frame = () => {
    raf = requestAnimationFrame(frame);
    const t = (performance.now() - t0) / 1000;
    pivot.rotation.y = -0.55 + Math.sin(t * 0.9) * 0.35; // vira devagar, mostrando a cara
    renderer.render(scene, cam);
  };
  return {
    show(k, lit) {
      if (cur) cur.holder.visible = false;
      cur = models[k];
      if (!cur) return;
      cur.holder.visible = true;
      scene.overrideMaterial = lit ? null : sil;
      lights.visible = !!lit;
      size();
      const d = (cur.r * 0.82) / Math.sin((cam.fov * Math.PI) / 360);
      cam.position.set(0, d * 0.42, -d * 0.91); // de frente (modelos olham p/ -Z), um pouco de cima
      cam.lookAt(0, 0, 0);
    },
    start() { cancelAnimationFrame(raf); t0 = performance.now(); size(); frame(); },
    stop() { cancelAnimationFrame(raf); raf = 0; },
  };
}

export function silStage(canvas) {
  if (!stage) {
    try { stage = build(canvas); } catch { stage = null; }
  }
  return stage;
}
