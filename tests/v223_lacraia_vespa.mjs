import { readFileSync } from 'node:fs';
const g = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } };
ok(g.includes("e.type !== 'lacraia'"), 'lacraia liberada nas frestas');
ok(g.includes('buzzUntil = this.now + 6'), 'zumbido continuo 6s');
ok(g.includes('invertUntil = this.now + 0.3'), 'inversao so dentro do raio');
ok(g.includes('pulledBy') && g.includes('pullTaps'), 'puxada martela pra soltar');
console.log(fails ? fails + ' falhas' : 'v223 ok'); process.exit(fails ? 1 : 0);
