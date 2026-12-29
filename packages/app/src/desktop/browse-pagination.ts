import { cleanup, type ScrollEvent, signal } from 'nsh';
import {
  type BrowseCursor,
  type BrowseCursorRequest,
  type BrowseCursorSource,
  createBrowseCursor,
} from '../browse-pagination';

/** Desktop binds its loading feedback and source return to one shared continuation owner. */
export function bindBrowsePagination(cursor: BrowseCursor) {
  const waiting = signal(false);
  const actionPending = signal(false);
  let pending: BrowseCursorRequest | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;
  let lastCard: { key: string; restore: () => void } | undefined;
  let disposed = false;
  const currentRequest = () =>
    !disposed && !!pending && !!cursor.page() && pending.key === cursor.key();
  const present = (request: BrowseCursorRequest | undefined, explicit: boolean) => {
    if (!request) return Promise.resolve();
    pending = request;
    clearTimeout(timer);
    waiting.set(false);
    actionPending.set(explicit);
    timer = setTimeout(() => {
      if (currentRequest()) waiting.set(true);
    }, 250);
    return request.done.finally(() => {
      if (disposed || pending !== request) return;
      clearTimeout(timer);
      pending = undefined;
      waiting.set(false);
      actionPending.set(false);
    });
  };
  const append = () => {
    void present(cursor.append(), false);
  };
  cleanup(() => {
    disposed = true;
    pending = undefined;
    lastCard = undefined;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
  });
  return {
    error: () => (cursor.hasMore() ? cursor.error() : ''),
    busy: cursor.busy,
    waiting: () => waiting() && currentRequest(),
    actionPending: () => actionPending() && currentRequest(),
    needsAction: cursor.requiresExplicitRequest,
    append,
    onCardFocus(remaining: number, distance: number, restore: () => void) {
      if (!cursor.page()) return;
      lastCard = { key: cursor.key(), restore };
      if (remaining < distance) append();
    },
    retry(ownsFocus: () => boolean) {
      const card = lastCard;
      return present(cursor.retry(), true).then(() => {
        if (
          disposed
          || !card
          || !ownsFocus()
          || !cursor.page()
          || card.key !== cursor.key()
          || cursor.error()
          || cursor.requiresExplicitRequest()
        ) {
          return;
        }
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          if (!disposed && ownsFocus() && cursor.page() && card.key === cursor.key()) {
            card.restore();
          }
        });
      });
    },
  };
}

/** Standalone pages create one cursor; an existing shared cursor uses bindBrowsePagination. */
export function browsePagination(source: BrowseCursorSource, active: () => boolean) {
  return bindBrowsePagination(createBrowseCursor(source, active));
}

export type BrowsePagination = ReturnType<typeof bindBrowsePagination>;

/** Desktop measures its own scroll and requests continuation only after the gesture settles. */
export function scrollPagination(paging: BrowsePagination) {
  let nearEnd = false;
  let viewportHeight = 0;
  let contentHeight = 0;
  const fillViewport = () => {
    if (contentHeight > 0 && viewportHeight > 0 && contentHeight <= viewportHeight) paging.append();
  };
  return {
    /** A new board can keep the same measured height while changing its continuation cursor. */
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
