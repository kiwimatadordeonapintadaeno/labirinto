// Fungos piscando: um trecho por vez, nunca onde alguém se cura, fade
// suave com piso. Rodar: node --loader ./tests/loader.mjs tests/fungus_blink.mjs
import assert from 'node:assert';
const { FungusBlink, FUNGUS_BLINK: B } = await import('../src/fungusblink.js');

// rand determinístico: sempre 0 = tempos mínimos
const fb = new FungusBlink(3, () => 0);
assert.deepEqual(fb.update(0), [1, 1, 1], 'abertura acesa');
assert.deepEqual(fb.update(B.firstMin - 0.1), [1, 1, 1], 'antes do primeiro apagão');
// aos firstMin os três vencem juntos: só o primeiro apaga
let lv = fb.update(B.firstMin);
assert.equal(lv[0], 1, 'fade começando');
assert.deepEqual(lv.slice(1), [1, 1], 'um trecho por vez');
lv = fb.update(B.firstMin + B.fade);
assert.equal(lv[0], B.floor, 'piso de brilho, não breu');
assert.deepEqual(lv.slice(1), [1, 1]);
lv = fb.update(B.firstMin + B.minDark - B.fade / 2);
assert.ok(lv[0] > B.floor && lv[0] < 1, 'voltando suave');
lv = fb.update(B.firstMin + B.minDark);
assert.deepEqual(lv, [1, 1, 1], 'acendeu de volta');
// próximo apagão do trecho 0 só depois do gap mínimo; os adiados tentam no retry
lv = fb.update(B.firstMin + B.retry);
assert.ok(lv[1] <= 1 && lv[2] === 1, 'adiado apaga depois, ainda um por vez');

// protegido: caída se curando no trecho = nunca apaga, e acende se já apagado
const fb2 = new FungusBlink(1, () => 0);
assert.deepEqual(fb2.update(B.firstMin + 10, [true]), [1], 'protegido não apaga');
const fb3 = new FungusBlink(1, () => 0);
fb3.update(B.firstMin);
assert.equal(fb3.update(B.firstMin + B.fade)[0], B.floor);
assert.deepEqual(fb3.update(B.firstMin + B.fade + 0.1, [true]), [1], 'proteção acende na hora');

// gap entre apagões do mesmo trecho dentro de [minGap, maxGap]
let seed = 42;
const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const fb4 = new FungusBlink(1, rand);
let darkStarts = [], wasDark = false;
for (let t = 0; t < 600; t += 0.1) {
  const [l] = fb4.update(t);
  const dark = l < 0.99;
  if (dark && !wasDark) darkStarts.push(t);
  wasDark = dark;
}
assert.ok(darkStarts.length >= 8, `apagões regulares (${darkStarts.length} em 600 s)`);
for (let i = 1; i < darkStarts.length; i++) {
  const gap = darkStarts[i] - darkStarts[i - 1];
  assert.ok(gap >= B.minGap && gap <= B.maxGap + B.maxDark + 1, `gap ${gap.toFixed(1)} s`);
}
console.log('fungus_blink OK');
