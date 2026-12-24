import {
  cleanup,
  effect,
  lifecycle,
  type ListRef,
  signal,
  untracked,
  type ViewProps,
  type ViewRef,
} from 'nsh';
import type { Account } from '../../core-client/src/index';
import {
  createPersonalFocusGuard,
  createRowRefs,
  firstOnScreen,
  fitsViewport,
  measureAnchor,
  nearestRow,
  overlapsViewport,
  type PersonalAnchor,
  type PersonalListSource,
  scrollToAnchor,
} from './pages/personal-list';
import { windowFocused, windowVisible } from './window-visibility';

/** The cover boxes used by the list rows and their matching skeletons. */
export const businessCover = {
  card: { width: 64, height: 80 },
  poster: { width: 54, height: 76 },
  tvPoster: { width: 64, height: 88 },
  thumbnail: { width: 36, height: 48 },
} as const;

export type BusinessRowLayout = Pick<ViewProps, 'class' | 'style'>;

/** Include the actual account as well as the displayed owner (a library can be reconciling). */
export function personalAccountScope(
  account: Pick<Account, 'owner_id' | 'owner_epoch' | 'logged_in'> | undefined,
  libraryOwner?: string,
): string {
  return JSON.stringify([
    account?.owner_id,
    account?.owner_epoch,
    account?.logged_in,
    libraryOwner,
  ]);
}

/**
 * A retained page has two lifetimes: a detail source may survive covering the page, but work on
 * its live controls (measurement, mutation completion, or queued focus) may not. A tab or account
 * change expires both; hiding the window expires focus restoration even if it resumes later, while
 * a visible inactive window only defers queued focus until focus returns.
 */
export function createPersonalPageFocus(options: {
  scope: () => string;
  section?: () => string | undefined;
  present: () => boolean;
  intent: () => () => boolean;
}) {
  let disposed = false;
  let visit = 0;
  let foreground = 0;
  let ownerGeneration = 0;
  const live = () => !disposed && options.present() && windowVisible(lifecycle());
  const focusable = () => live() && windowFocused(lifecycle());
  const guard = createPersonalFocusGuard({ ...options, active: live, focusable });
  let previousScope = options.scope();
  let previousSection = options.section?.();
  effect(() => {
    const scope = options.scope();
    const section = options.section?.();
    if (scope !== previousScope) ownerGeneration++;
    if (scope !== previousScope || section !== previousSection) guard.invalidate();
    previousScope = scope;
    previousSection = section;
    if (!options.present()) visit++;
    // Real background invalidates focus restoration from before hiding; an inactive visible
    // window keeps the visit and only defers focus until it returns to active.
    if (!windowVisible(lifecycle())) foreground++;
  });
  cleanup(() => {
    disposed = true;
    guard.invalidate();
  });
  return {
    scope: options.scope,
    active: live,
    focusable,
    stamp() {
      const stamp = guard.stamp();
      const scope = options.scope();
      const owner = ownerGeneration;
      const ownedVisit = visit;
      const ownedForeground = foreground;
      const sameOwner = () => !disposed && ownerGeneration === owner && options.scope() === scope;
      const inVisit = () => ownedVisit === visit && options.present() && stamp.current();
      const owned = () => inVisit() && ownedForeground === foreground && stamp.owned();
      const isLive = () => live() && owned();
      return {
        current: stamp.current,
        sameOwner,
        inVisit,
        owned,
        live: isLive,
        focusable: () => isLive() && windowFocused(lifecycle()),
      };
    },
  };
}

export type PersonalPageFocus = ReturnType<typeof createPersonalPageFocus>;

/** Only view state: no retained business rows, account data, or mutation intent. */
export function createPersonalList<T>(options: {
  focus: PersonalPageFocus;
  items: () => readonly T[];
  id: (item: T) => string;
  snapshot: () => unknown;
  section?: () => string;
}) {
  let list: ListRef | undefined;
  let measurement = 0;
  const section = () => options.section?.() ?? '';
  const anchors = new Map<string, PersonalAnchor>();
  let scope = options.focus.scope();
  effect(() => {
    const next = options.focus.scope();
    if (next !== scope) anchors.clear();
    scope = next;
  });
  const capture = async (): Promise<PersonalListSource | undefined> => {
    const stamp = options.focus.stamp();
    if (!stamp.live()) return;
    const snapshot = options.snapshot();
    const ids = options.items().map(options.id);
    const group = section();
    const ref = list;
    const owned = ++measurement;
    const measured = await measureAnchor(ref, ids);
    if (!stamp.live() || ref !== list || snapshot !== options.snapshot()) return;
    if (measured && owned === measurement) anchors.set(group, measured);
    return { ids, anchor: measured ?? anchors.get(group), stamp };
  };
  const indexOf = (id: string) => options.items().findIndex((item) => options.id(item) === id);
  const anchor = () => anchors.get(section());
  const restoreAnchor = (position = anchor()) => {
    if (position) scrollToAnchor(list, indexOf(position.id), position.offset);
  };
  const destination = (ids: readonly string[], from: string) => {
    const items = options.items();
    const present = new Set(items.map(options.id));
    return nearestRow(ids, (id) => present.has(id), from) ?? (items[0] && options.id(items[0]));
  };
  const restoreSource = (source: PersonalListSource) => {
    if (!options.focus.active() || !source.stamp.current()) return;
    const present = new Set(options.items().map(options.id));
    const id = source.anchor && nearestRow(source.ids, (row) => present.has(row), source.anchor.id);
    const position = id && source.anchor ? { id, offset: source.anchor.offset } : undefined;
    if (position) anchors.set(section(), position);
    else anchors.delete(section());
    restoreAnchor(position);
    return position;
  };
  cleanup(() => {
    list = undefined;
    anchors.clear();
  });
  return {
    list: () => list,
    attach(ref: ListRef) {
      list = ref;
    },
    indexOf,
    anchor,
    capture,
    remember: () => void capture(),
    restoreAnchor,
    restoreSource,
    destination,
  };
}

/** The current registered host action of a virtual row, scoped to its identity and availability. */
export type PersonalRowRegister = (key: string, ref?: ViewRef, previous?: ViewRef) => void;

export function createPersonalRowActions<K extends string>(options: {
  kinds: readonly K[];
  id: () => string;
  available: (kind: K) => boolean;
  register: PersonalRowRegister;
}) {
  const refs = new Map(options.kinds.map((kind) => [kind, signal<ViewRef | undefined>(undefined)]));
  for (const [kind, ref] of refs) {
    effect(() => {
      const key = `${kind}:${options.id()}`;
      const element = ref();
      if (!element || !options.available(kind)) return;
      untracked(() => options.register(key, element));
      cleanup(() => options.register(key, undefined, element));
    });
  }
  return (kind: K, ref: ViewRef) => refs.get(kind)?.set(ref);
}

type FocusAlignment = 'nearest' | 'center';

type FocusTarget =
  | { row: string; align: FocusAlignment }
  | { ref: ViewRef | undefined; align?: FocusAlignment };

/** A return waits for its row to be laid out; a recycled ref must still claim the same key. */
export function createPersonalRowFocus(list: () => ListRef | undefined) {
  const rows = createRowRefs();
  let pending: { owns: () => boolean; target: () => FocusTarget | undefined } | undefined;
  let frame: number | undefined;
  const clear = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    pending = undefined;
  };
  const wake = () => {
    if (!pending || frame !== undefined) return;
    frame = requestAnimationFrame(async () => {
      frame = undefined;
      const plan = pending;
      if (!plan) return;
      if (!plan.owns()) {
        pending = undefined;
        return;
      }
      // A visible inactive window keeps the plan; returning to active restores focus if still owned.
      if (!windowFocused(lifecycle())) return;
      const target = plan.target();
      if (!target) return;
      if ('ref' in target) {
        // A header/empty control may not be mounted yet.
        if (!target.ref) return;
        if (!plan.owns() || !windowFocused(lifecycle())) return;
        pending = undefined;
        if (target.align) {
          target.ref.reveal({ vertical: target.align, horizontal: 'nearest', animated: false });
        }
        target.ref.focus();
        return;
      }
      const listRef = list();
      const ref = await firstOnScreen(
        listRef,
        rows.get(target.row) ?? [],
        target.align === 'center' ? fitsViewport : overlapsViewport,
      );
      if (
        !ref
        || pending !== plan
        || list() !== listRef
        || !plan.owns()
        || !windowFocused(lifecycle())
      ) {
        return;
      }
      const current = plan.target();
      if (
        !current
        || !('row' in current)
        || current.row !== target.row
        || !rows.get(target.row)?.has(ref)
      ) {
        return;
      }
      pending = undefined;
      ref.reveal({ vertical: target.align, horizontal: 'nearest', animated: false });
      ref.focus();
    });
  };
  // Lifecycle changes re-wake a plan that waited while the visible window was inactive.
  effect(() => {
    const focused = windowFocused(lifecycle());
    if (!pending) return;
    if (!pending.owns()) {
      pending = undefined;
      return;
    }
    if (focused) wake();
  });
  cleanup(() => {
    clear();
    rows.clear();
  });
  return {
    register(key: string, ref?: ViewRef, previous?: ViewRef) {
      rows.register(key, ref, previous);
      wake();
    },
    first: rows.first,
    queue(owns: () => boolean, target: () => FocusTarget | undefined) {
      if (!owns()) return;
      pending = { owns, target };
      wake();
    },
    wake,
    clear,
  };
}

/** Run a viewport change after layout, without retaining a stale input or page lifetime. */
export function afterPersonalLayout(focus: PersonalPageFocus, action: () => void) {
  const stamp = focus.stamp();
  const frame = requestAnimationFrame(() => {
    if (stamp.live()) untracked(action);
  });
  return () => cancelAnimationFrame(frame);
}
