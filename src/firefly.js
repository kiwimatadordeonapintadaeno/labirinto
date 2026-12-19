// Vagalume (v1.9.8, issue #9): um por partida, luz de verdade (~6 m) que
// segue quem carrega e fica onde soltou — mas denuncia a portadora: o bot
// monstro percebe quem carrega a até 14 m, sem linha de vista.
// A PointLight nasce VISÍVEL junto com o item, no nascimento da partida, e
// nunca nasce/morre no meio dela (trocar a contagem de luzes recompila todos
// os shaders: ~1 s travado no celular fraco — ver lightslots.js). O alvo do
// LightSlots já conta +1 pra ela. Daí em diante ela só muda de posição e de
// intensidade (pulso suave). Usar = soltar no chão, sem consumir.
import * as THREE from 'three';

export const FIREFLY = {
  RANGE: 6,        // m de luz ao redor
  INTENSITY: 2.4,  // brilho base (pulsa ±15%)
  SENSE: 14,       // bot monstro percebe a portadora até aqui, sem linha de vista
  COLOR: 0xc6ff5e,
};

export class Firefly {
  constructor(g) {
    this.g = g;
    this.light = null;
    this.x = this.y = this.z = 0;
  }

  // chamado no spawn do item; só a primeira vez cria a luz (nascimento da
  // partida). Soltar/trocar depois não cria luz nova: a mesma se move.
  birth(x, y, z) {
    if (this.light) return this.light;
    const l = new THREE.PointLight(FIREFLY.COLOR, FIREFLY.INTENSITY, FIREFLY.RANGE, 1.2);
    l.visible = true;
    l.userData.firefly = true;
    this.g.scene.add(l);
    this.light = l;
    this.move(x, y + 0.35, z);
    return l;
  }

  move(x, y, z) {
    this.x = x; this.y = y; this.z = z;
    this.light.position.set(x, y, z);
  }

  // segue a portadora (inclusive carregada no casulo: aceito, a luz vai junto
  // com a vítima) ou fica no item solto no chão. Sem alocação: varre as
  // formigas e, se ninguém carrega, os itens.
  update() {
    const l = this.light;
    if (!l) return;
    const g = this.g;
    let found = false;
    for (const a of g.ants) {
      if (a.item !== 'vagalume') continue;
      this.move(a.x, a.y + 0.5, a.z);
      found = true;
      break;
    }
    if (!found) {
      for (const it of g.items) {
        if (it.type !== 'vagalume' || it.gone) continue;
        this.move(it.x, it.y + 0.35, it.z);
        break;
      }
    }
    // pulso suave: só intensidade, a luz nunca apaga nem some da cena
    l.intensity = FIREFLY.INTENSITY * (0.85 + 0.15 * Math.sin(g.now * 2.6));
  }
}
