// Passo-som medido (v1.8.2): andando <9 m baixo, correndo/investida/
// carregando <22 m cheio, camuflado silencioso. Sem radar constante.
// Rodar: node --loader ./tests/loader.mjs tests/step_sound.mjs
import assert from 'node:assert';
const { monsterStepGain } = await import('../src/audio.js');

// andando devagar: só de perto e baixo
assert.equal(monsterStepGain(8.9), 0.35);
assert.equal(monsterStepGain(9), 0);
assert.equal(monsterStepGain(21), 0, 'andando longe não entrega posição');
// correndo / investida / carregando: cheio até 22 m
for (const k of ['running', 'lunging', 'carrying']) {
  assert.equal(monsterStepGain(21.9, { [k]: true }), 1, k);
  assert.equal(monsterStepGain(22, { [k]: true }), 0, k);
}
// camuflado vence tudo; distância inválida é silêncio
assert.equal(monsterStepGain(3, { camo: true, running: true }), 0);
assert.equal(monsterStepGain(NaN, { running: true }), 0);
console.log('step_sound OK');
