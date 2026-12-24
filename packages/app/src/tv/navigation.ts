import { t, type TranslationKey } from 'nsh/i18n';
import { createTargetPolicy } from '../navigation-policy';
import { sectionLabels } from '../sections';
import { windowVisible } from '../window-visibility';

const personalSections = new Set(['history', 'following', 'reservations', 'notifications']);
const tvAliasKeys: Partial<Record<keyof typeof sectionLabels, TranslationKey>> = {
  home: 'nav.featured',
  rankings: 'nav.rankingsTv',
};

/** TV policy: remote navigation owns Mine/exit roots and opens updates in place. */
export const tvNavigationPolicy = createTargetPolicy({
  target: 'tv',
  updatePresentation: 'dialog',
  suggestionsActive: (context) =>
    context.route()?.name === 'browse'
    && context.section() === 'search'
    && windowVisible(context.lifecycle()),
  decideBack(context) {
    const section = context.section();
    if (section === 'search') {
      return {
        kind: 'navigate',
        destination: context.searchSource(),
        restore: context.searchReturn(),
      };
    }
    if (section === 'calendar') return { kind: 'navigate', destination: 'discover' };
    if (personalSections.has(section)) {
      return { kind: 'navigate', destination: 'mine', restore: context.personalReturn() };
    }
    if (section === 'home') return { kind: 'confirm-exit' };
    return { kind: 'navigate', destination: 'home' };
  },
  sectionLabel: (name, libraryKind) => {
    if (name === 'history' && libraryKind === 'favorites') return t('nav.favorites');
    const alias = tvAliasKeys[name];
    return alias ? t(alias) : sectionLabels[name];
  },
  rootDestination(context) {
    const section = context.section();
    if (section === 'search') return context.searchSource();
    if (section === 'calendar') return 'discover';
    if (personalSections.has(section)) return 'mine';
    return 'home';
  },
});
