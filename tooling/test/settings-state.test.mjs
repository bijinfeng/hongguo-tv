import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const platformURL =
  'data:text/javascript,' +
  encodeURIComponent(`
    export const calls = [];
    export const batch = (run) => run();
    export const cleanup = () => {};
    export const effect = (run) => {
      run();
      return () => {};
    };
    export const signal = (value) => Object.assign(() => value, {
      set(next) { value = next; },
    });
    export const Storage = {
      async getItem() { calls.push('read'); throw new Error('storage unavailable'); },
      async setItem() { calls.push('write'); throw new Error('storage unavailable'); },
    };
    export const setColorScheme = (scheme) => calls.push(scheme);
  `);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'nsh') return { url: platformURL, shortCircuit: true };
    if (context.parentURL?.includes('/packages/app/src/') && specifier.startsWith('./'))
      return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});
const { createSettings } = await import('../../packages/app/src/settings.ts');
const { calls } = await import(platformURL);
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

test('settings expose read accessors while named actions still persist and apply appearance', async () => {
  const writes = [];
  const appearances = [];
  const state = createSettings({
    storage: {
      getItem: async () => null,
      setItem: async (key, value) => writes.push({ key, value: JSON.parse(value) }),
    },
    applyColorScheme: (scheme) => appearances.push(scheme),
  });
  await settle();
  for (const name of ['theme', 'autoplayNext', 'defaultRate', 'loaded', 'error', 'failedKey']) {
    assert.equal(typeof state[name], 'function', name);
    assert.equal(state[name].set, undefined, name);
    assert.equal(state[name].update, undefined, name);
  }
  state.setTheme('dark');
  state.setDefaultRate('1.5');
  await state.flush();
  assert.equal(state.theme(), 'dark');
  assert.equal(state.defaultRate(), '1.5');
  assert.equal(writes.at(-1).key, 'settings.v1');
  assert.equal(writes.at(-1).value.defaultRate, '1.5');
  assert.deepEqual(appearances, ['system', 'dark']);
});

test('unavailable device storage reports failure instead of pretending to persist in memory', async () => {
  calls.length = 0;
  const state = createSettings();
  await settle();
  assert.equal(state.loaded(), true);
  assert.match(state.error(), /设置未能读取/);
  state.setAutoplayNext(false);
  await state.flush();
  assert.match(state.error(), /本次改动未保存/);
  assert.deepEqual(calls, ['read', 'system']);
});
