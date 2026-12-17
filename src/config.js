// Números do jogo num lugar só, pra facilitar o balanceamento.

export const ANT = {
  walk: 3.4,
  sprint: 4.6,
  stamina: 4,          // segundos de corrida
  staminaRegen: 0.6,   // por segundo
  eye: 0.42,
  radius: 0.28,
  hurtBoost: 1.4,      // velocidade extra logo após levar dano
  hurtBoostTime: 3.5,
};

export const EGGS = 7;
export const EGG_TIME = 16;         // segundos segurando para coletar um ovo (sozinha)
export const EGG_REACH = 2.3;       // distância máxima para mirar num ovo
export const TERROR_RADIUS = 15;    // coração acelera quando o monstro está perto
export const ESCAPE_RADIUS = 1.8;
export const BOT_MONSTER_SPEED = 0.9;  // monstro controlado pelo computador é um pouco mais lento

export const ANT_NAMES = ['Saúva', 'Tanajura', 'Lava-pés', 'Quenquém', 'Cortadeira'];
export const ANT_COLORS = [0xe8b04a, 0x6fc3df, 0xd46a8c, 0x9bd46a, 0xb48cff];

export const MONSTERS = {
  aranha: {
    name: 'Aranha',
    tagline: 'Arma armadilhas de teia nos túneis.',
    speed: 4.0, eye: 1.05, radius: 0.5, range: 1.9,
    ability: { name: 'Teia', cd: 7, desc: 'Solta uma teia no chão. A formiga que pisar fica presa e é revelada.' },
    color: '#d0392b',
  },
  louva: {
    name: 'Louva-a-deus',
    tagline: 'Some na escuridão e dá o bote.',
    speed: 3.9, eye: 1.5, radius: 0.45, range: 1.9,
    ability: { name: 'Camuflagem', cd: 11, desc: 'Fica quase invisível e silencioso. O bote saindo da camuflagem alcança mais longe.' },
    color: '#8bc34a',
  },
  sapo: {
    name: 'Sapo',
    tagline: 'Lento, mas puxa de longe com a língua.',
    speed: 3.7, eye: 1.15, radius: 0.5, range: 2.0,
    ability: { name: 'Língua', cd: 8, desc: 'Lança a língua até 9 m à frente e puxa a formiga atingida.' },
    color: '#e0b030',
  },
  grilo: {
    name: 'Grilo',
    tagline: 'Rápido e barulhento, pula em cima das presas.',
    speed: 4.2, eye: 0.95, radius: 0.45, range: 1.8,
    ability: { name: 'Salto', cd: 7, desc: 'Um pulo enorme para frente. Cair perto de uma formiga já é um ataque.' },
    color: '#c58b4f',
  },
};
export const MONSTER_KEYS = Object.keys(MONSTERS);
