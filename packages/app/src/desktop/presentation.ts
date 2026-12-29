import { cleanup, context, effect, keymap, lifecycle, signal, type ViewRef } from 'nsh';
import type { InputRef } from 'nsh-ui';
import type { NavigationSource, Route, Section, Store, TargetStoreOptions } from '../store';
import { windowFocused } from '../window-visibility';

/** Desktop host focus and deferred source restoration live with the desktop surface. */
export function createDesktopPresentation(store: Store, options: TargetStoreOptions = {}) {
  const primary = new Map<Section | 'settings', ViewRef>();
  const sources = new Map<Route, () => void>();
  let capturedSources = new WeakMap<NavigationSource, () => void>();
  const hostFocus = signal('');
  effect(() => {
    const retained = store.nav.routes();
    for (const route of sources.keys()) {
      if (!retained.includes(route)) sources.delete(route);
    }
  });
  const rememberSource = (restore: () => void) => {
    const route = store.nav.routes().at(-1);
    if (route) sources.set(route, restore);
  };
  let searchInput: InputRef | undefined;
  let frame = 0;
  let pendingPrimary: { name: Section; valid: () => boolean; epoch?: string } | undefined;
  if (options.subscribeFocus) {
    cleanup(options.subscribeFocus((id) => {
      if (id === undefined) store.noteFocusIntent();
      else hostFocus.set(id);
    }));
  }
  keymap.bind(
    { tab: store.noteFocusIntent, 'shift+tab': store.noteFocusIntent },
    { when: 'always', passThrough: true },
  );
  cleanup(() => {
    cancelAnimationFrame(frame);
    pendingPrimary = undefined;
    searchInput = undefined;
    primary.clear();
    sources.clear();
    capturedSources = new WeakMap();
  });
  return {
    hostFocus: () => hostFocus(),
    hostOwnsFocus: !!options.subscribeFocus,
    searchInputRef(ref: InputRef) {
      searchInput = ref;
      return () => {
        if (searchInput === ref) searchInput = undefined;
      };
    },
    focusSearchInput() {
      searchInput?.focus();
    },
    blurSearchInput() {
      searchInput?.blur();
    },
    primaryRef(name: Section | 'settings', ref: ViewRef) {
      primary.set(name, ref);
      return () => {
        if (primary.get(name) === ref) primary.delete(name);
      };
    },
    focusPrimary() {
      primary.get(store.section())?.focus();
    },
    focusSettings() {
      primary.get('settings')?.focus();
    },
    primaryReady(name: Section) {
      const plan = pendingPrimary;
      if (!plan || plan.name !== name) return;
      pendingPrimary = undefined;
      if (
        plan.valid()
        && plan.epoch === store.account()?.owner_epoch
        && store.activePage(name)
        && lifecycle() === 'active'
      ) primary.get(name)?.focus();
    },
    rememberSource,
    captureSource(restore: () => void): NavigationSource {
      const source: NavigationSource = { navigationSource: true };
      capturedSources.set(source, restore);
      return source;
    },
    restoreSource(source: NavigationSource) {
      const restore = capturedSources.get(source);
      if (restore) rememberSource(restore);
    },
    clearSources() {
      sources.clear();
    },
    restoreFocus() {
      const valid = store.focusGuard();
      pendingPrimary = undefined;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          if (!valid() || !windowFocused(lifecycle())) return;
          const route = store.nav.routes().at(-1);
          const restore = route && sources.get(route);
          if (restore) restore();
          else if (store.nav.routes().length === 1) {
            const name = store.section();
            pendingPrimary = { name, valid, epoch: store.account()?.owner_epoch };
            primary.get(name)?.focus();
          }
        });
      });
    },
  };
}

export type DesktopPresentation = ReturnType<typeof createDesktopPresentation>;
export const DesktopPresentationContext = context<DesktopPresentation | undefined>(undefined);

/** Read once in the component body; the desktop App provides the mounted presentation owner. */
export function useDesktopPresentation(): DesktopPresentation {
  const presentation = DesktopPresentationContext();
  if (!presentation) {
    throw new Error('Desktop presentation requires DesktopPresentationContext.Provider');
  }
  return presentation;
}
