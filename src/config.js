// Números do jogo num lugar só, pra facilitar o balanceamento.

export const ANT = {
  walk: 3.4,
  sprint: 4.6,
  stamina: 5,          // segundos de corrida
  staminaRegen: 0.75,  // por segundo
  eye: 0.42,
  radius: 0.28,
  hurtBoost: 1.2,      // velocidade extra logo após levar dano
  hurtBoostTime: 3,
  crawl: 0.7,          // rastejando depois de cair
};

// Enterro e resgate
export const BURY_TIME = 30;      // segundos enterrada até ser eliminada
export const MAX_BURIALS = 3;     // na 3ª vez que é enterrada, a formiga é eliminada na hora
export const WIGGLE_PRESS = 1 / 34; // quanto cada aperto de E solta a formiga carregada
export const WIGGLE_DECAY = 0.03;   // por segundo, se parar de se debater
export const LIFT_TIME = 3.5;      // segurar para levantar uma formiga caída
export const DIG_TIME = 3;        // segurar para desenterrar
export const RESCUE_REACH = 1.8;
export const CARRY_SPEED = 0.9;   // monstro carregando anda um pouco mais devagar
export const BURIAL_SPOTS = 10;     // lugares nas paredes onde o monstro pode enterrar
export const BITES_TO_DROP = 15;    // mordidas no monstro (carregando) para ele soltar a formiga (só colega solta)
export const BITE_CD = 0.3;         // intervalo mínimo entre mordidas de uma formiga
export const HEAL_TIME = 8;         // colega curando uma formiga ferida
export const SELF_HEAL_TIME = 25;   // se curando sozinha perto de fungos brilhantes
export const SHIELD_TIME = 15;      // formiga desenterrada aguenta 1 golpe nesse tempo

// Visão: neblina e luz de cada lado (formiga enxerga 3x, monstro 2x a versão inicial)
export const VIEW = {
  ant: { fog: 0.037, fogColor: 0x070403, ambient: 0.6, lamp: 4.5, lampRange: 26, lampColor: 0xffcf9a },
  monster: { fog: 0.0375, fogColor: 0x0a0608, ambient: 0.8, lamp: 5, lampRange: 26, lampColor: 0xb8a8ff },
};

export const EGGS = 7;
export const EGG_TIME = 13;         // segundos segurando para coletar um ovo (sozinha)
// Fim de jogo
export const EXIT_DIG_TIME = 12;     // segurar E para cavar o tampão de uma saída (sozinha)
export const COLLAPSE_TIME = 90;     // depois da 1ª saída aberta (ou escotilha fechada), tudo desaba
export const LATE_COLLAPSE_AT = 600; // partida longa demais: o formigueiro começa a desabar sozinho
export const LATE_COLLAPSE_TIME = 120;
export const HATCH_REACH = 1.1;
// Obstáculos: portas de folha (o monstro quebra clicando várias vezes) e gravetos (formiga derruba)
export const LEAF_DOORS = 6;
export const LEAF_HP = 8;           // cliques do monstro para rasgar uma porta de folha
export const TWIGS = 8;
export const TWIG_HP = 6;           // cliques para quebrar um graveto derrubado
export const TWIG_STUN = 2.5;       // monstro atingido pelo graveto fica tonto
export const BREAK_CD = 0.22;       // intervalo mínimo entre cliques quebrando
// Esconderijos: montes de folhas secas
export const HIDES = 14;
export const HIDE_REACH = 1.7;
export const SEARCH_MISS_CD = 1.6;  // monstro que vasculha um esconderijo vazio perde esse tempo
// Itens (1 por formiga; F ou botão para usar)
export const ITEMS = {
  mel: { name: 'Gota de melada', desc: 'cura e enche o fôlego', color: 0xffa21a, weight: 3 },
  pedra: { name: 'Pedrinha', desc: 'jogue para fazer barulho longe e enganar o monstro', color: 0xb0a8a0, weight: 3 },
  seiva: { name: 'Seiva grudenta', desc: 'deixa uma poça que gruda e atrasa o monstro', color: 0xd8e04a, weight: 2 },
  esporo: { name: 'Esporo luminoso', desc: 'clarão: o monstro perto e de frente fica tonto e solta quem carrega', color: 0x7affd8, weight: 2 },
  pa: { name: 'Pá de quitina', desc: 'cava saídas e desenterra 2x mais rápido (só carregar)', color: 0xc89a5a, weight: 0 },
};
export const ITEM_COUNT = 11;   // espalhados pelo mapa (mais 2 pás garantidas)
export const SAP_SLOW = 0.45;    // monstro na seiva anda a essa fração
export const SAP_TIME = 4;
export const SPORE_STUN = 2.2;
export const EGG_REACH = 2.3;       // distância máxima para mirar num ovo
export const TERROR_RADIUS = 15;    // coração acelera quando o monstro está perto
export const ESCAPE_RADIUS = 1.8;
export const HIT_CD = 1.4;           // tempo do monstro se recuperar depois de acertar
export const MISS_CD = 0.5;          // golpe no vazio
export const LUNGE_RANGE = 4.5;      // ataque com formiga até essa distância na frente: o monstro dá um bote até ela
export const LUNGE_SPEED = 17;      // velocidade no começo do bote (vai desacelerando)
export const MON_SPRINT = { mult: 1.3, stamina: 4, regen: 0.4 }; // monstro correndo (Shift)
export const PLAYER_MONSTER_SPEED = 1.1; // monstro jogador anda um pouco mais rápido
export const PING_EVERY = 25;        // a cada tantos segundos o monstro vê onde estão todas as formigas
export const PING_TIME = 3.5;
export const TRACK_RANGE = 28;       // monstro vê pegadas vermelhas das formigas até essa distância
export const TRACK_TIME = 7;         // segundos até a pegada sumir
export const BOT_MONSTER_SPEED = 0.78;  // monstro controlado pelo computador é um pouco mais lento

export const ANT_COUNT = 9;          // formigas por partida
export const ANTS_TO_WIN = 4;        // quantas precisam escapar para as formigas vencerem
export const ANT_NAMES = ['Saúva', 'Tanajura', 'Lava-pés', 'Quenquém', 'Cortadeira', 'Correição', 'Carpinteira', 'Sarassará', 'Doceira', 'Caçadora'];
export const ANT_COLORS = [0xe8b04a, 0x6fc3df, 0xd46a8c, 0x9bd46a, 0xb48cff, 0xff8a3d, 0x4fe0b0, 0xf0e070, 0x9fb4ff, 0xe070d0];

export const MONSTERS = {
  aranha: {
    size: 2,
    name: 'Aranha',
    tagline: 'Arma armadilhas de teia nos túneis.',
    speed: 3.9, eye: 1.05, radius: 0.5, range: 1.9,
    ability: { name: 'Teia', cd: 7, desc: 'Solta uma teia no chão. A formiga que pisar fica presa e é revelada.' },
    ability2: { name: 'Vibração', cd: 24, desc: 'Sente os fios: revela todas as formigas a até 24 m por 4 s.' },
    passive: { name: 'Tecelã', desc: 'Até 6 teias armadas, e a formiga fica presa mais tempo.' },
    color: '#d0392b',
  },
  louva: {
    size: 3,
    name: 'Louva-a-deus',
    tagline: 'Some na escuridão e dá o bote.',
    speed: 3.8, eye: 1.5, radius: 0.45, range: 1.9,
    ability: { name: 'Camuflagem', cd: 11, desc: 'Fica quase invisível e silencioso. O bote saindo da camuflagem alcança mais longe.' },
    ability2: { name: 'Bote', cd: 9, desc: 'Avança rápido uns 5 m; quem estiver na frente no fim leva o golpe.' },
    passive: { name: 'Silencioso', desc: 'As formigas só ouvem o coração quando ele já está bem perto.' },
    color: '#8bc34a',
  },
  sapo: {
    size: 3,
    name: 'Sapo',
    tagline: 'Lento, mas puxa de longe com a língua.',
    speed: 3.6, eye: 1.15, radius: 0.5, range: 2.0,
    ability: { name: 'Língua', cd: 8, desc: 'Lança a língua até 9 m à frente e puxa a formiga atingida.' },
    ability2: { name: 'Coaxar', cd: 18, desc: 'Coaxo que treme o túnel: formigas a até 11 m ficam lentas e reveladas por 3 s.' },
    passive: { name: 'Pele grossa', desc: 'Precisa de 21 mordidas (em vez de 15) para soltar quem carrega.' },
    color: '#e0b030',
  },
  grilo: {
    size: 2,
    name: 'Grilo',
    tagline: 'Rápido e barulhento, pula em cima das presas.',
    speed: 4.1, eye: 0.95, radius: 0.45, range: 1.8,
    ability: { name: 'Salto', cd: 7, desc: 'Um pulo enorme para frente. Cair perto de uma formiga já é um ataque.' },
    ability2: { name: 'Disparada', cd: 20, desc: 'Corre 35% mais rápido por 4 s.' },
    passive: { name: 'Antenas', desc: 'Sente formigas a até 7 m, mesmo atrás das paredes.' },
    color: '#c58b4f',
  },
  lacraia: {
    size: 1,
    name: 'Lacraia',
    tagline: 'Comprida e cheia de patas, atropela tudo pelo túnel.',
    speed: 3.9, eye: 0.85, radius: 0.5, range: 1.9,
    ability: { name: 'Investida', cd: 11, desc: 'Dispara reto por 2 s, rasgando barreiras na hora e acertando quem estiver no caminho.' },
    ability2: { name: 'Veneno', cd: 22, desc: 'Por 10 s, quem ela ferir fica envenenada: revelada e sem poder se curar por 30 s.' },
    passive: { name: 'Muitas patas', desc: 'Quebra portas de folha e gravetos com metade dos golpes.' },
    color: '#d0502a',
  },
  vespa: {
    size: 2,
    name: 'Vespa',
    tagline: 'Voa baixo pelos túneis e ferroa de longe.',
    speed: 4.2, eye: 1.5, radius: 0.45, range: 1.8,
    ability: { name: 'Ferroada', cd: 9, desc: 'Dispara o ferrão até 7 m à frente.' },
    ability2: { name: 'Zumbido', cd: 20, desc: 'Formigas a até 14 m ficam tontas (lentas e com a visão escura) e reveladas por 4 s.' },
    passive: { name: 'Voo', desc: 'Não gruda na seiva e não fica tonta com graveto.' },
    color: '#f0c020',
  },
  escorpiao: {
    size: 1,
    name: 'Escorpião',
    tagline: 'Blindado, com pinças e um ferrão que derruba de uma vez.',
    speed: 3.6, eye: 0.8, radius: 0.55, range: 2.0,
    ability: { name: 'Ferrão', cd: 14, desc: 'Golpe de ferrão de 2,8 m: uma formiga saudável cai na hora.' },
    ability2: { name: 'Couraça', cd: 25, desc: 'Por 7 s não fica tonto e as mordidas não contam.' },
    passive: { name: 'Pinças', desc: 'Mordidas não deixam ele mais lento enquanto carrega.' },
    color: '#b080c0',
  },
};
export const MONSTER_KEYS = Object.keys(MONSTERS);
