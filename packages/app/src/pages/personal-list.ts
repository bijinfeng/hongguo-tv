import type { ListRef, ViewRef } from 'nsh';

/**
 * History, following, reservations and notifications each own their page state, but defer the
 * same kinds of work — scroll back to an anchor, reveal a row, move focus — and must judge a late
 * result the same way. This module is the one place that says when delayed work may still run and
 * which row it lands on. It holds nothing: a page's own owner calls it and keeps the result.
 */

/** A judgement taken before deferred work and read again when the work is ready. */
export type PersonalStamp = {
  /** The page still shows the same owner's rows in the same section, and nothing invalidated it. */
  current: () => boolean;
  /** `current()`, and the reader has not navigated since the stamp was taken. */
  owned: () => boolean;
  /** `owned()`, and the page is visible (active or inactive) on the active route. */
  live: () => boolean;
  /** `live()` and the window has focus: only then may focus be requested or restored. */
  focusable: () => boolean;
};

export type PersonalFocusGuard = {
  stamp: () => PersonalStamp;
  /** Voids every stamp taken before it: the owner, the section or the lifecycle moved. */
  invalidate: () => void;
  generation: () => number;
};

/**
 * One owner-scoped boundary per personal page. A stamp lives only while the account whose rows
 * are on screen, the page's own generation and the reader's input intent are unchanged; the page
 * decides when to invalidate and what to drop when it does.
 */
export function createPersonalFocusGuard(options: {
  scope: () => string;
  /** The page still owns its visible lifetime; window focus is checked separately. */
  active: () => boolean;
  /** The window currently has system focus; only then may focus be requested or restored. */
  focusable?: () => boolean;
  /** The mounted store's newer-input boundary. */
  intent: () => () => boolean;
  /** A selection that swaps the page's rows, such as a tab; stamps die with the rows. */
  section?: () => unknown;
}): PersonalFocusGuard {
  let generation = 0;
  return {
    stamp() {
      const scope = options.scope();
      const section = options.section?.();
      const owned = generation;
      const intent = options.intent();
      const current = () =>
        generation === owned && options.scope() === scope && options.section?.() === section;
      return {
        current,
        owned: () => current() && intent(),
        live: () => current() && intent() && options.active(),
        focusable: () =>
          current() && intent() && options.active()
          && (options.focusable?.() ?? true),
      };
    },
    invalidate() {
      generation++;
    },
    generation: () => generation,
  };
}

/**
 * The row actions registered under one key. Recycling may briefly register the same identity in
 * more than one cell, so a key holds every cell that claimed it, in registration order.
 */
export function createRowRefs() {
  const refs = new Map<string, Set<ViewRef>>();
  return {
    register(key: string, ref?: ViewRef, previous?: ViewRef) {
      const candidates = refs.get(key) ?? new Set<ViewRef>();
      if (ref) candidates.add(ref);
      else if (previous) candidates.delete(previous);
      if (candidates.size) refs.set(key, candidates);
      else refs.delete(key);
    },
    /** The first cell that registered the key: what a restore lands on when several did. */
    first: (key: string) => refs.get(key)?.values().next().value,
    get: (key: string) => refs.get(key),
    clear: () => refs.clear(),
  };
}

/** A reading position held as identity: the row, and how far it sits past the viewport's start. */
export type PersonalAnchor = { id: string; offset: number };

/**
 * Where the reader left a personal list: its rows in order, the reading anchor, and whether
 * returning to it is still theirs to do.
 */
export type PersonalListSource = {
  readonly ids: readonly string[];
  readonly anchor: PersonalAnchor | undefined;
  readonly stamp: PersonalStamp;
};

/** The row at the viewport's start, once this turn's changes are laid out. */
export async function measureAnchor(list: ListRef | undefined, ids: readonly string[]) {
  const position = await list?.measureScrollPosition();
  const id = position && ids[position.index];
  return id && position ? { id, offset: position.offset } : undefined;
}

/** Puts the viewport's start back at `offset` past `index`, without animation. */
export function scrollToAnchor(list: ListRef | undefined, index: number, offset: number) {
  if (index >= 0) list?.scrollToIndex({ index, viewOffset: -offset, animated: false });
}

/**
 * The row nearest to `from` that is still present: `from` itself, then the rows after it in
 * order, then the rows before it from the end backwards.
 */
export function nearestRow(
  ids: readonly string[],
  present: (id: string) => boolean,
  from: string,
): string | undefined {
  const index = Math.max(0, ids.indexOf(from));
  return [...ids.slice(index), ...ids.slice(0, index).reverse()].find((id) => present(id));
}

type Measured = NonNullable<Awaited<ReturnType<ViewRef['measure']>>>;

const laidOut = (measured: Measured) =>
  measured.bounds.size.width > 0 && measured.bounds.size.height > 0;

/** Laid out with a size and crossing the viewport's vertical span. */
export function overlapsViewport(measured: Measured, viewport: Measured) {
  return (
    laidOut(measured)
    && measured.pagePosition.y < viewport.pagePosition.y + viewport.bounds.size.height
    && measured.pagePosition.y + measured.bounds.size.height > viewport.pagePosition.y
  );
}

/** Laid out with a size and wholly inside the viewport, four points clear of its edges. */
export function fitsViewport(measured: Measured, viewport: Measured) {
  const top = viewport.pagePosition.y;
  const bottom = top + viewport.bounds.size.height;
  return (
    laidOut(measured)
    && measured.pagePosition.y >= top + 4
    && measured.pagePosition.y + measured.bounds.size.height <= bottom - 4
  );
}

/**
 * The first candidate laid out on screen in the list's viewport, in registration order: a
 * recycled identity may be registered by more than one cell. The caller re-checks its own plan
 * before using the result, because measuring yields to other work.
 */
export async function firstOnScreen(
  list: ListRef | undefined,
  candidates: Iterable<ViewRef>,
  fits: (measured: Measured, viewport: Measured) => boolean,
): Promise<ViewRef | undefined> {
  const viewport = await list?.measure();
  for (const ref of candidates) {
    const measured = await ref.measure();
    if (measured && viewport && fits(measured, viewport)) return ref;
  }
  return undefined;
}
