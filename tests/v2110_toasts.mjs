// v2.1.10: corte de texto em partida (ordem do Mateus + proposta do Claude).
// Fora confirmacao da propria acao e banner+toast duplicado; fica alerta com
// informacao que nao esta na tela (revelada, timer, contagem de ovos).
// Rodar: node --loader ./tests/loader.mjs tests/v2110_toasts.mjs
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const events = readFileSync(new URL('../src/events.js', import.meta.url), 'utf8');
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
for (const gone of ['Parede levantada', 'Torrão quebrado', 'Teia armada', 'Funil cavado',
  'Pedrinha jogada', 'Seiva no chão', 'Escondida no monte', 'Vagalume solto',
  'Os 4 ovos foram levados', 'A escotilha abriu! Ache', 'segure para levantar',
  'ITEMS[it.type].desc']) {
  assert.ok(!game.includes(gone), `toast cortado nao volta: ${gone}`);
}
for (const kept of ['Você foi revelada', 'Escotilha fechada · 20 s', '🥚 ${this.eggsTaken}',
  'Você caiu! Siga as migalhas', 'Envenenada! Sem cura']) {
  assert.ok(game.includes(kept), `alerta mantido: ${kept}`);
}
assert.ok(!events.includes('carregue até a rainha'), 'evento sem explicar mecanica');
const toasts = (game.match(/ui\.toast/g) || []).length;
assert.ok(toasts <= 55, `game.js com ${toasts} toasts (era 69)`);
assert.ok(html.includes('>v2.1.10<'), 'versao v2.1.10 no menu');
assert.ok(main.includes('(?!Você\\b).*caiu!'), 'queda propria nao vira simbolo');
assert.ok(main.includes('\\bsolto\\b'), 'filtro nao engole soltou');
console.log('v2110_toasts ok');
