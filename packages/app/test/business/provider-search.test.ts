import { expect, test } from 'nsh/test';
import {
  type captureRequest,
  configureTransport,
  type ProviderDescriptor,
} from '../../../core-client/src/index';
import { createProviderSearch } from '../../src/search-catalog';
import { settle, withLocale } from './support';

export function registerProviderSearchTests() {
  type Group = {
    provider_id: string;
    display_name: string;
    items: unknown[];
    has_more: boolean;
    next_cursor?: string;
    state: 'ok' | 'failed' | 'unsupported';
    error?: { code?: string; message: string; retryable?: boolean };
  };
  type Aggregate = { groups: Group[]; state: 'ok' | 'partial' | 'failed' };
  type Call =
    | { kind: 'aggregate'; query: string; providers: 'all' | string[] }
    | { kind: 'continuation'; query: string; provider: string; cursor: string }
    | { kind: 'legacy'; path: string };

  const calls: Call[] = [];
  let aggregateHandler: (
    query: string,
    providers: 'all' | string[],
    signal?: AbortSignal,
  ) => Promise<Aggregate> = async () => aggregate([]);
  let continuationHandler: (
    query: string,
    provider: string,
    cursor: string,
    signal?: AbortSignal,
  ) => Promise<Group> = async () => group('hongguo');

  const transport = {
    mediaOrigin: 'http://127.0.0.1:8765',
    async request(path: string, abort?: AbortSignal) {
      const url = new URL(path, 'http://synthetic');
      if (url.pathname === '/api/v1/search/aggregate') {
        const query = url.searchParams.get('q') ?? '';
        const selection = url.searchParams.get('providers') ?? '';
        const providers = selection === 'all'
          ? 'all' as const
          : selection.split(',').filter(Boolean);
        calls.push({ kind: 'aggregate', query, providers });
        return aggregateHandler(query, providers, abort);
      }
      if (url.pathname === '/api/v1/search/aggregate/continue') {
        const query = url.searchParams.get('q') ?? '';
        const provider = url.searchParams.get('provider_id') ?? '';
        const cursor = url.searchParams.get('cursor') ?? '';
        calls.push({ kind: 'continuation', query, provider, cursor });
        return continuationHandler(query, provider, cursor, abort);
      }
      throw new Error(`Unexpected aggregate request: ${path}`);
    },
  };
  const useTransport = () => configureTransport(transport);

  const descriptor = (
    id: string,
    display_name = id === 'hongguo' ? '红果' : id,
  ): ProviderDescriptor => ({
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

  const drama = (provider: string | undefined, id: string, title = id) => ({
    ...(provider ? { provider_id: provider } : {}),
    series_id: id,
    title,
    cover: '',
    intro: '',
  });

  const group = (
    provider: string,
    options: {
      items?: unknown[];
      hasMore?: boolean;
      cursor?: string;
      state?: Group['state'];
      error?: Group['error'];
    } = {},
  ): Group => ({
    provider_id: provider,
    display_name: provider === 'hongguo' ? '红果' : provider,
    items: options.items ?? [],
    has_more: options.hasMore ?? false,
    ...(options.cursor ? { next_cursor: options.cursor } : {}),
    state: options.state ?? 'ok',
    ...(options.error ? { error: options.error } : {}),
  });

  const aggregate = (groups: Group[], state: Aggregate['state'] = 'ok'): Aggregate => ({
    groups,
    state,
  });

  function search(options: {
    query?: string;
    providers?: ProviderDescriptor[];
  } = {}) {
    const term = { value: options.query ?? 'alpha' };
    const ready = { value: 'ready' as const };
    const request = (async (path: string) => {
      calls.push({ kind: 'legacy', path });
      return {
        provider_id: 'hongguo',
        items: [drama(undefined, '1')],
        has_more: false,
        next_offset: 0,
        source: 'app',
      };
    }) as unknown as ReturnType<typeof captureRequest>;
    const value = createProviderSearch({
      request,
      query: () => term.value,
      providers: () => options.providers ?? [descriptor('hongguo'), descriptor('xifan')],
      registryState: () => ready.value,
    });
    return { value, term, ready };
  }

  test('grouped search keeps identical native IDs apart and deduplicates only inside a group', async () => {
    useTransport();
    calls.length = 0;
    aggregateHandler = async () =>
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
    continuationHandler = async () => group('hongguo');
    const { value } = search();
    await settle();
    expect(value.mode()).toBe('aggregate');
    expect(
      value.groups().map((item) => [item.providerId, item.items.map((work) => work.series_id)]),
    ).toEqual([
      ['hongguo', ['7', '8']],
      ['xifan', ['7']],
    ]);
    expect(calls).toEqual([{ kind: 'aggregate', query: 'alpha', providers: 'all' }]);
  });

  test('partial and total failures stay visible as source states instead of empty success', () =>
    withLocale('zh', async () => {
      useTransport();
      calls.length = 0;
      aggregateHandler = async () =>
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
      expect(partial.value.allFailed()).toBe(false);
      expect(
        partial.value.groups().map((item) => [item.providerId, item.state, item.error]),
      ).toEqual([
        ['hongguo', 'ok', undefined],
        ['xifan', 'failed', '搜索失败'],
      ]);

      aggregateHandler = async () =>
        aggregate(
          [
            group('hongguo', { state: 'failed', error: { message: '红果失败' } }),
            group('xifan', { state: 'failed', error: { message: '西饭失败' } }),
          ],
          'failed',
        );
      const failed = search();
      await settle();
      expect(failed.value.allFailed()).toBe(true);

      aggregateHandler = async () =>
        aggregate([
          group('hongguo', { state: 'unsupported', error: { message: '不支持搜索' } }),
          group('xifan', { state: 'failed', error: { message: '西饭失败' } }),
        ]);
      const unsupported = search();
      await settle();
      expect(unsupported.value.allFailed()).toBe(true);
      expect(unsupported.value.groups()[0].state).toBe('unsupported');
    }));

  test('a group continuation uses only that source cursor and leaves the other group intact', async () => {
    useTransport();
    calls.length = 0;
    aggregateHandler = async () =>
      aggregate([
        group('hongguo', {
          items: [drama('hongguo', '1')],
          hasMore: true,
          cursor: 'hongguo-next',
        }),
        group('xifan', {
          items: [drama('xifan', '2')],
          hasMore: true,
          cursor: 'xifan-next',
        }),
      ]);
    continuationHandler = async (_query, provider) =>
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
    expect(calls.at(-1)).toEqual({
      kind: 'continuation',
      query: 'alpha',
      provider: 'hongguo',
      cursor: 'hongguo-next',
    });
    const hongguo = value.groups().find((item) => item.providerId === 'hongguo');
    const xifan = value.groups().find((item) => item.providerId === 'xifan');
    expect(hongguo?.items.map((item) => item.series_id)).toEqual(['1', '3']);
    expect(hongguo?.cursor).toBe('fresh');
    expect(xifan).toEqual(xifanBefore);
  });

  test('retrying a failed source requests only that source and preserves the successful group', async () => {
    useTransport();
    calls.length = 0;
    aggregateHandler = async (_query, providers) => {
      if (Array.isArray(providers)) {
        return aggregate([group('xifan', { items: [drama('xifan', '42')] })]);
      }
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
    expect(calls.at(-1)).toEqual({
      kind: 'aggregate',
      query: 'alpha',
      providers: ['xifan'],
    });
    expect(value.groups().find((item) => item.providerId === 'hongguo')).toEqual(hongguo);
    expect(
      value
        .groups()
        .find((item) => item.providerId === 'xifan')
        ?.items.map((item) => item.series_id),
    ).toEqual(['42']);
  });

  test('one searchable source keeps the legacy flat request and its compatibility fields', async () => {
    useTransport();
    calls.length = 0;
    aggregateHandler = async () => {
      throw new Error('aggregate must not run for one source');
    };
    const { value } = search({ providers: [descriptor('hongguo')] });
    await settle();
    expect(value.mode()).toBe('legacy');
    expect(value.grouped()).toBe(false);
    expect(calls.length).toBe(1);
    expect(calls[0].kind).toBe('legacy');
    if (calls[0].kind === 'legacy') {
      expect(calls[0].path).toMatch(/^\/api\/v1\/search\?q=alpha&source=app$/);
    }
    expect(value.catalog()?.items.map((item) => item.series_id)).toEqual(['1']);
  });
}
