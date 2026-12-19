import { cleanup, computed, effect, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';

import type { Store } from '../../store';
import { dramaIdentity } from '../../content-identity';

/**
 * Search's page-local projection and focus bridge. Query, suggestions, recent terms, results and
 * cursor ownership stay in Store; this object only derives the view and records the result lane's
 * imperative refs while its target page is mounted.
 */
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
  let more: ViewRef | undefined;
  const captures = new Map<string, () => void>();
  let moreFrame = 0;
  let moreIntent: { query: string; owns: () => boolean } | undefined;
  effect(() => {
    // A pending append takes the button's focus away; once the page lands, the intent set on the
    // press decides whether the reader keeps paging or is done. A newer query or a newer input
    // epoch drops it, so a late page never pulls the reader back.
    if (store.loadingMore()) return;
    const intent = moreIntent;
    moreIntent = undefined;
    if (!intent) return;
    cancelAnimationFrame(moreFrame);
    moreFrame = requestAnimationFrame(() => {
      if (!store.activePage('search') || intent.query !== store.query() || !intent.owns()) return;
      if (store.catalog()?.has_more) more?.focus();
      else store.focusSearchInput();
    });
  });
  cleanup(() => cancelAnimationFrame(moreFrame));

  // The page opens search, so a terminal page hands focus back to the field.
  const terminalFocus = () => {
    if (
      store.activePage('search')
      && store.results.state() === 'ready'
      && store.catalog()?.has_more === false
      && !store.moreError()
    ) {
      store.focusSearchInput();
    }
  };
  const append = () => {
    moreIntent = { query: store.query(), owns: store.focusGuard() };
    void store.loadMore();
  };
  const rememberMore = () =>
    store.rememberSource(() => {
      if (store.activePage('search')) more?.focus();
    });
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
    append,
    terminalFocus,
    rememberMore,
    setMoreRef(ref: ViewRef | undefined) {
      more = ref;
    },
    setCaptureGrid(capture: (() => void) | undefined, owner = 'single') {
      if (capture) captures.set(owner, capture);
      else captures.delete(owner);
    },
    setProviderCapture(provider: string, capture: (() => void) | undefined) {
      if (capture) captures.set(`provider:${provider}`, capture);
      else captures.delete(`provider:${provider}`);
    },
    captureGrid: () => {
      for (const capture of captures.values()) capture();
    },
  };
}

export type SearchPageModel = ReturnType<typeof createSearchPageModel>;
