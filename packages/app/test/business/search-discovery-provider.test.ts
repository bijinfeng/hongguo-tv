import { expect, test } from 'nsh/test';
import { createSearchPageModel } from '../../src/pages/search/model';
import type { Store } from '../../src/store';

export function registerSearchDiscoveryProviderTests() {
  const provider = (id: string, display_name = id, suggestions = true) => ({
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

  function fixture(providers: ReturnType<typeof provider>[], scope: string) {
    const store = {
      providers: () => providers,
      searchScope: () => scope,
      discoveryData: () => ({ boards: [], guesses }),
      recent: { items: () => [] },
      query: () => '',
      catalog: () => undefined,
      loadingMore: () => false,
      activePage: () => false,
      focusSearchInput: () => {},
      results: { state: () => 'idle', loading: () => false },
    } as unknown as Store;
    return createSearchPageModel(store);
  }

  test('query-free guesses are neutral in all mode and never leak into another source', () => {
    const providers = [provider('hongguo', '红果'), provider('xifan', '西饭')];
    expect(fixture(providers, 'all').suggestions()).toEqual([]);
    expect(
      fixture(providers, 'hongguo')
        .suggestions()
        .map((item) => item.title),
    ).toEqual(['合成推荐', '合成推荐二']);
    expect(fixture(providers, 'xifan').suggestions()).toEqual([]);
  });

  test('a single built-in source keeps its existing discoveries and guesses', () => {
    const model = fixture([provider('hongguo', '红果')], 'all');
    expect(model.suggestions().map((item) => item.title)).toEqual(['合成推荐', '合成推荐二']);
  });

  test('a disabled source and a source without suggestions cannot contribute guesses', () => {
    const disabled = { ...provider('xifan'), enabled: false };
    expect(
      fixture([provider('hongguo'), disabled], 'all')
        .suggestions()
        .map((item) => item.title),
    ).toEqual(['合成推荐', '合成推荐二']);
    expect(
      fixture([provider('hongguo'), provider('xifan', '西饭', false)], 'xifan').suggestions(),
    ).toEqual([]);
  });
}
