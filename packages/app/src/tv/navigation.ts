import { createTargetPolicy } from '../navigation-policy';
import { sectionLabels } from '../sections';

const personalSections = new Set(['history', 'following', 'reservations', 'notifications']);
const tvAliases: Partial<Record<keyof typeof sectionLabels, string>> = {
  home: '精选',
  rankings: '榜单',
};

/** TV policy: remote navigation owns Mine/exit roots and opens updates in place. */
export const tvNavigationPolicy = createTargetPolicy({
  target: 'tv',
  updatePresentation: 'dialog',
  suggestionsActive: (context) =>
    context.route()?.name === 'browse' &&
    context.section() === 'search' &&
    context.lifecycle() === 'active',
  decideBack(context) {
    const section = context.section();
    if (section === 'search')
      return {
        kind: 'navigate',
        destination: context.searchSource(),
        restore: context.searchReturn(),
      };
    if (section === 'calendar') return { kind: 'navigate', destination: 'discover' };
    if (personalSections.has(section))
      return { kind: 'navigate', destination: 'mine', restore: context.personalReturn() };
    if (section === 'home') return { kind: 'confirm-exit' };
    return { kind: 'navigate', destination: 'home' };
  },
  sectionLabel: (name, libraryKind) =>
    name === 'history' && libraryKind === 'favorites'
      ? '收藏'
      : (tvAliases[name] ?? sectionLabels[name]),
  rootDestination(context) {
    const section = context.section();
    if (section === 'search') return context.searchSource();
    if (section === 'calendar') return 'discover';
    if (personalSections.has(section)) return 'mine';
    return 'home';
  },
});
