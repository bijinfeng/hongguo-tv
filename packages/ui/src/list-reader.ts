import type { ListRef, ViewRef } from 'nsh';

/** The position of a list viewport in its row coordinates. */
export type ListReaderScrollPosition = { index: number; offset: number };

/** The result of a target-owned visibility measurement for a focused item. */
export type ListReaderTarget =
  | { visible: true }
  | { visible: false; correction?: ListReaderScrollPosition };

/** A recycled list row, keyed by the identity of its first item. */
export type ListReaderRow<T> = { id: string; items: T[] };

/** The source stop returned when a reader remembers an item before navigation. */
export type ListReaderSource = { restore: () => void; remaining: number };

/** Options for the generic list identity, recycling and reading-position mechanism. */
export type ListReaderOptions<T> = {
  items: () => readonly T[];
  /** Semantic item identity. It must remain stable when the item changes position. */
  identity: (item: T) => string;
  /** The identity of the mounted viewport. */
  collection: () => string;
  active: () => boolean;
  /** The number of items in one recycled row. */
  rowSize: () => number;
  /** A layout revision such as an axis or shelf/grid mode. */
  layout?: () => string;
  /** Guards work that belongs to the current page focus intent. */
  focusGuard: () => () => boolean;
  /** Called when the remembered item no longer exists in the active collection. */
  onEmptyFocus?: () => void;
  /** A bounded viewport may provide its own visibility and correction policy. */
  measureTarget?: (card: ViewRef, list: ListRef) => Promise<ListReaderTarget>;
  /** The host frame scheduler; tests and hosts can provide a deterministic queue. */
  frame?: (work: () => void) => number;
  /** Cancels a frame scheduled through `frame`. */
  cancel?: (handle: number) => void;
};

/** The retained state owned by one list viewport. */
export interface ListReader<T> {
  rowSize: () => number;
  rows: () => ListReaderRow<T>[];
  rowKey: (row: ListReaderRow<T>) => string;
  capture: () => void;
  activation: () => boolean;
  returnToAnchor: () => void;
  laidOut: () => void;
  attachList: (ref: ListRef) => void;
  /** Registers the identity currently shown by a recycled card. */
  bind: (id: string, ref: ViewRef) => void;
  release: (id: string, ref: ViewRef) => void;
  /** Starts recovery for a focused item and returns its source stop. */
  focus: (id: string) => ListReaderSource | undefined;
  /** Starts recovery for an item that is about to be opened. */
  remember: (id: string) => ListReaderSource | undefined;
  dispose: () => void;
}

/** Purely groups items into stable, recycled rows. */
export function groupListRows<T>(
  items: readonly T[],
  rowSize: number,
  identity: (item: T) => string,
): ListReaderRow<T>[] {
  const size = normalizeRowSize(rowSize);
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) => ({
    id: identity(items[index * size]),
    items: items.slice(index * size, (index + 1) * size),
  }));
}

const normalizeRowSize = (size: number) => {
  const normalized = Math.floor(size);
  return Number.isFinite(normalized) && normalized > 0 ? normalized : 1;
};

type Anchor = { id: string; offset: number };
type Source = { id: string; index: number };
type Intent = {
  source: Source;
  owns: () => boolean;
  restorePosition: boolean;
  target?: string;
  corrected: boolean;
};

/**
 * Creates the generic mechanism behind a virtual list that must retain identity, reading position
 * and focus while rows are recycled. It deliberately does not render, bind input, choose geometry
 * or register a product source; the target page owns those policies.
 */
export function createListReader<T>(options: ListReaderOptions<T>): ListReader<T> {
  const schedule = options.frame ?? ((work: () => void) => requestAnimationFrame(work));
  const cancel = options.cancel ?? ((handle: number) => cancelAnimationFrame(handle));
  const indexOf = (items: readonly T[], id: string) =>
    items.findIndex((item) => options.identity(item) === id);
  const collection = options.collection();
  const refs = new Map<string, ViewRef>();
  let list: ListRef | undefined;
  let anchor: Anchor | undefined;
  let intent: Intent | undefined;
  let scrollFrame = 0;
  let focusFrame = 0;
  let scrollRevision = 0;
  let focusRevision = 0;
  let previousItems: readonly T[] | undefined;
  let previousSize = 0;
  let previousLayout: string | undefined;
  let wasActive = false;
  let disposed = false;

  const rowSize = () => normalizeRowSize(options.rowSize());
  const live = () => !disposed && options.collection() === collection && options.active();
  const validIntent = (owned: Intent) => intent === owned && live() && owned.owns();

  /** Captures from list content coordinates, even when the page owns the gesture. */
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
      if (item) anchor = { id: options.identity(item), offset: position.offset };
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
      const id = options.identity(target);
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

  const remember = (id: string): ListReaderSource | undefined => {
    if (!live()) return undefined;
    const items = options.items();
    const index = indexOf(items, id);
    if (index < 0) return undefined;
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
    return { restore, remaining: items.length - 1 - index };
  };

  return {
    rowSize,
    rows: () => groupListRows(options.items(), rowSize(), options.identity),
    rowKey: (row) => row.id,
    capture,
    /** A reflow, changed order or reactivation puts the anchor back. Appending to an unchanged
     * prefix leaves keyed rows under the reader in place, without scrolling them again. */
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
          return !next || options.identity(item) !== options.identity(next);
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
    attachList: (ref) => {
      list = ref;
    },
    /** Register the identity a recycled cell shows now, including on reuse. */
    bind: (id, ref) => {
      if (refs.get(id) === ref) return;
      refs.set(id, ref);
      if (intent?.target === id) focusSource();
    },
    release: (id, ref) => {
      if (refs.get(id) === ref) refs.delete(id);
    },
    focus: (id) => {
      if (intent?.source.id === id || intent?.target === id) intent = undefined;
      return remember(id);
    },
    remember,
    dispose: () => {
      disposed = true;
      clearWork();
      refs.clear();
      list = undefined;
    },
  };
}
