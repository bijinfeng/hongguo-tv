import { cleanup, effect, type ViewRef } from 'nsh';

import type { Store } from '../../store';

/**
 * Search's page-local projection and focus bridge. Query, suggestions, recent terms, results and
 * cursor ownership stay in Store; this object only derives the view and records the result lane's
 * imperative refs while its target page is mounted.
 */
export function createSearchPageModel(store: Store) {
  const discoveries = () => {
    const seen = new Set<string>();
    return (store.discoveryData()?.boards ?? [])
      .flatMap((board) => board.items)
      .filter((item) => {
        if (!item.series_id || seen.has(item.series_id)) return false;
        seen.add(item.series_id);
        return true;
      });
  };
  const discoveryFamily = (id: string) =>
    (store.discoveryData()?.boards ?? []).find((board) =>
      board.items.some((item) => item.series_id === id),
    )?.id;
  const suggestions = () => {
    const seen = new Set(store.recent.items());
    return (store.discoveryData()?.guesses ?? []).filter((item) => {
      const query = item.query || item.title;
      if (!query || seen.has(query)) return false;
      seen.add(query);
      return true;
    });
  };
  const items = () => (store.query() ? (store.catalog()?.items ?? []) : discoveries());
  const discoveryTitle = () => {
    if (!discoveries().length) return '试试这些';
    const short = discoveries().some((item) => discoveryFamily(item.series_id) === 'short');
    const comic = discoveries().some((item) => discoveryFamily(item.series_id) === 'comic');
    return short && comic ? '热门短剧与漫剧' : comic ? '热门漫剧' : '热门短剧';
  };
  let more: ViewRef | undefined;
  let captureGrid: (() => void) | undefined;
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
      store.activePage('search') &&
      store.results.state() === 'ready' &&
      store.catalog()?.has_more === false &&
      !store.moreError()
    )
      store.focusSearchInput();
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
    store.results.loading()
      ? '这些还是上一个关键词的结果，新结果正在加载。'
      : '这些还是上一个关键词的结果。';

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
    setCaptureGrid(capture: (() => void) | undefined) {
      captureGrid = capture;
    },
    captureGrid: () => captureGrid?.(),
  };
}

export type SearchPageModel = ReturnType<typeof createSearchPageModel>;
