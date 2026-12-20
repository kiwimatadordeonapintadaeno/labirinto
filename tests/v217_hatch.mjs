// v2.1.7: escotilha tem simbolo proprio (⬆), diferente da saida aberta (↗),
// no marcador e na bussola; sem variaveis mortas what/nearTxt.
// Rodar: node --loader ./tests/loader.mjs tests/v217_hatch.mjs
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
assert.ok(game.includes('⬆ ${distLabel(hyp(this.hatch, me))}'), 'marcador da escotilha usa ⬆');
assert.ok(game.includes('↗ ${distLabel(hyp(ex, me))}'), 'marcador da saida segue ↗');
assert.ok(main.includes("sym = '⬆'"), 'bussola troca pra ⬆ na escotilha');
assert.ok(!main.includes('nearTxt') && !main.includes("what ="), 'sem what/nearTxt mortos');
assert.ok(html.includes('>v2.1.7<'), 'versao v2.1.7 no menu');
console.log('v217_hatch ok');
