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
    let observing;
    export const batch = (run) => run();
    export const cleanup = () => {};
    export const signal = (initial) => {
      let value = initial;
      const subscribers = new Set();
      const read = () => {
        if (observing) subscribers.add(observing);
        return value;
      };
      read.set = (next) => {
        if (Object.is(value, next)) return;
        value = next;
        for (const run of [...subscribers]) run();
      };
      read.update = (change) => read.set(change(value));
      return read;
    };
    export const effect = (run) => {
      const node = () => {
        const previous = observing;
        observing = node;
        try { run(); } finally { observing = previous; }
      };
      node();
      return () => {};
    };
  `);

const clientURL =
  'data:text/javascript,' +
  encodeURIComponent(`
    export const harness = {
      aggregate: undefined,
      continuation: undefined,
      calls: [],
    };
    export class CoreError extends Error {
      constructor(message, code, status) {
        super(message);
        this.name = 'CoreError';
        this.code = code;
        this.status = status;
      }
    }
    export const aggregateSearch = (query, providers, signal) => {
      harness.calls.push({ kind: 'aggregate', query, providers });
      return harness.aggregate(query, providers, signal);
    };
    export const continueAggregateSearch = (query, provider, cursor, signal) => {
      harness.calls.push({ kind: 'continuation', query, provider, cursor });
      return harness.continuation(query, provider, cursor, signal);
    };
  `);

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'nsh') return { url: nshURL, shortCircuit: true };
    if (specifier === '@hongguo/core-client') return { url: clientURL, shortCircuit: true };
    if (
      specifier.startsWith('.') &&
      !specifier.endsWith('.ts') &&
      context.parentURL?.includes('/packages/app/src/')
    )
      return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});

const { createProviderSearch } = await import('../../packages/app/src/search-catalog.ts');
const { harness } = await import(clientURL);

const settle = async () => {
  for (let pass = 0; pass < 12; pass++) await Promise.resolve();
};

const descriptor = (id, display_name = id === 'hongguo' ? '红果' : id) => ({
  provider_id: id,
  display_name,
  protocol_version: 1,
  enabled: true,
  trust: 'builtin',
  publisher: 'host',
  version: '1.0.0',
  capabilities: {
    detail: true,
    episodes: true,
    playback_resolve: true,
    search: true,
    browse: true,
    suggestions: true,
    seasons: true,
    rankings: true,
    calendar: true,
    account: false,
    share_resolve: false,
  },
  routes: [{ route_id: `${id}.app`, kind: 'app', priority: 1, enabled: true }],
});

const drama = (provider, id, title = id) => ({
  ...(provider ? { provider_id: provider } : {}),
  series_id: id,
  title,
  cover: '',
  intro: '',
});

const group = (provider, { items = [], hasMore = false, cursor, state = 'ok', error } = {}) => ({
  provider_id: provider,
  display_name: provider === 'hongguo' ? '红果' : provider,
  items,
  has_more: hasMore,
  ...(cursor ? { next_cursor: cursor } : {}),
  state,
  ...(error ? { error } : {}),
});

const aggregate = (groups, state = 'ok') => ({ groups, state });

function search({
  query = 'alpha',
  providers = [descriptor('hongguo'), descriptor('xifan')],
} = {}) {
  const term = { value: query };
  const ready = { value: 'ready' };
  const request = async (path) => {
    harness.calls.push({ kind: 'legacy', path });
    return {
      provider_id: 'hongguo',
      items: [drama(undefined, '1')],
      has_more: false,
      next_offset: 0,
      source: 'app',
    };
  };
  const value = createProviderSearch({
    request,
    query: () => term.value,
    providers: () => providers,
    registryState: () => ready.value,
  });
  return { value, term, ready };
}

test('grouped search keeps identical native IDs apart and deduplicates only inside a group', async () => {
  harness.calls.length = 0;
  harness.aggregate = async () =>
    aggregate([
      group('hongguo', {
        items: [
          drama('hongguo', '7', '同名'),
          drama(undefined, '7', '同名'),
          drama('hongguo', '8'),
        ],
      }),
      group('xifan', { items: [drama('xifan', '7', '同名'), drama('wrong', '9')] }),
    ]);
  harness.continuation = undefined;
  const { value } = search();
  await settle();
  assert.equal(value.mode(), 'aggregate');
  assert.deepEqual(
    value.groups().map((item) => [item.providerId, item.items.map((work) => work.series_id)]),
    [
      ['hongguo', ['7', '8']],
      ['xifan', ['7']],
    ],
  );
  assert.deepEqual(harness.calls, [{ kind: 'aggregate', query: 'alpha', providers: 'all' }]);
});

test('partial and total failures stay visible as source states instead of empty success', async () => {
  harness.calls.length = 0;
  harness.aggregate = async () =>
    aggregate(
      [
        group('hongguo', { items: [drama('hongguo', '1')] }),
        group('xifan', {
          state: 'failed',
          error: { code: 'UPSTREAM_TIMEOUT', message: '西饭超时', retryable: true },
        }),
      ],
      'partial',
    );
  const partial = search();
  await settle();
  assert.equal(partial.value.allFailed(), false);
  assert.deepEqual(
    partial.value.groups().map((item) => [item.providerId, item.state, item.error]),
    [
      ['hongguo', 'ok', undefined],
      ['xifan', 'failed', '搜索失败'],
    ],
  );

  harness.aggregate = async () =>
    aggregate(
      [
        group('hongguo', { state: 'failed', error: { message: '红果失败' } }),
        group('xifan', { state: 'failed', error: { message: '西饭失败' } }),
      ],
      'failed',
    );
  const failed = search();
  await settle();
  assert.equal(failed.value.allFailed(), true);

  harness.aggregate = async () =>
    aggregate([
      group('hongguo', { state: 'unsupported', error: { message: '不支持搜索' } }),
      group('xifan', { state: 'failed', error: { message: '西饭失败' } }),
    ]);
  const unsupported = search();
  await settle();
  assert.equal(unsupported.value.allFailed(), true);
  assert.equal(unsupported.value.groups()[0].state, 'unsupported');
});

test('a group continuation uses only that source cursor and leaves the other group intact', async () => {
  harness.calls.length = 0;
  harness.aggregate = async () =>
    aggregate([
      group('hongguo', { items: [drama('hongguo', '1')], hasMore: true, cursor: 'hongguo-next' }),
      group('xifan', { items: [drama('xifan', '2')], hasMore: true, cursor: 'xifan-next' }),
    ]);
  harness.continuation = async (query, provider, _cursor) =>
    group(provider, {
      items: [drama(provider, provider === 'hongguo' ? '3' : '4')],
      hasMore: true,
      cursor: 'fresh',
    });
  const { value } = search();
  await settle();
  const xifanBefore = value.groups().find((item) => item.providerId === 'xifan');
  await value.loadGroupPage('hongguo');
  await settle();
  assert.deepEqual(harness.calls.at(-1), {
    kind: 'continuation',
    query: 'alpha',
    provider: 'hongguo',
    cursor: 'hongguo-next',
  });
  const hongguo = value.groups().find((item) => item.providerId === 'hongguo');
  const xifan = value.groups().find((item) => item.providerId === 'xifan');
  assert.deepEqual(
    hongguo.items.map((item) => item.series_id),
    ['1', '3'],
  );
  assert.equal(hongguo.cursor, 'fresh');
  assert.deepEqual(xifan, xifanBefore);
});

test('retrying a failed source requests only that source and preserves the successful group', async () => {
  harness.calls.length = 0;
  harness.aggregate = async (query, providers) => {
    if (Array.isArray(providers))
      return aggregate([group('xifan', { items: [drama('xifan', '42')] })]);
    return aggregate(
      [
        group('hongguo', { items: [drama('hongguo', '1')] }),
        group('xifan', { state: 'failed', error: { message: '暂时失败' } }),
      ],
      'partial',
    );
  };
  const { value } = search();
  await settle();
  const hongguo = value.groups().find((item) => item.providerId === 'hongguo');
  value.retryGroup('xifan');
  await settle();
  assert.deepEqual(harness.calls.at(-1), {
    kind: 'aggregate',
    query: 'alpha',
    providers: ['xifan'],
  });
  assert.deepEqual(
    value.groups().find((item) => item.providerId === 'hongguo'),
    hongguo,
  );
  assert.deepEqual(
    value
      .groups()
      .find((item) => item.providerId === 'xifan')
      .items.map((item) => item.series_id),
    ['42'],
  );
});

test('one searchable source keeps the legacy flat request and its compatibility fields', async () => {
  harness.calls.length = 0;
  harness.aggregate = async () => {
    throw new Error('aggregate must not run for one source');
  };
  const { value } = search({ providers: [descriptor('hongguo')] });
  await settle();
  assert.equal(value.mode(), 'legacy');
  assert.equal(value.grouped(), false);
  assert.equal(harness.calls.length, 1);
  assert.equal(harness.calls[0].kind, 'legacy');
  assert.match(harness.calls[0].path, /^\/api\/v1\/search\?q=alpha&source=app$/);
  assert.deepEqual(
    value.catalog().items.map((item) => item.series_id),
    ['1'],
  );
});
