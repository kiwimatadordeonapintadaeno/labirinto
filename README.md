# Formigueiro

**Jogar agora:** https://kiwimatadordeonapintadaeno.github.io/labirinto/

Caçada assimétrica e frenética em primeira pessoa dentro de um formigueiro. Nove formigas tentam salvar 7 ovos e fugir para a superfície; um monstro, sorteado entre os jogadores, caça todas elas.

O formigueiro tem **3 andares** ligados por rampas e túneis que se dividem, com câmaras marcantes: a Câmara da Rainha (salão de dois andares com sacadas), o jardim de fungos que brilham, a poça d'água, o emaranhado de raízes, o berçário, o depósito de folhas e a carcaça de besouro. Ao entrar em cada uma o nome aparece na tela. O mapa muda a cada partida.

Roda no navegador, no PC ou no celular, sem instalar nada. No menu, escolha **Jogar como formiga** (o monstro é sorteado), **Jogar como monstro** (você escolhe qual) ou **Sortear tudo** (formiga ou monstro, 1 chance em 5). Feito com [three.js](https://threejs.org/) carregado de CDN.

## Como jogar

**Formigas**
- Mire num ovo: ele ganha contorno amarelo. **Aperte E sem parar** (ou toque **Coletar** várias vezes no celular) até encher o anel. Segurar também funciona, mas é bem mais lento. Vale também para levantar, curar, desenterrar e cavar a saída.
- O ovo é **pesado**: você anda mais devagar até levá-lo à **Câmara da Rainha** (um marcador mostra o caminho). Se cair no meio do caminho, o ovo fica no chão para alguém pegar.
- Correndo, aperte **C** (ou **Deslizar** no celular) para **deslizar**: um arranque rápido que **desvia do golpe** do monstro.
- Com os 7 ovos na rainha, dá para **cavar uma das 2 saídas** do andar de cima (segure E embaixo do tampão, 12 s; mais formigas cavam mais rápido). Quando a primeira abre, o formigueiro começa a **desabar**: 90 s para fugir, e quem ficar lá dentro é eliminada.
- A **escotilha** abre para a última formiga que sobrar: é só pular nela. O monstro pode fechá-la (aí as saídas ficam liberadas e o desabamento começa).
- Se a partida passar de 10 minutos, o formigueiro cede sozinho: começa o desabamento e a escotilha abre para todas.
- Um golpe te deixa **ferida**; o segundo te **derruba**. Depois de cada golpe você ganha um pique de velocidade e alguns segundos de proteção.
- Ferida, uma colega te **cura** (segure E perto dela, 8 s). Sozinha, dá para se curar devagar perto dos **fungos brilhantes** (25 s).
- Caída, você rasteja. Uma colega pode te **levantar** (segure E perto de você).
- O monstro te **carrega** até uma **parede marcada** e te **enterra** nela. Sozinha você **não consegue se soltar**: só uma colega pode te salvar.
- As colegas podem **morder o monstro** enquanto ele carrega alguém (aperte E várias vezes / botão **Morder**). Com **15 mordidas** ele solta a formiga. Só dá para morder nessa hora. **Combo:** duas formigas mordendo juntas (menos de 1 s entre as mordidas) contam mordida dupla.
- Enterrada, as outras têm **30 segundos para te desenterrar** (segure E no monte de terra na parede). Se ninguém vier, você é eliminada. Na 3ª vez que for enterrada, é eliminada na hora.
- Quem é desenterrada ganha um **escudo de 15 s**: aguenta um golpe sem se ferir.
- Andando contra um degrau ou abertura de até uns 2 m de altura, você **escala** (o monstro também).
- Correr gasta vigor e **faz o monstro te sentir** através das paredes.
- **Portas de folha** bloqueiam só o monstro (ele precisa clicar várias vezes para rasgar). **Gravetos** ficam encostados na parede: aperte E para derrubar. Se cair no monstro, ele fica tonto e solta quem estiver carregando; derrubado, o graveto tapa o túnel até o monstro quebrar.
- **Montes de folhas secas** são esconderijos: E para entrar e sair. O monstro não te vê lá dentro, mas pode vasculhar o monte.
- **Itens** (1 por vez, **F** ou botão para usar): Gota de melada (cura e enche o fôlego), Pedrinha (barulho longe para enganar o monstro), Seiva grudenta (poça que atrasa o monstro), Esporo luminoso (clarão que deixa o monstro tonto e faz soltar quem carrega) e Pá de quitina (cava e desenterra 2x mais rápido).
- **Trilhas roxas de feromônio** marcam as **frestas**: só formiga cabe ali. **Trilhas cor de âmbar** marcam as **tocas**: formiga e monstro pequeno (lacraia e escorpião) passam.
- Quando uma colega cai, é pega ou enterrada, aparece um aviso com **seta e distância** e ela pisca no minimapa. Levar um golpe mostra uma **seta vermelha** de onde ele veio.
- Com o monstro chegando, a tela fica **vermelha e pulsa** no ritmo do coração, a luz dos fungos e a lanterna **falham** (às vezes a lanterna apaga) e dá para ouvir ele **respirando** e **arranhando a terra** do outro lado da parede, do lado certo.

**Monstro**
- Ataque com clique / botão **Atacar**. Se tiver uma formiga até uns 4,5 m na sua frente, o monstro dá um **bote** sozinho até ela. Errar custa só meio segundo.
- **Shift** (ou botão Correr) para correr: gasta fôlego, não dá carregando ninguém.
- Você nasce perto das formigas, e **a cada 25 s sente onde todas estão** (aparecem em vermelho através das paredes por 3,5 s; quem está escondida no monte de folhas não aparece).
- Você vê **todos os ovos através das paredes** e as **pegadas vermelhas** das formigas (até 28 m, somem em 7 s).
- Habilidade com **Q** ou botão direito; segunda habilidade com **R** ou botão do meio (no celular, os dois botões de habilidade). Cada monstro também tem uma **passiva**.
- Portas de folha e gravetos derrubados: clique várias vezes para quebrar. Montes de folhas: **E** para vasculhar.
- Formigas correndo, presas em teia ou roubando ovo aparecem em vermelho para você.
- Formiga derrubada: chegue perto e aperte **E** (ou **Carregar**) para pegá-la. Os lugares de enterro nas paredes aparecem marcados em vermelho, com a distância e se ficam acima ou abaixo. Lá, aperte **E** (ou **Enterrar**).
- Cuidado com as mordidas: cada uma te deixa um pouco mais lento, e na 15ª você solta a formiga. Atacar enquanto carrega também faz soltar.
- **Fúria:** muito tempo sem derrubar ninguém deixa você mais rápido (até 25%). Volta ao normal quando derruba alguém.
- **Porte:** monstros pequenos (lacraia, escorpião) passam nas tocas; os grandes (louva-a-deus, sapo) não cabem em alguns túneis e precisam dar a volta. Os médios (aranha, grilo, vespa) ficam no meio.
- Sua visão é **esverdeada e quase sem cor**: as formigas reveladas aparecem em vermelho forte, e as pegadas soltam uma **fumacinha de cheiro**.
- As formigas só vencem se **todas as que ainda estão vivas** escaparem (no alto da tela aparece "Fugiram X/Y vivas"). Quem é eliminada não conta mais.

| Monstro | Habilidade (Q) | Habilidade 2 (R) | Passiva |
|---|---|---|---|
| Aranha | **Teia**: armadilha que prende e revela | **Vibração**: revela formigas a até 24 m | **Tecelã**: até 6 teias, prendem mais tempo |
| Louva-a-deus | **Camuflagem**: quase invisível; bote mais longo | **Bote**: avança rápido uns 5 m | **Silencioso**: o coração das formigas só dispara bem perto |
| Sapo | **Língua**: acerta até 9 m e puxa | **Coaxar**: formigas a até 11 m ficam lentas e reveladas | **Pele grossa**: precisa de 21 mordidas |
| Grilo | **Salto**: pulo longo que ataca na queda | **Disparada**: 35% mais rápido por 4 s | **Antenas**: sente formigas a até 7 m pelas paredes |
| Lacraia | **Investida**: dispara reto, rasga barreiras, atropela | **Veneno**: feridas ficam reveladas e sem cura por 30 s | **Muitas patas**: quebra barreiras com metade dos golpes |
| Vespa | **Ferroada**: ferrão até 7 m | **Zumbido**: formigas a até 14 m ficam tontas e reveladas | **Voo**: não gruda na seiva, graveto não atordoa |
| Escorpião | **Ferrão**: derruba uma formiga saudável de uma vez | **Couraça**: 7 s sem ficar tonto e sem contar mordidas | **Pinças**: mordidas não deixam ele lento carregando |

**Eventos no meio da partida** (o primeiro perto de 50 s, depois a cada 45 a 65 s): **frenesi** (todo mundo 18% mais rápido por 20 s, música no máximo); **ovo dourado** (aparece num lugar do mapa e vale um ovo inteiro para quem encostar); **desabamento** fecha um túnel com pedras por 45 s (o monstro quebra com 4 golpes); **a água sobe** no andar de baixo e deixa todo mundo lento por meio minuto; **a rainha chama** e aparece uma **geleia real** que cura e acelera a formiga que pegar.

**Equilíbrio automático:** se o monstro ganhar 2 ou mais seguidas, as formigas ficam um pouco mais rápidas (4% por vitória a mais, até 12%); se as formigas ganharem seguidas, o monstro ganha o mesmo bônus.

**Tutorial:** no menu, *Tutorial de formiga* e *Tutorial de monstro* ensinam o básico passo a passo numa partida de verdade; o perigo só começa no fim.

Música: uma música tensa toca a partida inteira e fica mais alta quanto mais perto o monstro está. Nos menus fica em silêncio.

Sustos: quando você cai ou é achada no esconderijo, a câmera vira para a cara do monstro. Perto dele toca a música de perseguição, e o subsolo tem gotas, terra caindo e arranhões ao longe.

O **minimapa** no canto direito gira junto com você e mostra o andar atual (verde = rampas, roxo = passagem só de formiga). **M** ou toque no minimapa abre o mapa dos 3 andares com os nomes das câmaras.

Os marcadores na tela mostram setas **↑ / ↓** quando o objetivo está em outro andar, e a bússola diz "suba" ou "desça".

**Controles no PC:** WASD mover, mouse olhar (clique para travar o mouse), Shift correr, Esc pausa.
**No celular:** metade esquerda da tela é o joystick, metade direita é para olhar; botões no canto direito.

## Rodar localmente

Os arquivos usam módulos ES, então precisam de um servidor (abrir o `index.html` direto não funciona):

```
python -m http.server 8000
```

e abra `http://localhost:8000`.

O link acima é o GitHub Pages deste repositório, servido a partir do branch `main`.

## Estrutura

| Arquivo | O quê |
|---|---|
| `src/config.js` | Todos os números de balanceamento (velocidades, tempos, monstros) |
| `src/map.js` | Gera o formigueiro em 3D (campo de distância esculpido e transformado em malha): 3 andares, rampas, câmaras marcantes, passagens estreitas, colisão, visão e caminhos (A*) |
| `src/models.js` | Modelos 3D da formiga e dos monstros, e as "mãos" de primeira pessoa |
| `src/game.js` | Regras da partida: ovos, ataques, habilidades, obstáculos, esconderijos, itens, saídas, desabamento, câmera |
| `src/ai.js` | Bots de formiga e de monstro |
| `src/controls.js` | Teclado, mouse e toque |
| `src/audio.js` | Sons gerados (coração, passos, efeitos, música tensa e de perseguição, ambiente, sons com direção) |
| `src/events.js` | Eventos no meio da partida (desabamento, água, geleia real) |
| `src/tutorial.js` | Tutorial passo a passo de formiga e de monstro |
| `src/look.js`, `src/styles.js`, `src/post.js` | Visual retrô de 32 bits, visão do monstro, tela vermelha de perigo; vitrine de estilos em `estilos.html` |
| `src/main.js` | Menu, sorteio, HUD e laço principal |

## Multiplayer online (próximo passo)

Hoje os outros jogadores são bots. O código já está separado para isso: cada personagem recebe um objeto de **input** (`mx, mz, dyaw, dpitch, sprint, interact, attack, ability`) por quadro, venha ele do jogador local (`controls.js`) ou de um bot (`ai.js`). Para o online, um servidor (por exemplo Node + WebSocket) recebe os inputs de cada jogador, roda `Game.step` e devolve o estado; no cliente, os bots dão lugar a um controlador de rede.
