// v2.0.0 identidade dos monstros: uma assinatura forte e exclusiva por especie.
// Critica do Mateus: "parecem o mesmo monstro com skins diferentes".
import { readFileSync } from 'node:fs';
const { MONSTERS, MONSTER_KEYS } = await import('../src/config.js');
const { ANTLION } = await import('../src/antlion.js');
let fail = 0;
const ok = (c, m) => { console.log((c ? 'ok  ' : 'FALHA ') + m); if (!c) fail++; };
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const lion = readFileSync(new URL('../src/antlion.js', import.meta.url), 'utf8');

ok(MONSTER_KEYS.length === 8, '8 monstros');
// descricoes curtas dizem a assinatura (o jogador le e pensa "ferrou")
const desc = (k) => MONSTERS[k].ability.desc + ' ' + MONSTERS[k].ability2.desc;
ok(/12 s/.test(desc('aranha')) && /TODO/.test(desc('aranha')), 'aranha: armadilha 12s + vibracao mapa todo (v2.2)');
ok(/DERRUBA direto/.test(desc('louva')), 'louva: golpe da camuflagem derruba');
ok(/13 m/.test(desc('sapo')) && /AGARRANDO/.test(desc('sapo')), 'sapo: lingua 13m agarrando');
ok(/onda/.test(desc('grilo')), 'grilo: pouso em onda');
ok(/parede de terra/.test(desc('lacraia')) && /SEM PARAR/.test(desc('lacraia')), 'lacraia: atravessa parede + veneno revela sempre');
ok(/INVERTE/.test(desc('vespa')), 'vespa: inverte controles');
ok(/fura o escudo/i.test(desc('escorpiao')), 'escorpiao: ferrao fura escudo');
ok(/SUGA/.test(desc('leao')), 'leao: funil suga');

// implementacao no codigo
ok(game.includes('a.stuckUntil = this.now + 4.5'), 'teia prende 4,5s');
ok(!/vibração da aranha'\)/.test(game) || !game.includes("hyp(a, m) < 14) { this.reveal(a, 2, 'vibração"), 'vibracao sem limite de distancia');
ok(game.includes('camoStrike'), 'louva: camoStrike na investida e no melee');
ok(game.includes('along > 13'), 'sapo: alcance 13m');
ok(game.includes('JA AGARRANDO') || game.includes('JÁ AGARRANDO'), 'sapo agarra direto');
ok(game.includes('assinatura grilo') && game.includes('d < 3.4'), 'grilo: onda 3,4m');
ok(game.includes("blk.kind === 'dirtwall' ? -99"), 'lacraia atravessa parede de terra');
ok(game.includes("this.reveal(a, 0.6, 'veneno da lacraia', true)"), 'veneno revela constante');
ok(game.includes('invertUntil') && game.includes('inverted ? -inp.mx'), 'vespa inverte movimento e olhar');
ok(/t\.shieldUntil = 0; \/\/ assinatura escorpi/.test(game), 'escorpiao fura escudo');
ok(ANTLION.PIT_R >= 1.1 && ANTLION.SUCK_R > ANTLION.PIT_R && lion.includes('SUGA'), 'leao: funil maior e suga de longe');
// sem luz nova nas assinaturas
ok(!/assinatura[^\n]*PointLight/.test(game + lion), 'nenhuma luz nova');
console.log(fail ? fail + ' falhas' : 'v200_monsters ok');
process.exit(fail ? 1 : 0);
