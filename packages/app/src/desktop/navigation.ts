import { t } from 'nsh/i18n';
import { createTargetPolicy } from '../navigation-policy';
import { sectionLabels } from '../sections';
import { windowVisible } from '../window-visibility';

/** Desktop policy: pointer navigation returns to the page root and routes updates to Settings. */
export const desktopNavigationPolicy = createTargetPolicy({
  target: 'desktop',
  updatePresentation: 'settings',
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
