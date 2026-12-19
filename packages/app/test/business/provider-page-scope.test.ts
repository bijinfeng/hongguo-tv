import { signal } from 'nsh';
import { expect, test } from 'nsh/test';
import type { captureRequest } from '../../../core-client/src/index';
import { createCategory } from '../../src/category';
import { deferred, settle } from './support';

export function registerProviderPageScopeTests() {
  const defaultItems = (provider: string, offset: number) =>
    provider === 'hongguo' ? [String(offset + 1)] : [`${provider}-${offset}`];
  const page = (
    provider: string,
    offset = 0,
    items = defaultItems(provider, offset),
  ) => ({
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
      set value(next: string) {
        selected.set(next);
        syncProvider();
      },
    };
    const requests: ReturnType<typeof deferred<ReturnType<typeof page>>>[] & {
      path?: string;
      signal?: AbortSignal;
    }[] = [];
    const request = (path: string, abort?: AbortSignal) => {
      const call = deferred<ReturnType<typeof page>>();
      Object.assign(call, { path, signal: abort });
      requests.push(call as never);
      return call.promise;
    };
    const value = createCategory(
      request as unknown as ReturnType<typeof captureRequest>,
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
    expect(requests.length).toBe(1);
    expect(requests[0].path).toMatch(/provider_id=hongguo|^\/api\/v1\/category\?genre=/);
    expect(requests[0].path?.includes('provider_id=')).toBe(false);

    provider.value = 'xifan';
    await settle();
    expect(value.provider()).toBe('xifan');
    expect(requests[0].signal?.aborted).toBe(true);
    expect(requests.length).toBe(2);
    expect(requests[1].path?.includes('provider_id=xifan')).toBe(true);

    requests[0].resolve(page('hongguo', 0));
    await settle();
    expect(value.data()).toBeUndefined();

    requests[1].resolve(page('xifan', 0));
    await settle();
    expect(
      value.data()?.items.map((item) => [item.provider_id, item.series_id]),
    ).toEqual([['xifan', 'xifan-0']]);
  });

  test('each source keeps its own selection and page, and never sends it to the other', async () => {
    const { value, provider, requests } = scope();
    requests[0].resolve(page('hongguo', 0));
    await settle();
    value.change('genre', 'comic_series');
    await settle();
    expect(requests.length).toBe(2);
    expect(requests[1].path).toMatch(/genre=comic_series/);
    requests[1].resolve(page('hongguo', 0, ['5']));
    await settle();
    expect(value.selection().genre).toBe('comic_series');
    expect(value.data()?.items[0].series_id).toBe('5');

    provider.value = 'xifan';
    await settle();
    expect(value.selection().genre).toBe('');
    expect(value.data()).toBeUndefined();
    expect(requests[2].path?.includes('provider_id=xifan')).toBe(true);
    expect(requests[2].path).not.toMatch(/genre=comic_series/);
    requests[2].resolve(page('xifan', 0));
    await settle();

    provider.value = 'hongguo';
    await settle();
    expect(value.selection().genre).toBe('comic_series');
    expect(value.data()?.items[0].series_id).toBe('5');
    expect(requests.length).toBe(3);
  });
}
