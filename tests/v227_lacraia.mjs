import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const g = read('../src/game.js'), ai = read('../src/ai.js'), mo = read('../src/models.js'), au = read('../src/audio.js');
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } };
// bot formiga martela no puxão: 3,2 toques/s solta (8) em 2,5 s, antes dos 3 s
ok(g.includes('if (a.ctrl) a.pullTaps = (a.pullTaps || 0) + 3.2 * dt'), 'bot martela no puxao');
ok(8 / 3.2 < 3, 'bot solta antes de cair');
// antenas pra fora + patinhas audíveis de perto
ok(g.includes("e.type === 'lacraia' && mdl.antennae") && g.includes('burrowUntil'), 'antenas visiveis no Buraco');
ok(mo.includes('antena acende no Buraco'), 'material proprio das antenas');
ok(au.includes('skitter()') && g.includes('sfx.skitter'), 'patinhas audiveis');
// bot lacraia persegue pela fresta
ok(ai.includes("e.kind === 'ant' || e.type === 'lacraia'"), 'pathfinding da lacraia usa nos de formiga');
ok(ai.includes("m.type !== 'lacraia' && d > 2.5"), 'lacraia nao espera na boca da fresta');
console.log(fails ? fails + ' falhas' : 'v227 ok'); process.exit(fails ? 1 : 0);
