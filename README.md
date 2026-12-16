# O Porão do Seu Bento

Jogo de terror e furtividade em primeira pessoa, à noite: entre escondido na casa de dois andares do vizinho, o Seu Bento, ache as 3 chaves douradas e abra os 3 cadeados da porta do porão. Se ele te vir, ele corre atrás de você!

## Modos

- **Sozinho:** você é o invasor e o Seu Bento é controlado pelo computador.
- **Online (2 jogadores):** um cria a sala escolhendo ser o invasor ou o vizinho e passa o código de 4 letras; o outro digita o código em "Entrar numa sala". O invasor tem 3 vidas: se o Seu Bento pegar ele 3 vezes, o vizinho vence. Se o invasor entrar no porão, o invasor vence.

O online usa PeerJS (conexão direta entre os navegadores). Funciona pelo GitHub Pages; em algumas redes muito fechadas a conexão pode falhar.

## Controles

- **WASD** ou **setas**: andar • **Shift**: correr • **Espaço**: pular • **C**: agachar • **F**: ligar/desligar a lanterna
- **Mouse**: olhar • **ESC**: soltar o mouse

## Regras

- A casa tem **térreo e 1º andar**, ligados por uma escada no corredor. O porão fica no escritório, no fundo do térreo.
- Ache as **3 chaves** (sorteadas nos dois andares e no quintal, sempre pelo menos uma em cada andar) e vá até a porta do porão, no fundo da sala: cada chave abre um cadeado.
- O invasor pode entrar pelas **janelas** abertas do térreo; o Seu Bento não passa por elas.
- Está escuro: a **lanterna** ajuda a enxergar, mas o Seu Bento te vê de muito mais longe com ela ligada. A lanterna dos dois jogadores aparece para o outro no online.
- O Seu Bento do computador enxerga à frente e ouve quem chega perto. Agachado, você faz menos barulho e é visto de mais perto.

## Outros jogos

- `casa/index.html`: Casa Trancada (fugir de uma casa trancada com 3 cadeados)
- `labirinto/index.html`: Labirinto 3D (labirinto gerado proceduralmente)

## Tecnologias

- Three.js (0.158) - Renderização 3D
- GSAP (3.12) - Animações
- PeerJS (1.5) - Multiplayer online
- HTML5/CSS3/JS Vanilla

## Deploy

Basta servir a pasta como site estático (GitHub Pages, Netlify, Vercel, etc.)
