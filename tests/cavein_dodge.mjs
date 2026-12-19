// Bots desviando da sombra do desabamento (ai.js rockDodge): formiga sai
// cedo, monstro só tarde e nunca carregando, pedra caída/outro andar ignora.
// Rodar: node --loader ./tests/loader.mjs tests/cavein_dodge.mjs
import assert from 'node:assert';
const { AntBot, MonsterBot } = await import('../src/ai.js');

const ant = () => ({ x: 0, y: 0, z: 0, yaw: 0, state: 'ok', hidden: false });
const mon = () => ({ x: 0, y: 0, z: 0, yaw: 0, carrying: null, def: { speed: 3 } });
const rock = (over = {}) => ({ x: 0.4, y: 0, z: 0, land: 10.7, hit: false, ...over });
const game = (rocks) => ({ now: 10, cavein: { rocks }, monster: { x: 50, y: 0, z: 50 } });

// 1) formiga sob a sombra (impacto em 0,7 s): corre para fora, sprint ligado
{
  const bot = new AntBot(() => 0.5); bot.brave = 0.5;
  const inp = bot.update(ant(), game([rock()]), 1 / 60);
  assert.ok(inp.mz > 0 && inp.sprint, 'formiga foge da sombra');
  assert.ok(Math.abs(inp.dyaw) > 0.2, 'vira para longe do centro da pedra');
}
// 2) pedra longe / já caída / outro andar / impacto distante: sem desvio
//    (cai no fluxo normal, que aqui estoura por falta de mundo — só o
//    desvio interessa, então qualquer erro depois dele prova que não desviou)
for (const r of [rock({ x: 5 }), rock({ hit: true }), rock({ y: 4 }), rock({ land: 12 })]) {
  const bot = new AntBot(() => 0.5); bot.brave = 0.5;
  assert.throws(() => bot.update(ant(), game([r]), 1 / 60), 'sem desvio, segue o fluxo normal');
}
// 3) monstro: com 0,7 s ainda não reage; com 0,4 s desvia; carregando, não
{
  const bot = new MonsterBot(() => 0.5);
  assert.throws(() => bot.think(mon(), { ...game([rock()]), blockers: [] }, 1 / 60), 'monstro reage tarde');
  const inp = bot.think(mon(), { ...game([rock({ land: 10.4 })]), blockers: [] }, 1 / 60);
  assert.ok(inp.mz > 0, 'monstro desvia no último instante');
  const carrying = mon(); carrying.carrying = {};
  assert.throws(() => bot.think(carrying, { ...game([rock({ land: 10.4 })]), blockers: [] }, 1 / 60),
    'carregando não desvia (pedra pode atordoar e salvar a presa)');
}
console.log('cavein_dodge OK');
