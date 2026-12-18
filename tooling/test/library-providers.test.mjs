import assert from 'node:assert/strict';
import { i18nURL } from './i18n-mock.mjs';
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'nsh/i18n') return { url: i18nURL, shortCircuit: true };
    if (
      specifier.startsWith('./') &&
      !specifier.endsWith('.ts') &&
      context.parentURL?.includes('/packages/')
    )
      return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});
import { registerHooks } from 'node:module';
import test from 'node:test';

registerHooks({
  resolve(specifier, context, next) {
    if (
      specifier.startsWith('.') &&
      !specifier.endsWith('.ts') &&
      context.parentURL?.includes('/packages/app/src/')
    )
      return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});

const { libraryProviderView } = await import('../../packages/app/src/library-providers.ts');

const names = { hongguo: '红果', xifan: '西饭' };
const name = (id) => names[id] ?? `未知来源 ${id}`;
const entry = (provider, series) => ({
  drama: {
    ...(provider ? { provider_id: provider } : {}),
    series_id: series,
    title: `合成${series}`,
    cover: '',
    intro: '',
  },
});

test('a single source keeps a plain label and no all-source choice', () => {
  const view = libraryProviderView([entry(undefined, '1'), entry('hongguo', '2')], 'all', name);
  assert.deepEqual(view.options, [{ value: 'hongguo', title: '红果' }]);
  assert.equal(view.value, 'hongguo');
  assert.equal(view.entries.length, 2);
  assert.equal(view.filtered, false);
  assert.equal(view.canClearAll, true);
});

test('multiple sources add all, keep identical native IDs distinct and filter exactly', () => {
  const entries = [
    entry('hongguo', '9007199254740993'),
    entry('xifan', '9007199254740993'),
    entry('hongguo', '2'),
  ];
  const all = libraryProviderView(entries, 'all', name);
  assert.deepEqual(all.options, [
    { value: 'all', title: '全部来源' },
    { value: 'hongguo', title: '红果' },
    { value: 'xifan', title: '西饭' },
  ]);
  assert.equal(all.entries.length, 3);
  assert.equal(all.filtered, false);
  assert.equal(all.canClearAll, true);

  const xifan = libraryProviderView(entries, 'xifan', name);
  assert.equal(xifan.value, 'xifan');
  assert.deepEqual(
    xifan.entries.map((item) => item.drama.provider_id),
    ['xifan'],
  );
  assert.equal(xifan.entries[0].drama.series_id, '9007199254740993');
  assert.equal(xifan.filtered, true);
  assert.equal(xifan.canClearAll, false);
});

test('a removed source keeps a readable fallback and stale selections return to all', () => {
  const entries = [entry('hongguo', '1'), entry('retired', 'abc')];
  const view = libraryProviderView(entries, 'retired', name);
  assert.equal(view.options.at(-1).title, '未知来源 retired');
  assert.equal(view.value, 'retired');
  assert.equal(view.entries[0].drama.provider_id, 'retired');

  const stale = libraryProviderView(entries, 'missing', name);
  assert.equal(stale.value, 'all');
  assert.equal(stale.entries.length, 2);
});

test('an empty library has no source choice and clear stays disabled by rows, not by filter', () => {
  const view = libraryProviderView([], 'xifan', name);
  assert.deepEqual(view.options, []);
  assert.equal(view.value, 'all');
  assert.deepEqual(view.entries, []);
  assert.equal(view.canClearAll, true);
});
