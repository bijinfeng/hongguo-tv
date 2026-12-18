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

const i18nURL =
  'data:text/javascript,' +
  encodeURIComponent(`
    export const localeCalls = [];
    export const setLocale = (locale) => localeCalls.push(locale);
    export const t = (key) => key;
  `);

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'nsh') return { url: platformURL, shortCircuit: true };
    if (specifier === 'nsh/i18n') return { url: i18nURL, shortCircuit: true };
    if (context.parentURL?.includes('/packages/app/src/') && specifier.startsWith('./'))
      return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});
const { createSettings } = await import('../../packages/app/src/settings.ts');
const { calls } = await import(platformURL);
const { localeCalls } = await import(i18nURL);
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

test('settings expose read accessors while named actions still persist and apply appearance', async () => {
  calls.length = 0;
  localeCalls.length = 0;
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
  for (const name of [
    'theme',
    'language',
    'autoplayNext',
    'defaultRate',
    'loaded',
    'error',
    'failedKey',
  ]) {
    assert.equal(typeof state[name], 'function', name);
    assert.equal(state[name].set, undefined, name);
    assert.equal(state[name].update, undefined, name);
  }
  assert.equal(state.language(), 'system');
  assert.equal(state.error(), '');
  assert.deepEqual(localeCalls, [null]);
  state.setTheme('dark');
  state.setDefaultRate('1.5');
  await state.flush();
  assert.equal(state.theme(), 'dark');
  assert.equal(state.defaultRate(), '1.5');
  assert.equal(writes.at(-1).key, 'settings.v1');
  assert.equal(writes.at(-1).value.defaultRate, '1.5');
  assert.equal(writes.at(-1).value.language, 'system');
  assert.deepEqual(appearances, ['system', 'dark']);
});

test('unavailable device storage reports failure instead of pretending to persist in memory', async () => {
  calls.length = 0;
  localeCalls.length = 0;
  const state = createSettings();
  await settle();
  assert.equal(state.loaded(), true);
  assert.equal(state.error(), 'settings.error.readFailed');
  state.setAutoplayNext(false);
  await state.flush();
  assert.equal(state.error(), 'settings.error.readFailedChange');
  assert.deepEqual(calls, ['read', 'system']);
  assert.deepEqual(localeCalls, [null]);
});

test('language defaults to system and applies locale on load', async () => {
  const locales = [];
  const appearances = [];
  const state = createSettings({
    storage: {
      getItem: async () => null,
      setItem: async () => undefined,
    },
    applyColorScheme: (scheme) => appearances.push(scheme),
    applyLocale: (value) => locales.push(value),
  });
  await settle();
  assert.equal(state.language(), 'system');
  assert.deepEqual(locales, ['system']);
  assert.deepEqual(appearances, ['system']);
  assert.equal(state.isDefault(), true);
});

test('a language choice persists and applies locale when changed', async () => {
  const locales = [];
  const writes = [];
  const state = createSettings({
    storage: {
      getItem: async () => null,
      setItem: async (key, value) => writes.push({ key, value: JSON.parse(value) }),
    },
    applyLocale: (value) => locales.push(value),
  });
  await settle();
  state.setLanguage('en');
  await state.flush();
  assert.equal(state.language(), 'en');
  assert.equal(writes.at(-1).key, 'settings.v1');
  assert.equal(writes.at(-1).value.language, 'en');
  assert.deepEqual(locales, ['system', 'en']);
  assert.equal(state.isDefault(), false);
});

test('a stored language loads and applies on startup', async () => {
  const locales = [];
  const state = createSettings({
    storage: {
      getItem: async () => JSON.stringify({ language: 'zh' }),
      setItem: async () => undefined,
    },
    applyLocale: (value) => locales.push(value),
  });
  await settle();
  assert.equal(state.language(), 'zh');
  assert.deepEqual(locales, ['zh']);
});

test('an unknown or missing stored language falls back to system and keeps other preferences', async () => {
  const unknownLocales = [];
  const unknown = createSettings({
    storage: {
      getItem: async () => JSON.stringify({ theme: 'light', language: 'fr', defaultRate: '1.5' }),
      setItem: async () => undefined,
    },
    applyLocale: (value) => unknownLocales.push(value),
  });
  await settle();
  assert.equal(unknown.language(), 'system');
  assert.equal(unknown.theme(), 'light');
  assert.equal(unknown.defaultRate(), '1.5');
  assert.deepEqual(unknownLocales, ['system']);

  const missingLocales = [];
  const missing = createSettings({
    storage: {
      getItem: async () => JSON.stringify({ autoplayNext: false }),
      setItem: async () => undefined,
    },
    applyLocale: (value) => missingLocales.push(value),
  });
  await settle();
  assert.equal(missing.language(), 'system');
  assert.equal(missing.autoplayNext(), false);
  assert.deepEqual(missingLocales, ['system']);
});

test('reset restores the system language and applies locale', async () => {
  const locales = [];
  const writes = [];
  const state = createSettings({
    storage: {
      getItem: async () => JSON.stringify({ language: 'en', theme: 'dark' }),
      setItem: async (key, value) => writes.push({ key, value: JSON.parse(value) }),
    },
    applyLocale: (value) => locales.push(value),
  });
  await settle();
  assert.equal(state.language(), 'en');
  state.reset();
  await state.flush();
  assert.equal(state.language(), 'system');
  assert.equal(state.theme(), 'system');
  assert.equal(writes.at(-1).value.language, 'system');
  assert.deepEqual(locales, ['en', 'system']);
  assert.equal(state.isDefault(), true);
});

test('the default locale adapter follows the system with setLocale(null)', async () => {
  localeCalls.length = 0;
  const state = createSettings({
    storage: {
      getItem: async () => null,
      setItem: async () => undefined,
    },
  });
  await settle();
  state.setLanguage('en');
  await state.flush();
  state.reset();
  await state.flush();
  assert.deepEqual(localeCalls, [null, 'en', null]);
});
