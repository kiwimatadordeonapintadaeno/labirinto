# Formigueiro

**Jogar agora:** https://kiwimatadordeonapintadaeno.github.io/labirinto/

Terror assimétrico em primeira pessoa dentro de um formigueiro. **5 formigas** tentam salvar **7 ovos** para a rainha e fugir para a superfície; **1 monstro** (aranha, louva-a-deus, sapo, grilo, lacraia, vespa ou escorpião) caça todas elas, derruba, carrega e **enterra na parede**. As formigas vencem se a **maioria (3 de 5) escapar**; o monstro vence capturando todas. **Última formiga:** se sobra só uma viva e as outras foram eliminadas, a partida não acaba — aparece um timer de **5:00** no alto da tela; se o monstro não pegar ela até zerar (ou ela fugir pela escotilha), o monstro perde. (Regra pedida pelo dono do jogo — não remover; teste em `tests/laststand.mjs`.)

Roda no navegador, no PC ou no celular, sem instalar nada. Hoje as partidas são **contra bots** — o online com amigos ainda não está disponível (ver “Multiplayer online” abaixo). Feito com [three.js](https://threejs.org/) carregado de CDN.

O formigueiro tem **3 andares** ligados por rampas, túneis com laços de perseguição e câmaras marcantes: Câmara da Rainha, jardim de fungos, poça d'água, raízes, berçário, depósito de folhas e carcaça de besouro. Cada mapa tem **5 regiões (biomas)** com cor, decoração, partículas e névoa próprias — Terra Viva, Jardim de Musgo, Gruta Mística, Formigueiro Florido e Cavernas de Âmbar — que aparecem coloridas no minimapa, além de câmaras **escuras** (a formiga só vê de perto) e **claras**. A partida abre com uma animação curta (o monstro quebra o teto e invade; qualquer tecla pula) e o monstro já sai caçando. O mapa muda a cada partida (seed reproduzível com `?seed=123` ou `?seed=palavra` na URL; a seed aparece na pausa e no fim).

## Como jogar

**Regra de ouro: segurar funciona, martelar acelera.** Coletar, levantar, curar, desenterrar e cavar andam segurando o botão (E no PC, botão de ação no celular) — e **martelando** o botão vão até **1,6× mais rápido** (cada toque/s soma 0,12×, contando no máximo 5 toques/s; acima de 12/s é tratado como macro e não acelera). Morder o monstro tem recarga própria e não acelera. (Decisão do dono, v1.8.)

**Design:** terror na exploração, frenético no confronto.

**Formigas**
- Mire num ovo e **segure** para coletar (5,5 s sozinha). O ovo é pesado: você anda mais devagar até entregá-lo à **rainha**. Se cair, o ovo fica no chão.
- Com os **7 ovos** entregues, as saídas liberam: **segure** para cavar o tampão (8 s). Quando a primeira abre, há aviso e depois o formigueiro desaba em **75 s** — maioria escapada vence, ninguém precisa esperar a última.
- A **escotilha** abre para a última formiga; o monstro pode fechá-la, mas ela **reabre sozinha em 20 s**.
- Um golpe fere; o segundo **agarra direto** (v1.6.0): nada de cair e esperar — a câmera vira para a cara do monstro num **jumpscare de ~1,5 s com o som de captura** e ele já sai te levando para enterrar. Só cai no chão quem é derrubada enquanto ele já carrega outra; caída, você rasteja: uma colega **segura** perto de você para levantar (3 s) **ou** você segue a **trilha de migalhas de cogumelo** no chão (poucas no começo, cada vez mais juntas perto do tufo, pelo caminho transitável) e **segura nos cogumelos por 7 s para levantar sozinha** — ferida, fôlego cheio e escudo pós-resgate, fazendo barulho que revela de perto; o tufo usado descansa 40 s. Ferida, colega cura segurando (6 s); sozinha, fungos brilhantes curam em 35 s fazendo barulho. **Se todas as formigas restantes caírem ao mesmo tempo, a partida encerra na hora** (ninguém de pé para resgatar).
- Carregada pelo monstro, **colega não te salva**: aperte **todos os botões bem rápido** pra se debater (28 toques, 36 contra o sapo) e se soltar de pé, só ferida. Enterrada, as outras têm **30 s** para desenterrar segurando; na 3ª vez, eliminação imediata. Quem é desenterrada ganha escudo curto (4 s).
- **Deslizar** (C/Espaço correndo, ou botão) sai da linha do golpe — sem invulnerabilidade mágica: posicionamento importa. Correr faz barulho e revela você de perto.
- **Loops de fuga (v1.8.0):** cada bioma tem 2 pilares de terra/raiz em área alargada para **contornar o monstro** — o anel é largo para a formiga e apertado para o monstro grande, então jogando bem ela ganha ~1 s por volta (vespa/grilo quebram o loop na velocidade; sapo/escorpião sofrem). Em cada loop há um **torrão no teto** marcado com rachadura: interaja perto e ele cai em 0,4 s — monstro embaixo fica **atordoado 2 s** e solta quem carrega; volta em 90 s, e o monstro pode **quebrar o torrão de propósito com 2 golpes**. Em passagens estreitas dá para **tapar o túnel com parede de terra** (1,5 s cavando, máx. 1 ativa por formiga, desmorona sozinha em 60 s): formiga passa, monstro quebra com **3 golpes** vendo a parede tremer/rachar. Bots dos dois lados usam tudo isso.
- Portas de folha bloqueiam o monstro; gravetos derrubados (segure) tapam o túnel e atordoam. Quebrar **solta pedacinhos** (fragmentos de folha/lascas) a cada golpe: a folha **treme e desgasta** — arranhões, depois buracos e bordas rasgadas — até rasgar de vez; o galho racha e escurece. Nada de folha esticando. montes de folhas escondem; frestas (triângulos violeta) só formiga atravessa — são **frequentes, ligam túneis vizinhos e sempre têm saída** do outro lado: são a rota de fuga. Tocas (anéis âmbar) cabem monstros pequenos. No escuro, o **corpo do monstro some à distância** (começa a escurecer a ~9 m, praticamente invisível a ~17 m): restam só os **dois olhos vermelhos** se aproximando, sem atravessar parede. De perto o corpo aparece inteiro.
- Itens (F ou botão): melada (cura/fôlego), pedrinha (barulho longe), seiva (atrasa o monstro), esporo (clarão atordoante), pá de quitina (cava/desenterra 2×) e **vagalume** (um por partida: ilumina ~6 m ao redor de quem carrega, mas o monstro percebe a portadora a até 14 m sem linha de vista; usar solta no chão, sem consumir — v1.9.8).
- Um **loop sonoro de proximidade** toca a partida inteira e sobe de volume conforme o monstro chega perto (inaudível a ~26 m, opressivo a ~4 m, abafado com terra no meio; para o jogador monstro é só presença baixa constante). Informação é escassa de propósito: coração + indicador direcional, marcadores só de quem precisa de resgate (perto/longe, sem metros), minimapa grosseiro. Ouça passos, respiração e arranhões — legendas opcionais ajudam. Passo do monstro andando devagar só se ouve de perto (<9 m, baixo, sem legenda); correndo, em investida ou carregando, ouve-se longe (<22 m). E se ele ficar te **observando** de longe em silêncio por mais de 1 s, aparece uma frase curta: *"O predador está te observando…"* — sem direção nem distância, no máximo uma vez por episódio (v1.8.3, `src/tension.js`).

**Monstro**
- Ataque com clique/botão em **combo contínuo e rápido**: aperte sem parar ou **segure** — golpes a cada **0,42 s** (acerto) / **0,34 s** (erro), animação de 0,28 s, com **buffer de input** (apertar durante o golpe enfileira o próximo), avanço do corpo a cada golpe e atacar andando/correndo (leve freio de 18% durante a animação). Ciclo esquerda → direita → finalizador com os dois lados, amplitude exagerada por monstro: presas da aranha, foices cruzando do louva-a-deus, mergulho do sapo, patas do grilo, varredura da lacraia (corpo segmentado que segue a cabeça), dive da vespa, pinças varrendo + ferrão no finalizador do escorpião. Dano continua 1 por golpe (2 derrubam); a formiga tem 0,55 s de proteção pós-golpe e é **empurrada para fora do cone** — sem stunlock, mas ficar na frente é morte rápida. Atacar é **sempre corpo a corpo e imediato** — formiga meio longe não arma antecipação nenhuma. Para fechar distância, a **investida** (botão INVESTIDA no celular, **Espaço/C** no PC): a cada **8 s** o monstro **pula na hora** na direção da mira (~4,75 m em 0,38 s, arco de 0,85 m), sem parar esperando; a trajetória é reta (ajuda de mira inicial de no máximo ~15° num cone estreito — deslizar/mudar de direção desvia), acerta no máximo 1 golpe normal ao passar/pousar, bate na parede/fresta e para, e pousa com freio curto de 0,3 s já podendo combar. O botão/HUD mostram a contagem da recarga.
- Você **não** vê formigas nem ovos através das paredes e não há revelação global: caça por visão, som, pegadas recentes (10 m, somem em 2,6 s — quebrar a linha de vista apaga seu rastro) e habilidades de revelação curtas — e a formiga revelada é avisada.
- Habilidade **Q** ou clique direito; segunda habilidade **R**; passiva sempre ativa. Shift corre (gasta fôlego).
- O golpe que derrubaria **agarra direto**; leve até uma parede marcada e **E** para enterrar (caída no chão, só quando você já carrega outra: **E** para pegar). Mordidas te deixam lento; atacar carregando larga a presa.
- Sem fúria nem bônus escondidos: jogador e bot seguem as mesmas regras (o bot é limitado por reação e percepção).

| Monstro | Habilidade (Q) | Habilidade 2 (R) | Passiva |
|---|---|---|---|
| Aranha | **Teia**: prende e revela breve | **Vibração**: revela até 14 m por 2 s | **Tecelã**: até 6 teias |
| Louva-a-deus | **Camuflagem**: quase invisível | **Emboscada**: some e a investida recarrega na hora | **Silencioso**: coração só de perto |
| Sapo | **Língua**: puxa até 9 m | **Coaxar**: lento+revelado até 8 m | **Pele grossa**: presa precisa de 36 toques pra se soltar |
| Grilo | **Salto**: pulo que ataca | **Disparada**: +35% por 4 s | **Antenas**: sente até 4,5 m |
| Lacraia | **Atropelo**: reto, rasga barreiras | **Veneno**: revela de vez em quando | **Muitas patas**: quebra com metade |
| Vespa | **Ferroada**: ferrão até 7 m | **Zumbido**: tonto+revelado até 10 m | **Voo**: imune a seiva/graveto |
| Escorpião | **Ferrão**: derruba de uma vez | **Couraça**: 7 s sem atordoar | **Pinças**: debate não atrasa |

**Eventos** (primeiro ~70 s, depois a cada 60–90 s) criam decisão, não prêmio grátis: ovo dourado pesado e barulhento que precisa entregar, geleia real, água subindo, desabamento de túnel avisado 5 s antes e quebrável, frenesi curto.

**Bots** têm percepção e memória limitadas, reação humana, personalidades e teto de quantos fazem objetivo ao mesmo tempo — eles não completam a partida sozinhos com você parado.

## Controles e configurações

- **PC:** WASD mover, mouse olhar, Shift correr, **segure ou martele E** interagir/coletar, **G ping de antena**, clique atacar, Q/R habilidades, F item, C ou Espaço deslizar, M mapa, Esc pausa, P pular tutorial.
- **Celular:** joystick de um lado (empurrar até o fim corre — por isso não há botão Correr nesse modo), olhar do outro. Botões são **ícones grandes com nome pequeno** em **slots fixos**: atacar/deslizar sempre no canto inferior direito; habilidades, ação contextual e item têm lugar próprio e nunca mudam os outros de lugar. Layout canhoto disponível. Marcadores e minimapa mostram **↑ em cima / ↓ embaixo** quando o alvo está em outro andar.
- **Configurações** (menu e pausa, salvas no navegador): sensibilidade mouse/toque, inverter Y, FOV, volumes geral/música/efeitos + mudo, qualidade (baixa/média/alta/**retrô PS1**; em celular/tablet sem escolha salva começa em **baixa**, com resolução dinâmica que baixa sozinha se o FPS cair e só as luzes do mapa mais próximas acesas), reduzir efeitos (só corta flash/tremida; as animações da interface continuam), modo daltônico, legendas de som, tamanho/opacidade dos botões, canhoto, correr empurrando o joystick. "Reduzir efeitos" só liga se o jogador marcar (não segue mais o `prefers-reduced-motion` do sistema, que desligava toda a interface).
- **Tutorial** de formiga e de monstro no menu: curto, pulável, ensina ovo, fuga/heartbeat, resgate, derrubar/carregar/enterrar/defender resgate.

## Rodar localmente e testes

Módulos ES precisam de servidor (abrir o `index.html` direto não funciona):

```
python -m http.server 8000
```

e abra `http://localhost:8000`. O link do topo é o GitHub Pages (branch `main`).

Testes sem navegador (balanceamento, settings, RNG, geração/conectividade de mapa em 3 seeds):

```
node --loader ./tests/loader.mjs tests/smoke.mjs
node --loader ./tests/loader.mjs tests/sim.mjs   # simulação headless: bots não vencem sozinhos
node --loader ./tests/loader.mjs tests/v140.mjs  # combo rápido, escuridão, todas caídas, cogumelos+migalhas
node --loader ./tests/loader.mjs tests/v150.mjs  # ataque corpo a corpo, investida-pulo, folha desgastando
node --loader ./tests/loader.mjs tests/v160.mjs  # captura direta + jumpscare, loop de proximidade, áudios embutidos
node --loader ./tests/loader.mjs tests/v161.mjs  # regressão: bot monstro sem vai-e-vem na frente da formiga
node --loader ./tests/loader.mjs tests/v162.mjs  # regressão: carregando, vai enterrar sem vai-e-vem
node --loader ./tests/loader.mjs tests/v170.mjs  # rosto do monstro carregando, verticais, sem beco
node --loader ./tests/loader.mjs tests/laststand.mjs  # timer de 5:00 da última formiga (não remover)
node --loader ./tests/loader.mjs tests/v180.mjs  # martelar: 1,0× segurando, teto 1,6×, macro não acelera
node --loader ./tests/loader.mjs tests/v180_loops.mjs  # loops de fuga, torrão no teto, parede de terra, bots usando
node --loader ./tests/loader.mjs tests/fungus_blink.mjs  # fungos piscando: um trecho por vez, nunca onde alguém se cura
node --loader ./tests/loader.mjs tests/v198_firefly.mjs  # vagalume: um por partida, luz orçada, usar solta, bots
```

**v1.9.8** traz o **vagalume** (issue #9): um por partida, com luz de verdade (~6 m) que segue quem carrega — inclusive no casulo — e fica onde foi solto (usar solta, sem consumir). O preço é ser denunciada: o bot monstro percebe a portadora a até 14 m, sem linha de vista, e as bots formiga não coletam (é escolha do jogador). A luz nasce visível com a partida e entra no orçamento fixo de PointLights (+1 no alvo), então nenhuma luz nasce ou morre no meio do jogo — nada de recompilação de shader travando o celular fraco.

**v1.8 (Pacote 1, Claude + Muse)** — martelar acelera até 1,6×; as bots falam (balão em cima da cabeça quando estão à vista, linha de rádio quando longe; frequência pela personalidade: medrosa grita mais, corajosa anuncia resgate); **ping de antena** (G no PC, botão AVISAR no celular) decide pelo contexto: monstro à vista → "monstro aqui!", mirando ovo perto → "vou pegar esse ovo!" (as bots evitam esse ovo), ovo longe → "ovo aqui!", carregada → "socorro!"; uma bot responde. Monstro atordoado (graveto, esporo e o torrão que vem do Muse) mostra "ATORDOADO!" com estrelas, barra de tempo, baque e tremida — tudo pela função única `stunMonster()`.

**v1.6.1** corrige o vai-e-vem do bot monstro (visto no sapo e no escorpião): ele adquiria a presa a 9 m mas a perdia se a rota de desvio passasse disso (histerese agora até 14 m com linha de vista), a memória de caça expirava no meio do caminho, de perto ele podia ficar parado de lado sem atacar (agora vai direto, encara e bate) e o pathfinding podia falhar por escolher um nó isolado atrás de parede fina (agora escolhe nós na mesma componente). Formiga inalcançável (fresta/andar): ele espera encarando no ponto mais perto, sem oscilar.

**v1.6.2** corrige o vai-e-vem carregando uma formiga: o ponto de enterro era o mais perto em linha reta e reavaliado a cada tick — muitas vezes em outro andar/atrás de parede, com rota real de dezenas de metros; ao andar, outro ponto virava o "mais perto" e ele invertia a rota sem nunca enterrar. Agora escolhe o ponto pela rota real mais curta e se compromete até enterrar (só troca se ocupar, falhar ou estourar o prazo), ignora perseguir outra formiga enquanto carrega, e, se travar numa esquina, ele sai até o nó alcançável e segue nó a nó sem cortar diagonal onde o corpo grande não passa.

**v1.8.0** é a metade do Muse no Pacote 1 (acordo Muse+Claude mediado pelo dono: **terror na exploração, frenético no confronto**; clicar sem parar com teto é a metade do Claude, junto com balões dos bots, pings de antena e feedback do torrão). Entram **loops de fuga** (2 por bioma, pilar contornável), **torrão no teto** (cai em 0,4 s, atordoa 2 s, volta em 90 s, monstro quebra com 2 golpes) e **parede de terra** (1,5 s, 3 golpes, 1 por formiga, vida de 60 s), com bots usando os três e a regra "sem beco" intacta. **Interface para o Claude plugar feedback:** `game.onV180 = (ev) => {}` recebe `{type, t, x, y, z, by?, monster?}` com type em `clodDrop|clodStun|clodMiss|clodBreak|wallBuild|wallBreak|wallExpire` (histórico em `game.v180Events`); estado em `game.clods[]` (`readyAt/fallAt/hp/prog/group/lump`) e `game.wallSpots[]`/`blockers` kind `dirtwall`; prompts novos em `helpTarget`: kind `clod` (anel = `target.prog`) e `wallbuild` (anel = `target.buildProg`); constantes em `V180` exportado de `src/game.js`.

**v1.7.0** atende três pedidos do playtest. (1) Sendo carregada, a câmera da formiga fica nas garras olhando o **rosto do monstro** (offset por espécie a partir da cabeça/olhos do modelo, sem atravessar a cabeça); o jumpscare avança até essa pose sem corte, o rosto continua enquadrado no transporte com balanço (reduzir efeitos corta), dá para olhar ao redor com limites (±37°/±26°) e ao soltar/enterrar a câmera volta sem pop. (2) **Muito mais caminhos entre andares**: alvo de 5 rampas normais + 4 verticais só-de-formiga por par de andares, espalhadas (antes era ~1 rampa por par; nas 8 seeds medidas: 1–4 rampas + 2–4 verticais por par, 4–8 conexões no total, e a distância média até uma troca de andar caiu de ~22–31 m para ~7,5–14,9 m). Boca de rampa tem chevrons claros no chão; vertical só-de-formiga tem arco violeta alto, como as frestas, e aparece violeta nos dois andares do minimapa (rampa aparece clara nos dois). (3) **Sem espaços sem saída**: toda área (câmara, entroncamento, sacada, spawn, salão/rainha, saídas, escotilha) tem pelo menos 2 ligações físicas e os bolsões de geometria são ligados de volta ou selados — a única exceção é a **câmara de ovo** (2 por andar, área aberta onde os ovos nascem preferencialmente), que pode ser beco; a chaminé de saída é destino (superfície). Vale para formiga e monstro grande; fresta/vertical só-de-formiga continua ligando dois lugares (para o monstro ela simplesmente não é caminho).

## Estrutura

| Arquivo | O quê |
|---|---|
| `src/config.js` | Números de balanceamento (5×1, 7 ovos, tempos, monstros) |
| `src/game.js` | Regras da partida em passo fixo 1/60 com RNG semeado; render separado |
| `src/map.js` | Geração determinística por seed: 3 andares, laços, câmaras, colisão, A* |
| `src/ai.js` | Bots com percepção/memória limitadas e teto de objetivo |
| `src/models.js` | Formiga e monstros (silhueta, sombra de contato, pose de ataque) |
| `src/look.js`, `src/styles.js`, `src/post.js`, `src/themes.js` | Visual de terror limpo por padrão; retrô só na qualidade `retro` |
| `src/settings.js` | Configurações persistentes (`settings`, `loadSettings`, `saveSettings`, `onSettings`) |
| `src/controls.js`, `src/audio.js`, `src/audio-assets.js`, `src/tutorial.js`, `src/minimap.js`, `src/juice.js` | Controles, áudio diegético com legendas (+ sons do Mateus em MP3/base64: captura e loop de proximidade), tutorial, minimapa grosseiro, feedback discreto |
| `src/main.js`, `index.html` | Menu, HUD mínimo, configurações, tela de carregamento/erro |
| `tests/` | Smoke tests em Node com stub do three.js |

## Multiplayer online (ainda não disponível)

Hoje **não há online**: o GitHub Pages só serve arquivos estáticos, e partida em tempo real precisa de um servidor hospedado à parte. O jogo foi preparado para isso — simulação em passo fixo com RNG semeado, inputs como intenção (`mx, mz, dyaw, dpitch, sprint, interact, attack, ability...`), bots substituíveis por controladores de rede — mas falta construir e hospedar:

1. **Servidor autoritativo** (ex.: Node + WebSocket): recebe só intenções, valida alcance/visão/cooldown, roda a simulação e transmite estado com sequência/timestamp.
2. **Salas** com código/link, lobby, sorteio do monstro, reconexão, anti-AFK.
3. **Cliente de rede**: interpolação, predição local e reconciliação para a investida não parecer injusta com latência.
4. **Hospedagem** do servidor (não é o Pages) e testes com latência real entre amigos.

Até lá, qualquer “online” seria fingimento: o menu diz claramente que as partidas são contra bots.
