# Online — protocolo de eventos (issue #14, parte do Muse)

Host autoritativo (WebRTC P2P, PeerJS). Cliente manda input; host valida e
difunde estado 15–20x/s + eventos discretos abaixo. Posições interpoladas
~100ms atrás. Mapa: host manda `seed` + `themeId`; todos geram igual
(`tests/online_seed.mjs` prova; `map.js` sem Math.random).

## Snapshot (host → todos, 15–20 Hz, delta quando der)
`{t, ants:[{id,x,y,z,yaw,state,hp,egg}], monster:{type,x,y,z,yaw,state,carrying}, eggsTaken, collapseIn}`

## Eventos discretos (host → todos, confiável/ordenado)
| tipo | payload | quando |
|---|---|---|
| egg_pick | {egg, ant} | ovo pego |
| egg_drop | {egg, x,y,z} | ovo largado |
| egg_deliver | {egg, ant, taken} | entregue à rainha (altar acende) |
| exits_open | {} | 7 ovos: saídas liberadas + desabamento |
| hit | {ant, hp, by} | golpe acertou |
| grab | {ant} | agarrada direto |
| struggle | {ant, k} | debate (anel) — pode ir no snapshot |
| escape_grab | {ant} | soltou-se: ferida, de pé |
| bury_start/bury_done | {ant, spot} | casulo animando/pronto |
| rescue | {ant, by, k} | desenterrando (k no snapshot) |
| freed | {ant} | saiu do casulo |
| down/heal/revive | {ant, hp} | caída/cura/levantou |
| escaped/caught | {ant} | resolvida |
| clod_drop/clod_stun | {id} | torrão caiu/atordoou |
| wall_build/wall_break | {id, ant} | parede de terra |
| stone | {x,y,z,dx,dz} | pedrinha de distração |
| ability | {monster, kind, x,y,z} | língua/teia/ferrão/zumbido/buraco/funil |
| item | {ant, kind, x,y,z} | item usado (vagalume etc.) |
| ping | {ant, kind} | ping de antena |
| cavein | {phase} | desabamento começou/últimos 15s/zero |
| end | {results} | fim (todas escaparam ou morreram) |

## Input (cliente → host, 20 Hz)
`{mx, mz, yaw, pitch, run, slide, act, ability, presses}` — presses conta
toques (martelar/debate/casulo) sem mandar cada toque.

## Personalização (Muse)
`{nick, color, accessory}` no lobby; host difunde na lista da sala.
Cor/acessório só visual, sem efeito de gameplay.

## Implementado v2.4.1 (Muse, `src/netevents.js`)
Snapshot delta cobre entidades/ovos/globais (ovo/casulo/hit fora da lista de
eventos). Eventos do mundo host → clientes via `game.net.send/on`:
- `v180`: torrão (cai/atordoa/erra/quebra) e parede de terra (constrói/expira/quebra).
- `match`: eventos da partida — desabamento avisado (entulho cai no cliente no
  mesmo relógio), água subindo, geleia real, frenesi, ovo dourado (aparece/pego/largado).
- `world` (só quando muda): barreiras folha/graveto/entulho/parede (hp/quebrada),
  teias de chão, armadilhas de teia, seiva e itens no chão (vagalume soltado incluso).
- `stone`: pedrinha voando (visual; atordoar é decisão do host, vem no snapshot).
Cliente não decide: não atordoa, não prende em teia/seiva/armadilha, não pega
geleia/ovo dourado — só desenha o que o host mandou. Teste: `tests/online_events.mjs`.
