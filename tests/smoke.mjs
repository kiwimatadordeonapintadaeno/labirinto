// Testes rápidos sem navegador: balanceamento, settings, RNG e geração de mapa.
// Rodar: node --loader ./tests/loader.mjs tests/smoke.mjs
import assert from 'node:assert';
import { ANT_COUNT, EGGS, MONSTERS, MONSTER_KEYS, TRACK_RANGE, TRACK_TIME, PLAYER_MONSTER_SPEED, BOT_MONSTER_SPEED } from '../src/config.js';
import { settings, saveSettings, onSettings, defaultQualityFor } from '../src/settings.js';
import { rng, seedFromString } from '../src/util.js';
import { AntMap } from '../src/map.js';

// --- balanceamento da reforma ---
assert.equal(ANT_COUNT, 5, '5 formigas');
assert.equal(EGGS, 4, '4 ovos');
assert.equal(MONSTER_KEYS.length, 8, '8 monstros (v1.9: formiga-leão)');
assert.ok(TRACK_RANGE <= 14 && TRACK_TIME <= 4, 'pegadas curtas');
assert.equal(PLAYER_MONSTER_SPEED, 1, 'sem bônus escondido p/ monstro jogador');
assert.ok(BOT_MONSTER_SPEED >= 0.9 && BOT_MONSTER_SPEED <= 1, 'bot com regras próximas');
for (const k of MONSTER_KEYS) {
  const d = MONSTERS[k];
  assert.ok(d.ability && d.ability2 && d.passive, `${k} tem 2 habilidades + passiva`);
  assert.ok(!/24 m|através das paredes.*todas|todos os ovos/i.test(d.ability.desc + d.ability2.desc), `${k} sem reveal global`);
}

// --- settings: clamp, validação, notify ---
let notified = 0;
const off = onSettings(() => notified++);
saveSettings({ fov: 999, quality: 'ultra', mouseSens: -5, captions: false });
assert.equal(settings.fov, 100, 'fov clampado');
assert.equal(settings.quality, 'med', 'qualidade inválida volta ao padrão');
assert.equal(settings.mouseSens, 0.2, 'sensibilidade clampada');
assert.equal(settings.captions, false);
assert.ok(notified >= 1, 'ouvintes avisados');
off();
saveSettings({ fov: 72, mouseSens: 1, captions: true });
assert.ok(settings.touchSens >= 1.4, 'sensibilidade de toque padrão alta (playtest)');
// padrão de qualidade: toque fraco abre em low, desktop em med, toque forte em med
assert.equal(defaultQualityFor({ coarse: true, deviceMemory: 4, hardwareConcurrency: 8 }), 'low');
assert.equal(defaultQualityFor({ coarse: true }), 'low');
assert.equal(defaultQualityFor({ coarse: true, deviceMemory: 8, hardwareConcurrency: 8 }), 'med');
assert.equal(defaultQualityFor({ coarse: false }), 'med');
saveSettings({ quality: 'high' });
assert.equal(settings.qualityChosen, true, 'escolha explícita registrada');

// --- RNG com seed determinístico ---
const a = rng(42), b = rng(42);
for (let i = 0; i < 50; i++) assert.equal(a(), b(), 'mesma seed, mesma sequência');
assert.equal(seedFromString('formiga'), seedFromString('formiga'));

// --- mapa: conectividade, spawns, determinismo (poucas seeds p/ ser rápido) ---
for (const seed of [1, 7, 42]) {
  const m = new AntMap(seed);
  assert.ok(m.antSpawnPoints?.length >= 5, `seed ${seed}: pontos de spawn das formigas`);
  assert.ok(m.monsterRoom && m.spawnRoom, `seed ${seed}: câmaras de spawn`);
  assert.equal(m.exits.length, 2, `seed ${seed}: 2 saídas`);
  const from = m.antSpawnPoints[0];
  const toMon = m.findPath(from, { x: m.monsterRoom.x, y: m.monsterRoom.f, z: m.monsterRoom.z }, true);
  assert.ok(toMon && toMon.length > 1, `seed ${seed}: caminho spawn -> monstro`);
  const ex = m.exits[0];
  const toExit = m.findPath(from, { x: ex.x, y: ex.y, z: ex.z }, true);
  assert.ok(toExit && toExit.length > 1, `seed ${seed}: caminho spawn -> saída`);
  const m2 = new AntMap(seed);
  assert.equal(m2.spawnRoom.x, m.spawnRoom.x, `seed ${seed}: layout determinístico`);
  assert.equal(m2.exits[0].x, m.exits[0].x, `seed ${seed}: saída determinística`);
}

console.log('smoke OK: balanceamento, settings, RNG e mapa (3 seeds)');
