import { cleanup, context, effect, keymap, lifecycle, signal, type ViewRef } from 'nsh';
import type { InputRef } from 'nsh-ui';
import type { NavigationSource, Route, Section, Store, TargetStoreOptions } from '../store';
import { windowFocused } from '../window-visibility';

/** Remote focus, root exit and the app-wide update dialog belong to the TV surface. */
export function createTvPresentation(store: Store, options: TargetStoreOptions = {}) {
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
  const exitConfirmation = signal(false);
  const updateDialogOpen = signal(false);
  let updateDialogRestore: (() => void) | undefined;
  let updateAutoPrompted = false;
  let searchInput: InputRef | undefined;
  let frame = 0;
  let pendingPrimary: { name: Section; valid: () => boolean; epoch?: string } | undefined;
  if (options.subscribeFocus) {
    cleanup(options.subscribeFocus((id) => {
      // Intent precedes the native focus identity. Keep the old identity until the new one lands
      // so a remote Down can reach a suggestion without dismissing its editor first.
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
    updateDialogRestore = undefined;
    searchInput = undefined;
    primary.clear();
    sources.clear();
    capturedSources = new WeakMap();
  });
  const openUpdateDialog = (restore?: () => void) => {
    updateDialogRestore = restore;
    updateDialogOpen.set(true);
  };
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
    exitConfirmation: () => exitConfirmation(),
    setExitConfirmation(open: boolean) {
      exitConfirmation.set(open);
    },
    confirmExit() {
      exitConfirmation.set(true);
    },
    updateDialogOpen: () => updateDialogOpen(),
    openUpdateDialog,
    closeUpdateDialog() {
      if (!updateDialogOpen()) return;
      const restore = updateDialogRestore;
      updateDialogRestore = undefined;
      updateDialogOpen.set(false);
      restore?.();
    },
    /** One automatic prompt for the mounted session; explicit checks can reopen afterwards. */
    promptUpdateDialog() {
      if (updateAutoPrompted || updateDialogOpen()) return;
      updateAutoPrompted = true;
      openUpdateDialog();
    },
  };
}

export type TvPresentation = ReturnType<typeof createTvPresentation>;
export const TvPresentationContext = context<TvPresentation | undefined>(undefined);

/** Read once in the component body; the TV App provides the mounted presentation owner. */
export function useTvPresentation(): TvPresentation {
  const presentation = TvPresentationContext();
  if (!presentation) throw new Error('TV presentation requires TvPresentationContext.Provider');
  return presentation;
}
