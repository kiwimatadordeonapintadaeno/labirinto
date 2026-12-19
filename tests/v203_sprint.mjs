// v2.0.3: correr pelo botão por padrão; quem tinha o padrão antigo salvo (nunca escolheu) migra.
// Rodar: node --loader ./tests/loader.mjs tests/v203_sprint.mjs
import assert from 'node:assert/strict';
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const S = await import('../src/settings.js');
const KEY = 'formigueiro.settings.v1';
store.clear(); S.loadSettings();
assert.equal(S.settings.sprintPush, false, 'celular novo: botão CORRER');
store.set(KEY, JSON.stringify({ sprintPush: true, quality: 'low' }));
S.loadSettings();
assert.equal(S.settings.sprintPush, false, 'padrão antigo salvo, nunca escolhido: volta pro botão');
S.saveSettings({ sprintPush: true });
assert.equal(JSON.parse(store.get(KEY)).sprintPushChosen, true);
S.loadSettings();
assert.equal(S.settings.sprintPush, true, 'quem escolheu empurrar mantém');
console.log('v203_sprint OK');
