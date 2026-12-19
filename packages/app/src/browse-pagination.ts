import { cleanup, type ScrollEvent, signal } from 'nsh';

type Page = { items: readonly unknown[]; has_more: boolean; next_offset: number };
type CursorSource = {
  data: () => Page | undefined;
  key: () => string;
  stale: () => boolean;
  loading: () => boolean;
  error: () => string;
  loadMore: () => Promise<void>;
  retry: () => Promise<void>;
};

/** Continuation presentation and triggers over the existing cursor owner. */
export function browsePagination(source: CursorSource, active: () => boolean) {
  const busy = signal(false);
  const waiting = signal(false);
  const actionPending = signal(false);
  const requestKey = signal('');
  const manualCursor = signal<Page | undefined>(undefined);
  let run = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;
  let lastCard: { key: string; restore: () => void } | undefined;
  const page = () => (active() && !source.stale() ? source.data() : undefined);
  const hasMore = () => page()?.has_more === true;
  const error = () => (hasMore() ? source.error() : '');
  const needsAction = () => {
    const current = page();
    return !!current?.has_more && (current.items.length === 0 || current === manualCursor());
  };
  const request = async (explicit: boolean) => {
    const startingPage = page();
    if (!startingPage?.has_more || source.loading() || busy()) return;
    if (!explicit && (error() || needsAction())) return;
    const revision = ++run;
    const key = source.key();
    const owns = () => revision === run && active() && source.key() === key && !source.stale();
    busy.set(true);
    requestKey.set(key);
    actionPending.set(explicit);
    timer = setTimeout(() => {
      if (owns()) waiting.set(true);
    }, 250);
    try {
      await (explicit && error() ? source.retry() : source.loadMore());
      // A sparse page can advance the cursor without adding a card. Try the next cursor
      // while the user is still here, with a manual continuation if several pages are sparse.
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
      clearTimeout(timer);
      waiting.set(false);
      busy.set(false);
      actionPending.set(false);
    }
  };
  cleanup(() => {
    run++;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
  });
  return {
    error,
    busy,
    waiting: () => page() && requestKey() === source.key() && waiting(),
    actionPending: () => page() && requestKey() === source.key() && actionPending(),
    needsAction,
    append: () => void request(false),
    onCardFocus(remaining: number, distance: number, restore: () => void) {
      if (!page()) return;
      lastCard = { key: source.key(), restore };
      if (remaining < distance) void request(false);
    },
    retry(ownsFocus: () => boolean) {
      const card = lastCard;
      return request(true).then(() => {
        if (
          !card
          || !ownsFocus()
          || !active()
          || card.key !== source.key()
          || source.error()
          || needsAction()
        ) {
          return;
        }
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          if (ownsFocus() && active() && card.key === source.key()) card.restore();
        });
      });
    },
  };
}

export type BrowsePagination = ReturnType<typeof browsePagination>;

/** Desktop Scroll reports metrics during a gesture and requests only after it settles. */
export function scrollPagination(paging: BrowsePagination) {
  let nearEnd = false;
  let viewportHeight = 0;
  let contentHeight = 0;
  const fillViewport = () => {
    if (contentHeight > 0 && viewportHeight > 0 && contentHeight <= viewportHeight) paging.append();
  };
  return {
    /** Re-run the fill check after a board change that kept the measured height. */
    check: fillViewport,
    onScroll({ offset, contentSize, size }: ScrollEvent) {
      nearEnd = size.height > 0 && contentSize.height - offset.y - size.height <= size.height / 2;
    },
    onScrollEnd() {
      if (nearEnd) paging.append();
    },
    onViewportLayout(height: number) {
      viewportHeight = height;
      fillViewport();
    },
    onContentLayout(height: number) {
      contentHeight = height;
      fillViewport();
    },
  };
}
