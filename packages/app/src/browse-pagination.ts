import { cleanup, signal } from 'nsh';

export type BrowsePage = {
  items: readonly unknown[];
  has_more: boolean;
  next_offset: number;
};

export type BrowseCursorSource = {
  data: () => BrowsePage | undefined;
  key: () => string;
  stale: () => boolean;
  loading: () => boolean;
  error: () => string;
  loadMore: () => Promise<void>;
  retry: () => Promise<void>;
};

/** An accepted continuation, fenced to the original query and request revision. */
export type BrowseCursorRequest = {
  key: string;
  revision: number;
  done: Promise<void>;
};

/** One continuation owner over an existing resource; target bindings own all input and feedback. */
export function createBrowseCursor(source: BrowseCursorSource, active: () => boolean) {
  const busy = signal(false);
  const manualCursor = signal<BrowsePage | undefined>(undefined);
  let run = 0;
  let disposed = false;
  const page = () => (!disposed && active() && !source.stale() ? source.data() : undefined);
  const hasMore = () => page()?.has_more === true;
  const requiresExplicitRequest = () => {
    const current = page();
    return !!current?.has_more && (current.items.length === 0 || current === manualCursor());
  };
  const request = (explicit: boolean): BrowseCursorRequest | undefined => {
    const startingPage = page();
    if (!startingPage?.has_more || source.loading() || busy()) return;
    if (!explicit && (source.error() || requiresExplicitRequest())) return;
    const revision = ++run;
    const key = source.key();
    const owns = () =>
      !disposed && revision === run && active() && source.key() === key && !source.stale();
    busy.set(true);
    const done = (async () => {
      try {
        await (explicit && source.error() ? source.retry() : source.loadMore());
        // A sparse answer can advance the cursor without adding an item. Continue at most twice
        // more, then require an explicit request rather than silently walking an unbounded chain.
        for (let remaining = 2; owns() && remaining > 0 && !source.error(); remaining--) {
          const next = page();
          if (
            !next?.has_more
            || next.items.length !== startingPage.items.length
            || next.next_offset <= startingPage.next_offset
          ) {
            break;
          }
          await source.loadMore();
        }
        const next = page();
        if (
          owns()
          && !source.error()
          && next?.has_more
          && next.items.length === startingPage.items.length
        ) {
          manualCursor.set(next);
        }
      } finally {
        if (!disposed && revision === run) busy.set(false);
      }
    })();
    return { key, revision, done };
  };
  cleanup(() => {
    disposed = true;
    run++;
    busy.set(false);
  });
  return {
    page,
    key: () => source.key(),
    revision: () => run,
    hasMore,
    error: () => source.error(),
    busy: () => busy(),
    requiresExplicitRequest,
    append: () => request(false),
    retry: () => request(true),
  };
}

export type BrowseCursor = ReturnType<typeof createBrowseCursor>;
