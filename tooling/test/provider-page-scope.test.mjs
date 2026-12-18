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
    let depth = 0;
    const pending = new Set();
    let scheduled = false;
    const schedule = (run) => {
      pending.add(run);
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        const queued = [...pending];
        pending.clear();
        for (const run of queued) run();
      });
    };
    export const batch = (run) => {
      depth++;
      try {
        run();
      } finally {
        depth--;
        if (!depth) schedule(() => {});
      }
    };
    export const cleanup = () => {};
    export const lifecycle = () => 'active';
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
        for (const run of [...subscribers]) schedule(run);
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

const { createCategory } = await import('../../packages/app/src/category.ts');
const { signal } = await import(nshURL);

const settle = async () => {
  for (let pass = 0; pass < 12; pass++) await Promise.resolve();
};

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
};

const defaultItems = (provider, offset) =>
  provider === 'hongguo' ? [String(offset + 1)] : [`${provider}-${offset}`];
const page = (provider, offset = 0, items = defaultItems(provider, offset)) => ({
  provider_id: provider,
  items: items.map((id) => ({
    provider_id: provider,
    series_id: id,
    title: id,
    cover: '',
    intro: '',
  })),
  filters: [
    {
      type: 'genre',
      options: [
        { id: 'short_play', label: '短剧' },
        { id: 'comic_series', label: '漫剧' },
      ],
    },
  ],
  has_more: false,
  session_id: `${provider}-session`,
  next_offset: offset,
});

function scope() {
  const selected = signal('hongguo');
  let syncProvider = () => {};
  const provider = {
    get value() {
      return selected();
    },
    set value(next) {
      selected.set(next);
      syncProvider();
    },
  };
  const requests = [];
  const request = (path, signal) => {
    const call = deferred();
    requests.push({ path, signal, ...call });
    return call.promise;
  };
  const value = createCategory(
    request,
    () => true,
    () => provider.value,
    (sync) => {
      syncProvider = sync;
    },
  );
  return { value, provider, requests };
}

test('switching source aborts and rejects a late page from the previous source', async () => {
  const { value, provider, requests } = scope();
  await settle();
  assert.equal(requests.length, 1);
  assert.match(requests[0].path, /provider_id=hongguo|^\/api\/v1\/category\?genre=/);
  assert.equal(requests[0].path.includes('provider_id='), false);

  provider.value = 'xifan';
  await settle();
  assert.equal(value.provider(), 'xifan');
  assert.equal(requests[0].signal.aborted, true);
  assert.equal(requests.length, 2);
  assert.ok(requests[1].path.includes('provider_id=xifan'));

  requests[0].resolve(page('hongguo', 0));
  await settle();
  assert.equal(value.data(), undefined);

  requests[1].resolve(page('xifan', 0));
  await settle();
  assert.deepEqual(
    value.data().items.map((item) => [item.provider_id, item.series_id]),
    [['xifan', 'xifan-0']],
  );
});

test('each source keeps its own selection and page, and never sends it to the other', async () => {
  const { value, provider, requests } = scope();
  requests[0].resolve(page('hongguo', 0));
  await settle();
  value.change('genre', 'comic_series');
  await settle();
  assert.equal(requests.length, 2);
  assert.match(requests[1].path, /genre=comic_series/);
  requests[1].resolve(page('hongguo', 0, ['5']));
  await settle();
  assert.equal(value.selection().genre, 'comic_series');
  assert.equal(value.data().items[0].series_id, '5');

  provider.value = 'xifan';
  await settle();
  assert.equal(value.selection().genre, '');
  assert.equal(value.data(), undefined);
  assert.ok(requests[2].path.includes('provider_id=xifan'));
  assert.doesNotMatch(requests[2].path, /genre=comic_series/);
  requests[2].resolve(page('xifan', 0));
  await settle();

  provider.value = 'hongguo';
  await settle();
  assert.equal(value.selection().genre, 'comic_series');
  assert.equal(value.data().items[0].series_id, '5');
  assert.equal(requests.length, 3, 'returning to a committed source does not refetch');
});
