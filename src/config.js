// Números do jogo num lugar só, pra facilitar o balanceamento.

export const ANT = {
  hp: 4,                 // v1.10: cai no 4º golpe (pedido do dono; era 2)
  walk: 3.4,
  sprint: 4.75,          // v1.3.0: fuga viável (era 4.6)
  stamina: 6.5,        // segundos de corrida (v1.3.0: era 5)
  staminaRegen: 1.25,  // por segundo
  eye: 0.42,
  radius: 0.28,
  hurtBoost: 1.08,     // velocidade extra logo após levar dano
  hurtBoostTime: 2,
  crawl: 0.7,          // rastejando depois de cair
};

// Enterro e resgate
export const BURY_TIME = 30;      // segundos enterrada até ser eliminada
export const MAX_BURIALS = 3;     // na 3ª vez que é enterrada, a formiga é eliminada na hora
// Carregada se solta SOZINHA se debatendo: qualquer botão, bem rápido. Colega NÃO salva carregada.
export const LIFT_TIME = 3;        // segurar para levantar uma formiga caída
export const DIG_TIME = 3;         // segurar para desenterrar
export const RESCUE_REACH = 1.8;
export const CARRY_SPEED = 0.92;   // monstro carregando anda um pouco mais devagar
export const BURIAL_SPOTS = 18;     // lugares nas paredes onde o monstro pode enterrar (v2.2.1: eram 10)
export const BURY_ANIM = 1.5;      // v2.2.1: segundos do monstro botando a formiga no casulo
export const STRUGGLE_PRESSES = 84;  // toques (qualquer botão) pra carregada se soltar; sapo segura mais
export const STRUGGLE_DECAY = 1.0;   // progresso/s que escorre: tem que apertar rápido de verdade
export const STRUGGLE_BOT_RATE = [3.2, 5.2]; // toques/s simulados da bot carregada (sorteado por formiga)
export const HEAL_TIME = 6;         // colega curando uma formiga ferida
export const SELF_HEAL_TIME = 35;   // se curando sozinha perto de fungos brilhantes
export const SHIELD_TIME = 4;       // escudo pós-resgate: aguenta 1 golpe nesse tempo

// Visão: neblina e luz de cada lado (formiga enxerga 3x, monstro 2x a versão inicial)
export const VIEW = {
  ant: { fog: 0.028, fogColor: 0x070403, ambient: 0.6, lamp: 4.5, lampRange: 26, lampColor: 0xffcf9a },
  monster: { fog: 0.03, fogColor: 0x0a0608, ambient: 0.8, lamp: 5, lampRange: 26, lampColor: 0xb8a8ff },
};

export const EGGS = 7;
export const EGG_TIME = 5.5;        // segundos segurando para coletar um ovo (sozinha; apertar repetido não acelera)
// Fim de jogo
export const EXIT_DIG_TIME = 8;     // segurar E para cavar o tampão de uma saída (sozinha)
export const COLLAPSE_TIME = 75;     // depois da 1ª saída aberta (ou escotilha fechada), tudo desaba
export const LATE_COLLAPSE_AT = 420; // partida longa demais: o formigueiro começa a desabar sozinho
export const LAST_STAND_TIME = 300;
// v1.8 (acordo Claude+Muse): segurar = 1,0×; martelar acelera 0,12× por toque/s,
// contando no máximo 5 toques/s (teto 1,6×). Acima de 12 toques/s é macro: ignora.
export const MASH = { step: 0.12, maxRate: 5, macroRate: 12, grace: 0.35, window: 1 }; // última formiga: 5:00 para sobreviver, senão o monstro perde
export const LATE_COLLAPSE_TIME = 90;
export const HATCH_REACH = 1.1;
// Obstáculos: portas de folha (monstro rasga com golpes espaçados) e gravetos (formiga derruba segurando)
export const LEAF_DOORS = 6;
export const LEAF_HP = 4;           // golpes do monstro (com cooldown) para rasgar uma porta de folha
export const TWIGS = 8;
export const TWIG_HP = 3;           // golpes (com cooldown) para quebrar um graveto derrubado
export const TWIG_STUN = 2.5;       // monstro atingido pelo graveto fica tonto
export const BREAK_CD = 0.4;        // v1.4.0: combo rápido também quebra (era 0.65)       // intervalo mínimo entre golpes quebrando (spam não acelera)
// Esconderijos: montes de folhas secas
export const HIDES = 14;
export const HIDE_REACH = 1.7;
export const SEARCH_MISS_CD = 1.6;  // monstro que vasculha um esconderijo vazio perde esse tempo
// Itens (1 por formiga; F ou botão para usar)
export const ITEMS = {
  mel: { name: 'Gota de melada', desc: 'cura e enche o fôlego', color: 0xffa21a, weight: 3 },
  pedra: { name: 'Pedrinha', desc: 'arremesse: acertando, o monstro fica tonto 3 s; errando, faz barulho longe', color: 0xb0a8a0, weight: 3 },
  seiva: { name: 'Seiva grudenta', desc: 'deixa uma poça que gruda e atrasa o monstro', color: 0xd8e04a, weight: 2 },
  esporo: { name: 'Esporo luminoso', desc: 'clarão: o monstro perto e de frente fica tonto e solta quem carrega', color: 0x7affd8, weight: 2 },
  pa: { name: 'Pá de quitina', desc: 'cava saídas e desenterra 2x mais rápido (só carregar)', color: 0xc89a5a, weight: 0 },
  vagalume: { name: 'Vagalume', desc: 'ilumina ao redor, mas ele te denuncia; usar solta', color: 0xc6ff5e, weight: 0 },
};
export const ITEM_COUNT = 11;   // total no mapa = ITEM_COUNT + 2, com 2 pás e 1 vagalume garantidos (v1.9.8)
export const SAP_SLOW = 0.45;    // monstro na seiva anda a essa fração
export const SAP_TIME = 4;
export const SPORE_STUN = 2.2;
export const EGG_REACH = 2.3;       // distância máxima para mirar num ovo
export const TERROR_RADIUS = 15;    // coração acelera quando o monstro está perto
export const ESCAPE_RADIUS = 1.8;
export const HIT_CD = 0.42;          // v1.4.0: intervalo entre golpes que acertam (era 1.4)
export const MISS_CD = 0.34;         // v1.4.0: golpe no vazio (era 0.9) — combo contínuo ~2,4-2,9 golpes/s
export const ATK_ANIM = 0.28;        // v1.4.0: duração da animação do golpe (era 0.38)
export const ATK_BUFFER = 0.3;       // v1.4.0: apertar durante o golpe enfileira o próximo
export const HIT_SAFE = 0.55;        // v1.4.0: proteção da formiga pós-golpe (era 1) — sem stunlock, mas o 2º golpe vem rápido
export const HIT_KNOCKBACK = 3.4;    // v1.4.0: empurrão do golpe (finalizador 4.4) p/ formiga ter chance de sair do cone
// v1.4.0: monstro longe no escuro some — só os olhos vermelhos (sem x-ray)
export const DARK_START = 9;         // começa a escurecer a partir daqui (m)
export const DARK_FULL = 17;         // daqui em diante: praticamente invisível
export const DARK_ALPHA = 0.03;      // opacidade residual do corpo longe
// v1.4.0: formiga caída se levanta nos cogumelos/fungos segurando a interação
export const FUNGUS_REVIVE_TIME = 7; // segundos canalizando caída no cogumelo
export const FUNGUS_REACH = 2.4;     // alcance p/ usar o cogumelo
export const FUNGUS_COOLDOWN = 40;   // depois de levantar alguém, aquele tufo descansa (não consome p/ sempre)
// v1.5.0: atacar é sempre corpo a corpo imediato (sem antecipação parada).
// A investida é ação separada: pulo instantâneo na direção da mira, recarga 8 s.
export const LUNGE_CD = 8;           // recarga da investida
export const LUNGE_SPEED = 12.5;     // velocidade horizontal do pulo
export const LUNGE_TIME = 0.38;      // duração do voo (~4,75 m)
export const LUNGE_LIFT = 0.85;      // altura do arco do pulo
export const LUNGE_RECOVER = 0.3;    // freio curto ao pousar/bater (já pode combar)
export const MON_SPRINT = { mult: 1.22, stamina: 2.5, regen: 0.4 } // v1.3.0: era 1.3/4; // monstro correndo (Shift)
// v1.10: cada monstro corre diferente (MONSTERS[x].run sobrescreve MON_SPRINT)
export const monRun = (def) => ({ ...MON_SPRINT, ...(def && def.run) });
export const PLAYER_MONSTER_SPEED = 1;   // sem bônus escondido para o monstro jogador
export const TRACK_RANGE = 10;     // v1.3.0: era 12       // monstro vê pegadas das formigas até essa distância
export const TRACK_TIME = 2.6;     // v1.3.0: era 3.5 — quebrar a vista apaga o rastro antes         // segundos até a pegada sumir
export const BOT_MONSTER_SPEED = 1.0;   // v1.3.0: compensou a velocidade base menor (era 0.95)

export const ANT_COUNT = 5;          // formigas por partida
export const ANT_NAMES = ['Saúva', 'Tanajura', 'Lava-pés', 'Quenquém', 'Cortadeira', 'Correição', 'Carpinteira', 'Sarassará', 'Doceira', 'Caçadora'];
export const ANT_COLORS = [0xe8b04a, 0x6fc3df, 0xd46a8c, 0x9bd46a, 0xb48cff, 0xff8a3d, 0x4fe0b0, 0xf0e070, 0x9fb4ff, 0xe070d0];

export const MONSTERS = {
  aranha: {
    size: 2,
    name: 'Aranha',
    tagline: 'Arma armadilhas de teia nos túneis.',
    speed: 3.4, eye: 1.05, radius: 0.5, range: 1.9, hits: 3, atkCd: 0.65, // golpes p/ derrubar + ritmo (pedido do Mateus)
    run: { mult: 1.22, stamina: 2.5, regen: 0.4 }, trait: 'equilibrada', // v1.10 vantagem/desvantagem de movimento
    ability: { name: 'Armadilha', cd: 9, desc: 'Arma fios no túnel: quem encostar fica pendurada de cabeça pra baixo e marcada 12 s.' },
    ability2: { name: 'Vibração', cd: 36, desc: 'Sente os fios do formigueiro TODO: revela todas por 3 s.' },
    passive: { name: 'Tecelã', desc: 'Caminhando, solta uma teia no chão a cada 8 s.' },
    color: '#d0392b',
  },
  louva: {
    size: 3,
    name: 'Louva-a-deus',
    tagline: 'Some na escuridão e pula em cima da presa.',
    speed: 3.35, eye: 1.5, radius: 0.45, range: 1.9, hits: 6, atkCd: 0.4, // golpes p/ derrubar + ritmo (pedido do Mateus)
    run: { mult: 1.34, stamina: 2.0, regen: 0.45 }, trait: 'lento · bote curto e explosivo', // v1.10 vantagem/desvantagem de movimento
    ability: { name: 'Camuflagem', cd: 14, desc: 'Some. O golpe saindo da camuflagem DERRUBA direto.' },
    ability2: { name: 'Emboscada', cd: 24, desc: 'Some na hora e a investida (pulo) fica pronta de novo imediatamente.' },
    passive: { name: 'Silencioso', desc: 'As formigas só ouvem o coração quando ele já está bem perto.' },
    color: '#8bc34a',
  },
  sapo: {
    size: 3,
    name: 'Sapo',
    tagline: 'Lento, mas puxa de longe com a língua.',
    speed: 3.3, eye: 1.15, radius: 0.5, range: 2.0, hits: 2, atkCd: 0.9, // golpes p/ derrubar + ritmo (pedido do Mateus)
    run: { mult: 1.25, stamina: 2.5, regen: 0.5 }, trait: 'lento · aguenta correr muito', // v1.10 vantagem/desvantagem de movimento
    ability: { name: 'Língua', cd: 16, desc: 'Língua de 13 m: puxa até a boca JÁ AGARRANDO.' },
    ability2: { name: 'Coaxar', cd: 26, desc: 'Coaxo que treme o túnel: formigas a até 8 m ficam lentas e reveladas por 2 s.' },
    passive: { name: 'Pele grossa', desc: 'Quem ele carrega precisa se debater bem mais (36 toques) pra se soltar.' },
    color: '#e0b030',
  },
  grilo: {
    size: 2,
    name: 'Grilo',
    tagline: 'Rápido e barulhento, pula em cima das presas.',
    speed: 3.4, eye: 0.95, radius: 0.45, range: 1.8, hits: 5, atkCd: 0.45, // golpes p/ derrubar + ritmo (pedido do Mateus)
    run: { mult: 1.15, stamina: 2.4, regen: 0.4 }, trait: 'rápido · fôlego curto', // v1.10 vantagem/desvantagem de movimento
    ability: { name: 'Salto', cd: 7, desc: 'Pulo enorme: o pouso é uma onda que empurra e atordoa em área.' },
    ability2: { name: 'Disparada', cd: 26, desc: 'Corre 35% mais rápido por 4 s.' },
    passive: { name: 'Antenas', desc: 'Sente formigas a até 4,5 m, mesmo atrás das paredes.' },
    color: '#c58b4f',
  },
  lacraia: {
    size: 1,
    name: 'Lacraia',
    tagline: 'Comprida e cheia de patas, atropela tudo pelo túnel.',
    speed: 3.35, eye: 0.85, radius: 0.5, range: 1.9, hits: 3, atkCd: 0.6, // golpes p/ derrubar + ritmo (pedido do Mateus)
    run: { mult: 1.28, stamina: 2.5, regen: 0.6 }, trait: 'maratonista · corre muito tempo', // v1.10 vantagem/desvantagem de movimento
    ability: { name: 'Buraco', cd: 14, desc: 'Some no buraco, só as antenas pra fora. Quem passar colada, ela puxa.' },
    ability2: { name: 'Veneno', cd: 30, desc: 'Por 8 s, quem ela ferir fica envenenada: revelada SEM PARAR e sem cura por 20 s.' },
    passive: { name: 'Muitas patas', desc: 'Quebra portas de folha e gravetos com metade dos golpes.' },
    color: '#d0502a',
  },
  vespa: {
    size: 2,
    name: 'Vespa',
    tagline: 'Voa baixo pelos túneis e ferroa de longe.',
    speed: 3.4, eye: 1.5, radius: 0.45, range: 1.8, hits: 5, atkCd: 0.45, // golpes p/ derrubar + ritmo (pedido do Mateus)
    run: { mult: 1.1, stamina: 2.0, regen: 0.35 }, trait: 'o mais rápido · quase sem fôlego', // v1.10 vantagem/desvantagem de movimento
    ability: { name: 'Ferroada', cd: 9, desc: 'Dispara o ferrão até 7 m à frente.' },
    ability2: { name: 'Zumbido', cd: 30, desc: 'Zumbido que INVERTE os controles de quem estiver a até 10 m por 6 s.' },
    passive: { name: 'Voo', desc: 'Não gruda na seiva e não fica tonta com graveto.' },
    color: '#f0c020',
  },
  escorpiao: {
    size: 1,
    name: 'Escorpião',
    tagline: 'Blindado, com pinças e um ferrão que derruba de uma vez.',
    speed: 2.72, eye: 0.8, radius: 0.55, range: 2.0, hits: 1, atkCd: 1.4, // v2.1.1: 20% abaixo da formiga andando (3,4), mantém hit-kill; // golpes p/ derrubar + ritmo (pedido do Mateus)
    run: { mult: 1.22, stamina: 2.5, regen: 0.4 }, trait: 'o mais lento · couraçado', // v1.10 vantagem/desvantagem de movimento
    ability: { name: 'Ferrão', cd: 12, desc: 'A cauda vem por cima e crava na frente: derruba todas na área, fura o escudo.' },
    ability2: { name: 'Couraça', cd: 30, desc: 'Por 7 s não fica tonto e o debate da presa não avança.' },
    passive: { name: 'Pinças', desc: 'O debate da presa não deixa ele mais lento enquanto carrega.' },
    color: '#b080c0',
  },
  leao: {
    size: 2,
    name: 'Formiga-leão',
    tagline: 'Cava funis de areia e espera no fundo.',
    speed: 3.3, eye: 0.75, radius: 0.5, range: 1.9, hits: 2, atkCd: 0.85, // golpes p/ derrubar + ritmo (pedido do Mateus)
    run: { mult: 1.15, stamina: 2.5, regen: 0.4 }, trait: 'lento na caça · vive de armadilha', // v1.10 vantagem/desvantagem de movimento
    ability: { name: 'Funil', cd: 8, desc: 'Funil que SUGA quem passa perto. Caiu, só sai martelando.' },
    ability2: { name: 'Areia', cd: 24, desc: 'Joga um leque de areia até 7 m à frente: quem leva fica tonta, lenta e revelada.' },
    passive: { name: 'Fundo do funil', desc: 'Sente quem está presa num funil, de qualquer distância. Até 4 funis.' },
    color: '#c89850',
  },
};
export const MONSTER_KEYS = Object.keys(MONSTERS);
