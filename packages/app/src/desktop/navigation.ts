import { t } from 'nsh/i18n';
import { createTargetPolicy } from '../navigation-policy';
import { sectionLabels } from '../sections';
import { windowVisible } from '../window-visibility';
import { createStore, type Store, type TargetStoreOptions } from '../store';
import { createDesktopPresentation, type DesktopPresentation } from './presentation';

/** Desktop policy: pointer navigation returns to the page root and routes updates to Settings. */
export const desktopNavigationPolicy = createTargetPolicy({
  loginDestination: () => ({ name: 'account', openLogin: true }),
  suggestionsActive: (context) =>
    context.route()?.name === 'browse' && windowVisible(context.lifecycle()),
  decideBack(context) {
    if (context.section() === 'search' && context.searchSource() === 'discover') {
      return {
        kind: 'navigate',
        destination: context.searchSource(),
        restore: context.searchReturn(),
      };
    }
    return { kind: 'navigate', destination: 'home' };
  },
  sectionLabel: (name, libraryKind) =>
    name === 'history' && libraryKind === 'favorites' ? t('nav.favorites') : sectionLabels[name],
  rootDestination(context) {
    if (context.searchFromCategory()) return 'discover';
    return 'home';
  },
});

export type DesktopStore = Store & { presentation: DesktopPresentation };

/** Production and fixtures use the same desktop policy and one business/session owner. */
export function createDesktopStore(options: TargetStoreOptions = {}): DesktopStore {
  let presentation: DesktopPresentation;
  const store: Store = createStore({
    target: 'desktop',
    policy: desktopNavigationPolicy,
    defaultAutoUpdate: true,
    subscribePlayerCommands: options.subscribePlayerCommands,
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
      confirmExit() {},
      openUpdatesEntry: (restore) => store.settingsPage(restore, 'about'),
      openLibrary() {},
    },
  });
  presentation = createDesktopPresentation(store, options);
  return Object.assign(store, { presentation });
}
