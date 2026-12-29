import { computed } from 'nsh';
import { t } from 'nsh/i18n';

import type { Store } from '../../store';
import { dramaIdentity } from '../../content-identity';

/** Read-only search projection. Requests, committed query, recent terms and cursors stay in Store;
 * each target owns its result lane, capture refs and paging return focus. */
export function createSearchPageModel(store: Store) {
  const discoveries = computed(() => {
    const seen = new Set<string>();
    return (store.discoveryData()?.boards ?? [])
      .flatMap((board) => board.items)
      .filter((item) => {
        const identity = dramaIdentity(item);
        if (!item.series_id || seen.has(identity)) return false;
        seen.add(identity);
        return true;
      });
  });
  const discoveryFamily = (id: string) =>
    (store.discoveryData()?.boards ?? []).find((board) =>
      board.items.some((item) => dramaIdentity(item) === id)
    )?.id;
  const suggestions = computed(() => {
    const searchable = store
      .providers()
      .filter(
        (provider) =>
          provider.enabled
          && provider.capabilities.search
          && provider.routes.some((route) => route.enabled),
      );
    const selected = searchable.length <= 1
      ? searchable[0]
      : searchable.find((provider) => provider.provider_id === store.searchScope());
    // Query-free guesses come from the built-in discovery snapshot, not from every source.
    // Showing them under another source would misattribute them; "all" must stay neutral.
    if (
      (searchable.length > 1 && store.searchScope() === 'all')
      || selected?.provider_id !== 'hongguo'
    ) {
      return [];
    }
    const seen = new Set(store.recent.items());
    return (store.discoveryData()?.guesses ?? []).filter((item) => {
      const query = item.query || item.title;
      if (!query || seen.has(query)) return false;
      seen.add(query);
      return true;
    });
  });
  const items = () => (store.query() ? (store.catalog()?.items ?? []) : discoveries());
  const discoveryTitle = () => {
    if (!discoveries().length) return t('search.discovery.title');
    const short = discoveries().some((item) => discoveryFamily(dramaIdentity(item)) === 'short');
    const comic = discoveries().some((item) => discoveryFamily(dramaIdentity(item)) === 'comic');
    return short && comic
      ? t('search.discovery.titleMixed')
      : comic
      ? t('search.discovery.titleComic')
      : t('search.discovery.titleShort');
  };
  const pending = () => !!store.query() && store.results.loading() && !store.resultsStale();
  const staleMessage = () =>
    store.results.loading() ? t('search.stale.loading') : t('search.stale');

  return {
    discoveries,
    discoveryFamily,
    suggestions,
    items,
    discoveryTitle,
    pending,
    staleMessage,
  };
}

export type SearchPageModel = ReturnType<typeof createSearchPageModel>;
