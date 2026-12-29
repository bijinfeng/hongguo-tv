import { cleanup, effect, type ViewRef } from 'nsh';
import type { Route, Store } from '../store';
import { createSearchPageModel } from '../pages/search/model';

/** The mounted result lane owns its capture refs and paging return focus. */
export function createSearchPage(store: Store) {
  const page = createSearchPageModel(store);
  let more: ViewRef | undefined;
  const captures = new Map<string, () => void>();
  let moreFrame = 0;
  let disposed = false;
  let revision = 0;
  let previousQuery = store.query();
  let previousScope = store.searchScope();
  let previousRoute = store.nav.routes().at(-1);
  let previousActive = store.activePage('search');
  type MoreIntent = {
    query: string;
    scope: string;
    route: Route | undefined;
    revision: number;
    owns: () => boolean;
  };
  let moreIntent: MoreIntent | undefined;
  let moreReturn: MoreIntent | undefined;
  let focusedMore: MoreIntent | undefined;
  const stamp = (): MoreIntent => ({
    query: store.query(),
    scope: store.searchScope(),
    route: store.nav.routes().at(-1),
    revision,
    owns: store.focusGuard(),
  });
  const current = (intent: MoreIntent) =>
    !disposed
    && intent.revision === revision
    && store.activePage('search')
    && intent.route === store.nav.routes().at(-1)
    && intent.query === store.query()
    && intent.scope === store.searchScope()
    && !store.results.loading()
    && !store.resultsStale()
    && intent.owns();
  const terminal = () =>
    store.results.state() === 'ready'
    && store.catalog()?.has_more === false
    && !store.moreError();
  const clearReturn = () => {
    moreIntent = undefined;
    moreReturn = undefined;
    focusedMore = undefined;
    cancelAnimationFrame(moreFrame);
  };
  effect(() => {
    const query = store.query();
    const scope = store.searchScope();
    const route = store.nav.routes().at(-1);
    const active = store.activePage('search');
    const refreshing = store.results.loading() || store.resultsStale();
    const pending = store.loadingMore();
    // A refresh can keep the same query and source. It still replaces this continuation's owner,
    // just as leaving and returning to Search must not revive an old deferred focus request.
    if (
      refreshing
      || query !== previousQuery
      || scope !== previousScope
      || route !== previousRoute
      || active !== previousActive
    ) {
      revision++;
      clearReturn();
    }
    previousQuery = query;
    previousScope = scope;
    previousRoute = route;
    previousActive = active;
    if (pending) return;
    const intent = moreIntent;
    moreIntent = undefined;
    if (!intent || !current(intent)) return;
    moreReturn = intent;
    cancelAnimationFrame(moreFrame);
    moreFrame = requestAnimationFrame(() => {
      if (moreReturn !== intent || !current(intent)) return;
      moreReturn = undefined;
      if (store.catalog()?.has_more) more?.focus();
      else if (terminal()) {
        focusedMore = undefined;
        // Use the admitted semantic port; the target presentation still owns the input ref.
        store.focusSearchInput();
      }
    });
  });
  cleanup(() => {
    disposed = true;
    clearReturn();
    more = undefined;
    captures.clear();
  });

  // Native focused removal and the deferred append completion share the same ownership stamp,
  // so either can hand off once, but neither can focus a newer query or a disposed page.
  const terminalFocus = () => {
    const intent = moreIntent ?? moreReturn ?? focusedMore;
    if (!intent || !current(intent) || !terminal()) return;
    clearReturn();
    store.focusSearchInput();
  };
  const append = () => {
    if (
      disposed
      || !store.activePage('search')
      || store.results.state() !== 'ready'
      || store.resultsStale()
      || store.loadingMore()
      || !store.catalog()?.has_more
    ) {
      return;
    }
    moreIntent = stamp();
    void store.loadMore();
  };
  const rememberMore = () => {
    focusedMore = stamp();
    const query = store.query();
    const scope = store.searchScope();
    store.rememberSource(() => {
      if (
        !disposed
        && store.activePage('search')
        && query === store.query()
        && scope === store.searchScope()
      ) {
        more?.focus();
      }
    });
  };
  return {
    ...page,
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

export type SearchPageState = ReturnType<typeof createSearchPage>;
