import { t } from 'nsh/i18n';
import { isAvailable } from 'nsh/mobile';
import { type BackContext, createTargetPolicy } from '../navigation-policy';
import { sectionLabels } from '../sections';
import { windowVisible } from '../window-visibility';
import { createStore, type Section, type Store, type TargetStoreOptions } from '../store';
import { createMobilePresentation, type MobilePresentation } from './presentation';

export type MobileTab = 'home' | 'discover' | 'library' | 'mine';

export function mobileTab(section: Section): MobileTab {
  if (section === 'history' || section === 'following') return 'library';
  if (section === 'mine' || section === 'reservations' || section === 'notifications') {
    return 'mine';
  }
  if (section === 'discover' || section === 'calendar' || section === 'rankings') return 'discover';
  return 'home';
}

function rootDestination(context: BackContext): Section {
  const section = context.section();
  if (section === 'search') return context.searchSource();
  if (section === 'calendar' || section === 'rankings') return 'discover';
  if (section === 'following') return 'history';
  if (section === 'reservations' || section === 'notifications') return 'mine';
  return 'home';
}

export const createMobileNavigationPolicy = (canExit: boolean) => createTargetPolicy({
  loginDestination: () => ({ name: 'account-login' }),
  suggestionsActive: (context) =>
    context.route()?.name === 'browse'
    && context.section() === 'search'
    && windowVisible(context.lifecycle()),
  decideBack(context) {
    if (context.section() === 'home' && canExit) return { kind: 'confirm-exit' };
    return {
      kind: 'navigate',
      destination: rootDestination(context),
      restore: context.section() === 'search' ? context.searchReturn() : undefined,
    };
  },
  sectionLabel: (name, kind) =>
    name === 'home'
      ? t('mobile.tabs.home')
      : name === 'history'
      ? kind === 'favorites' ? t('nav.favorites') : t('mobile.tabs.library')
      : sectionLabels[name],
  rootDestination,
});

export type MobileStore = Store & { presentation: MobilePresentation };
export type MobileStoreOptions = TargetStoreOptions & { canExit?: boolean };

/** Phone tabs and keyboard stay in the phone owner; all business data uses the same store. */
export function createMobileStore(options: MobileStoreOptions = {}): MobileStore {
  let presentation: MobilePresentation;
  const store: Store = createStore({
    target: 'mobile',
    policy: createMobileNavigationPolicy(options.canExit ?? isAvailable),
    defaultAutoUpdate: false,
    subscribePlayerCommands: options.subscribePlayerCommands,
    collectionActive: (collection) => presentation.activeLibraryCollection(collection),
    presentation: {
      focusSearchInput: () => presentation.focusSearchInput(),
      blurSearchInput: () => presentation.blurSearchInput(),
      focusPrimary: () => presentation.focusPrimary(),
      focusSettings: () => presentation.focusSettings(),
      restoreFocus: () => presentation.restoreFocus(),
      rememberSource: (restore) => presentation.rememberSource(restore),
      captureSource: (restore) => presentation.captureSource(restore),
      restoreSource: (source) => presentation.restoreSource(source),
      clearSources: () => presentation.clearSources(),
      confirmExit: () => presentation.confirmExit(),
      openUpdatesEntry: (restore) => store.settingsPage(restore),
      openLibrary: (kind) => presentation.setLibraryTab(kind),
    },
  });
  presentation = createMobilePresentation(store, options);
  return Object.assign(store, { presentation });
}
