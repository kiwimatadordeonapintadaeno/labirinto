# Formigueiro

**Jogar agora:** https://kiwimatadordeonapintadaeno.github.io/labirinto/

Terror assimétrico em primeira pessoa dentro de um formigueiro. Quatro formigas tentam salvar 7 ovos e fugir para a superfície; um monstro, sorteado entre os jogadores, caça todas elas.

O formigueiro tem **3 andares** ligados por rampas e túneis que se dividem, com câmaras marcantes: a Câmara da Rainha (salão de dois andares com sacadas), o jardim de fungos que brilham, a poça d'água, o emaranhado de raízes, o berçário, o depósito de folhas e a carcaça de besouro. Ao entrar em cada uma o nome aparece na tela. O mapa muda a cada partida.

Roda no navegador, no PC ou no celular, sem instalar nada. Ao clicar em **Jogar**, o jogo sorteia se você é formiga ou monstro (1 chance em 5) e qual monstro. Feito com [three.js](https://threejs.org/) carregado de CDN.

## Como jogar

**Formigas**
- Mire num ovo: ele ganha contorno amarelo. Segure **E** (ou o botão **Segure p/ coletar** no celular) até encher o anel.
- Com os 7 ovos, a saída para a superfície abre (uma seta aponta o caminho). Chegue lá para escapar.
- Um golpe te deixa **ferida**; o segundo te **derruba**. Depois de cada golpe você ganha um pique de velocidade e alguns segundos de proteção.
- Ferida, uma colega te **cura** (segure E perto dela, 8 s). Sozinha, dá para se curar devagar perto dos **fungos brilhantes** (25 s).
- Caída, você rasteja. Uma colega pode te **levantar** (segure E perto de você).
- O monstro te **carrega** até uma **parede marcada** e te **enterra** nela. Enquanto é carregada, **aperte E várias vezes, bem rápido** para se soltar (no celular, toque **Debater** sem parar).
- As colegas podem **morder o monstro** enquanto ele carrega alguém (aperte E várias vezes / botão **Morder**). Com **5 mordidas** ele solta a formiga. Só dá para morder nessa hora.
- Enterrada, as outras têm **30 segundos para te desenterrar** (segure E no monte de terra na parede). Se ninguém vier, você é eliminada. Na 3ª vez que for enterrada, é eliminada na hora.
- Quem é desenterrada ganha um **escudo de 15 s**: aguenta um golpe sem se ferir.
- Correr gasta vigor e **faz o monstro te sentir** através das paredes.
- **Trilhas roxas de feromônio** marcam passagens estreitas: só formiga cabe ali. Use para despistar.

**Monstro**
- Ataque com clique / botão **Atacar**. Habilidade com **Q**, botão direito ou o botão da habilidade.
- Formigas correndo, presas em teia ou roubando ovo aparecem em vermelho para você.
- Formiga derrubada: chegue perto e aperte **E** (ou **Carregar**) para pegá-la. Os lugares de enterro nas paredes aparecem marcados em vermelho, com a distância e se ficam acima ou abaixo. Lá, aperte **E** (ou **Enterrar**).
- Cuidado com as mordidas: cada uma te deixa mais lento, e na 5ª você solta a formiga. Atacar enquanto carrega também faz soltar.
- Vence se no máximo 1 formiga escapar.

| Monstro | Habilidade |
|---|---|
| Aranha | **Teia**: armadilha no chão que prende e revela a formiga |
| Louva-a-deus | **Camuflagem**: quase invisível e sem batimento de coração; o bote saindo dela alcança mais longe |
| Sapo | **Língua**: acerta até 9 m à frente e puxa a formiga |
| Grilo | **Salto**: pulo longo; cair perto de uma formiga já é ataque |

Os marcadores na tela mostram setas **↑ / ↓** quando o objetivo está em outro andar, e a bússola diz "suba" ou "desça".

**Controles no PC:** WASD mover, mouse olhar (clique para travar o mouse), Shift correr, Esc pausa.
**No celular:** metade esquerda da tela é o joystick, metade direita é para olhar; botões no canto direito.

## Rodar localmente

Os arquivos usam módulos ES, então precisam de um servidor (abrir o `index.html` direto não funciona):

```
python -m http.server 8000
```

e abra `http://localhost:8000`.

O link acima é o GitHub Pages deste repositório, servido a partir do branch `formigueiro`.

## Estrutura

| Arquivo | O quê |
|---|---|
| `src/config.js` | Todos os números de balanceamento (velocidades, tempos, monstros) |
| `src/map.js` | Gera o formigueiro em 3D (campo de distância esculpido e transformado em malha): 3 andares, rampas, câmaras marcantes, passagens estreitas, colisão, visão e caminhos (A*) |
| `src/models.js` | Modelos 3D da formiga e dos monstros, e as "mãos" de primeira pessoa |
| `src/game.js` | Regras da partida: ovos, ataques, habilidades, saída, câmera |
| `src/ai.js` | Bots de formiga e de monstro |
| `src/controls.js` | Teclado, mouse e toque |
| `src/audio.js` | Sons gerados (coração, passos, efeitos) |
| `src/main.js` | Menu, sorteio, HUD e laço principal |

## Multiplayer online (próximo passo)

Hoje os outros jogadores são bots. O código já está separado para isso: cada personagem recebe um objeto de **input** (`mx, mz, dyaw, dpitch, sprint, interact, attack, ability`) por quadro, venha ele do jogador local (`controls.js`) ou de um bot (`ai.js`). Para o online, um servidor (por exemplo Node + WebSocket) recebe os inputs de cada jogador, roda `Game.step` e devolve o estado; no cliente, os bots dão lugar a um controlador de rede.
