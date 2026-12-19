// Luzes com contagem fixa (Claude, issue de desempenho).
// O three.js compila um shader por quantidade de luzes visíveis. Quando uma
// PointLight acende/apaga (luzes do mapa por distância, geleia da rainha, ovo
// de ouro, luz da abertura), TODOS os materiais recompilam: medido 970 ms de
// tela congelada por troca. Aqui completamos com luzes "de reserva" (intensidade
// 0, longe) pra que o número de PointLights visíveis nunca mude na partida.
import * as THREE from 'three';

export class LightSlots {
  constructor(scene, target) {
    this.scene = scene;
    this.target = target; // quantas PointLights visíveis sempre
    this.spares = [];
    for (let i = 0; i < target; i++) {
      const l = new THREE.PointLight(0x000000, 0, 0.01, 2);
      l.position.set(0, -9999, 0);
      l.userData.spare = true;
      l.visible = false;
      scene.add(l);
      this.spares.push(l);
    }
    this.lastReal = -1;
  }

  // visível de verdade = ela e todos os pais visíveis
  static shown(o) {
    for (let p = o; p; p = p.parent) if (!p.visible) return false;
    return true;
  }

  // conta as PointLights reais visíveis e acende reservas até o alvo
  balance() {
    let real = 0;
    this.scene.traverse((o) => { if (o.isPointLight && !o.userData.spare && LightSlots.shown(o)) real++; });
    if (real > this.target) this.grow(real);
    if (real === this.lastReal) return real;
    this.lastReal = real;
    const need = this.target - real;
    this.spares.forEach((l, i) => { l.visible = i < need; });
    return real;
  }

  // apareceu mais luz do que o previsto: sobe o alvo uma vez (1 recompilação) e mantém
  grow(n) {
    while (this.spares.length < n) {
      const l = new THREE.PointLight(0x000000, 0, 0.01, 2);
      l.position.set(0, -9999, 0);
      l.userData.spare = true;
      l.visible = false;
      this.scene.add(l);
      this.spares.push(l);
    }
    this.target = n;
    this.lastReal = -1;
  }

  visibleCount() {
    let n = 0;
    this.scene.traverse((o) => { if (o.isPointLight && LightSlots.shown(o)) n++; });
    return n;
  }
}
