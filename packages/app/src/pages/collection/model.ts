import type { ListRef, ViewRef } from 'nsh';
import type { Drama } from '../../../../core-client/src/index';

/** Where the viewport starts among its rows, in list coordinates. */
export type ScrollPosition = { index: number; offset: number };

/** One recycled row, keyed by its first item's identity. */
export type CollectionRow = { id: string; items: Drama[] };

/** A view with a bounded viewport can offer a correction in list coordinates. */
export type CollectionTarget = { visible: true } | { visible: false; correction?: ScrollPosition };

type Anchor = { id: string; offset: number };
type Source = { id: string; index: number };
type Intent = {
  source: Source;
  owns: () => boolean;
  restorePosition: boolean;
  target?: string;
  corrected: boolean;
};

export type CollectionModelOptions = {
  items: () => readonly Drama[];
  /** Stable content identity; defaults to the native series ID for single-provider callers. */
  identity?: (drama: Drama) => string;
  collection: () => string;
  active: () => boolean;
  /** Cards per row; a change reflows the anchor. */
  rowSize: () => number;
  /** Layout changes which may not change the number of cards per row, e.g. grid to shelf. */
  layout?: () => string;
  /** The page's focus epoch: a newer navigation intent cancels queued work. */
  focusGuard: () => () => boolean;
  onOpen: (drama: Drama, restore: () => void) => void;
  onSource?: (restore: () => void) => void;
  /** Nothing is left to return to: the page names its own entry. */
  onEmptyFocus?: () => void;
  /** Optional: a bounded lane knows whether it shows the card. A grid in a page scroll doesn't. */
  measureTarget?: (card: ViewRef, list: ListRef) => Promise<CollectionTarget>;
  /** The host's animation frame; a Node test supplies its own queue. */
  frame?: (work: () => void) => number;
  cancel?: (handle: number) => void;
};

export function collectionRows(
  items: readonly Drama[],
  rowSize: number,
  identity: (drama: Drama) => string = (drama) => drama.series_id,
): CollectionRow[] {
  return Array.from({ length: Math.ceil(items.length / rowSize) }, (_, index) => ({
    id: identity(items[index * rowSize]),
    items: items.slice(index * rowSize, (index + 1) * rowSize),
  }));
}

/** One viewport per collection key. The page owns the data and the act of opening it; the view
 * owns the scroll and supplies refs. Only reading position and the way back belong here. */
export function createCollectionModel(options: CollectionModelOptions) {
  const schedule = options.frame ?? ((work: () => void) => requestAnimationFrame(work));
  const cancel = options.cancel ?? ((handle: number) => cancelAnimationFrame(handle));
  const identity = options.identity ?? ((drama: Drama) => drama.series_id);
  const indexOf = (items: readonly Drama[], id: string) =>
    items.findIndex((item) => identity(item) === id);
  const collection = options.collection();
  const refs = new Map<string, ViewRef>();
  const rowSize = options.rowSize;
  let list: ListRef | undefined;
  let anchor: Anchor | undefined;
  let intent: Intent | undefined;
  let scrollFrame = 0;
  let focusFrame = 0;
  let scrollRevision = 0;
  let focusRevision = 0;
  let previousItems: readonly Drama[] | undefined;
  let previousSize = 0;
  let previousLayout: string | undefined;
  let wasActive = false;
  let disposed = false;
  const live = () => !disposed && options.collection() === collection && options.active();
  const validIntent = (owned: Intent) => intent === owned && live() && owned.owns();

  /** Capture from the list's content coordinates, even when the page owns the gesture. */
  const capture = () => {
    const surface = list;
    if (!surface || !live()) return;
    const owns = options.focusGuard();
    const revision = ++scrollRevision;
    const items = options.items();
    const size = rowSize();
    const layout = options.layout?.();
    void surface.measureScrollPosition().then((position) => {
      if (
        !position
        || !live()
        || !owns()
        || surface !== list
        || revision !== scrollRevision
        || items !== options.items()
        || size !== rowSize()
        || layout !== options.layout?.()
      ) {
        return;
      }
      const item = items[position.index * size];
      if (item) anchor = { id: identity(item), offset: position.offset };
    });
  };

  const restoreAnchor = (target: Anchor) => {
    const index = indexOf(options.items(), target.id);
    if (index < 0) return;
    ++scrollRevision;
    list?.scrollToIndex({
      index: Math.floor(index / rowSize()),
      viewOffset: -target.offset,
      animated: false,
    });
  };

  const clearWork = () => {
    ++scrollRevision;
    intent = undefined;
    cancel(scrollFrame);
    cancel(focusFrame);
  };

  const focusSource = () => {
    const owned = intent;
    if (!owned) return;
    cancel(focusFrame);
    const revision = ++focusRevision;
    focusFrame = schedule(() => {
      if (revision !== focusRevision || !validIntent(owned)) {
        if (intent === owned && revision === focusRevision) intent = undefined;
        return;
      }
      if (owned.restorePosition) {
        owned.restorePosition = false;
        if (anchor) restoreAnchor(anchor);
        focusSource();
        return;
      }
      const items = options.items();
      const requested = indexOf(items, owned.source.id);
      const index = requested < 0 ? Math.min(owned.source.index, items.length - 1) : requested;
      const target = items[index];
      if (!target) {
        intent = undefined;
        options.onEmptyFocus?.();
        return;
      }
      const id = identity(target);
      if (owned.target !== id) {
        owned.target = id;
        owned.corrected = false;
      }
      const surface = list;
      const size = rowSize();
      const layout = options.layout?.();
      const reveal = () =>
        surface?.scrollToIndex({
          index: Math.floor(index / size),
          viewPosition: 0.5,
          animated: false,
        });
      const ref = refs.get(id);
      if (!ref) {
        // Recycled away: bring its row back. A re-bound cell wakes the recovery.
        reveal();
        return;
      }
      if (!surface || !options.measureTarget) {
        intent = undefined;
        ref.focus();
        return;
      }
      void options.measureTarget(ref, surface).then((result) => {
        if (
          !validIntent(owned)
          || revision !== focusRevision
          || refs.get(id) !== ref
          || surface !== list
          || items !== options.items()
          || size !== rowSize()
          || layout !== options.layout?.()
        ) {
          return;
        }
        if (result.visible) {
          intent = undefined;
          ref.focus();
        } else if (!owned.corrected) {
          // Correct once. If still clipped, wait for a layout or a re-bound cell.
          owned.corrected = true;
          const { correction } = result;
          if (correction) {
            surface.scrollToIndex({
              index: correction.index,
              viewOffset: -correction.offset,
              animated: false,
            });
          } else reveal();
          focusSource();
        }
      });
    });
  };

  const rememberSource = (id: string) => {
    if (!live()) return;
    const items = options.items();
    const index = indexOf(items, id);
    if (index < 0) return;
    const restore = () => {
      if (!live()) return;
      if (!options.items().length) {
        intent = undefined;
        options.onEmptyFocus?.();
        return;
      }
      intent = {
        source: { id, index },
        owns: options.focusGuard(),
        restorePosition: true,
        corrected: false,
      };
      cancel(scrollFrame);
      focusSource();
    };
    options.onSource?.(restore);
    return { restore, remaining: items.length - 1 - index };
  };

  return {
    rowSize,
    rows: () => collectionRows(options.items(), rowSize(), identity),
    rowKey: (row: CollectionRow) => row.id,
    capture,
    /** A reflow, changed order or reactivation puts the anchor back. Appending to an unchanged
     * prefix leaves the keyed rows under the reader in place, without scrolling them again. */
    activation: () => {
      const active = live();
      const size = rowSize();
      const layout = options.layout?.();
      const items = options.items();
      const dataChanged = items !== previousItems;
      const reflowed = size !== previousSize || layout !== previousLayout;
      const orderChanged = dataChanged
        && anchor
        && previousItems?.some((item, index) => {
          const next = items[index];
          return !next || identity(item) !== identity(next);
        });
      const restore = active && (!wasActive || reflowed || !!orderChanged);
      previousItems = items;
      previousSize = size;
      previousLayout = layout;
      wasActive = active;
      if (!active) clearWork();
      else if (reflowed || dataChanged) {
        ++scrollRevision;
        focusSource();
      }
      return restore;
    },
    returnToAnchor: () => {
      const target = anchor;
      if (!target || !live()) return;
      const owns = options.focusGuard();
      cancel(scrollFrame);
      scrollFrame = schedule(() => {
        if (live() && owns()) restoreAnchor(target);
      });
    },
    laidOut: focusSource,
    attachList: (ref: ListRef) => {
      list = ref;
    },
    /** Register the identity a cell shows now, including on reuse. */
    bind: (id: string, ref: ViewRef) => {
      if (refs.get(id) === ref) return;
      refs.set(id, ref);
      if (intent?.target === id) focusSource();
    },
    release: (id: string, ref: ViewRef) => {
      if (refs.get(id) === ref) refs.delete(id);
    },
    focus: (id: string) => {
      if (intent?.source.id === id || intent?.target === id) intent = undefined;
      return rememberSource(id);
    },
    open: (drama: Drama) => {
      const source = rememberSource(identity(drama));
      if (source) options.onOpen(drama, source.restore);
    },
    dispose: () => {
      disposed = true;
      clearWork();
      refs.clear();
      list = undefined;
    },
  };
}

export type CollectionModel = ReturnType<typeof createCollectionModel>;
