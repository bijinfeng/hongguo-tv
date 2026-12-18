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

const nshURL =
  'data:text/javascript,' +
  encodeURIComponent(`
    export const cleanup = () => {};
    export const computed = (fn) => fn;
    export const effect = () => () => {};
  `);

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'nsh') return { url: nshURL, shortCircuit: true };
    if (
      specifier.startsWith('.') &&
      !specifier.endsWith('.ts') &&
      context.parentURL?.includes('/packages/app/src/')
    )
      return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});

const { createSearchPageModel } = await import('../../packages/app/src/pages/search/model.ts');

const provider = (id, display_name = id, suggestions = true) => ({
  provider_id: id,
  display_name,
  enabled: true,
  capabilities: { search: true, suggestions },
  routes: [{ route_id: `${id}.app`, enabled: true }],
});

const guesses = [
  {
    provider_id: 'hongguo',
    series_id: '',
    title: '合成推荐',
    cover: '',
    intro: '',
    query: '合成推荐',
  },
  {
    provider_id: 'hongguo',
    series_id: '1',
    title: '合成推荐二',
    cover: '',
    intro: '',
  },
];

function fixture(providers, scope) {
  return createSearchPageModel({
    providers: () => providers,
    searchScope: () => scope,
    discoveryData: () => ({ boards: [], guesses }),
    recent: { items: () => [] },
  });
}

test('query-free guesses are neutral in all mode and never leak into another source', () => {
  const providers = [provider('hongguo', '红果'), provider('xifan', '西饭')];
  assert.deepEqual(fixture(providers, 'all').suggestions(), []);
  assert.deepEqual(
    fixture(providers, 'hongguo')
      .suggestions()
      .map((item) => item.title),
    ['合成推荐', '合成推荐二'],
  );
  assert.deepEqual(fixture(providers, 'xifan').suggestions(), []);
});

test('a single built-in source keeps its existing discoveries and guesses', () => {
  const model = fixture([provider('hongguo', '红果')], 'all');
  assert.deepEqual(
    model.suggestions().map((item) => item.title),
    ['合成推荐', '合成推荐二'],
  );
});

test('a disabled source and a source without suggestions cannot contribute guesses', () => {
  const disabled = { ...provider('xifan'), enabled: false };
  assert.deepEqual(
    fixture([provider('hongguo'), disabled], 'all')
      .suggestions()
      .map((item) => item.title),
    ['合成推荐', '合成推荐二'],
  );
  assert.deepEqual(
    fixture([provider('hongguo'), provider('xifan', '西饭', false)], 'xifan').suggestions(),
    [],
  );
});
