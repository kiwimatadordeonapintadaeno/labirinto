// Cachoeira (debate #12): cenario vivo que muda gameplay sem texto.
// Perto dela, a agua abafa tudo: correr nao solta anel de barulho e o
// loop de proximidade/passo do monstro ficam fracos. Risco x recompensa:
// tu some do ouvido dele, mas tambem nao ouve ele chegando.
// Visual barato: 2 planos aditivos cruzados + poco, sem luz nova.
import * as THREE from 'three';
export const FALL_R = 7;
export class Waterfall {
  constructor(g) {
    this.g = g;
    const spots = g.map.fungusSpots || [];
    const s = spots[Math.floor(spots.length / 2)] || { x: 0, y: 0, z: 0 };
    this.x = s.x; this.y = s.y; this.z = s.z;
    const mat = new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.planes = [];
    for (let i = 0; i < 2; i++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 6), mat);
      p.position.set(this.x, this.y + 3, this.z);
      p.rotation.y = i * Math.PI / 2;
      g.scene.add(p); this.planes.push(p);
    }
    const pool = new THREE.Mesh(new THREE.CircleGeometry(2.4, 24), new THREE.MeshBasicMaterial({ color: 0x3a7ab8, transparent: true, opacity: 0.55, depthWrite: false, fog: false }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(this.x, this.y + 0.05, this.z);
    g.scene.add(pool);
  }
  near(e) { return Math.hypot(e.x - this.x, e.z - this.z) < FALL_R && Math.abs(e.y - this.y) < 4; }
  update() { const k = 0.22 + 0.08 * Math.sin(this.g.now * 3); for (const p of this.planes) p.material.opacity = k; }
}
