import { t, type TranslationKey } from 'nsh/i18n';

import type { Route, Section } from './store';

/** Product names of the browse sections; the rail, the page headings and the back entries share them. */
export const sectionLabels: Record<Section, string> = {
  get home() {
    return t('nav.discover');
  },
  get mine() {
    return t('nav.mine');
  },
  get discover() {
    return t('nav.browse');
  },
  // Search is its own destination even though it is opened from 找剧: naming it 找剧 too made the
  // page title and the rail current state the same word, and a back entry that pointed at 找剧 read
  // as if it went nowhere.
  get search() {
    return t('nav.search');
  },
  get history() {
    return t('nav.history');
  },
  get following() {
    return t('nav.following');
  },
  get reservations() {
    return t('nav.reservations');
  },
  get notifications() {
    return t('nav.notifications');
  },
  get rankings() {
    return t('nav.rankings');
  },
  get calendar() {
    return t('nav.calendar');
  },
};

/** The page a stacked route returns to, named by what the reader sees there. */
const routeLabelKeys: Record<Exclude<Route['name'], 'browse'>, TranslationKey> = {
  detail: 'nav.route.detail',
  actor: 'nav.route.actor',
  player: 'nav.route.player',
  account: 'nav.route.account',
  settings: 'nav.route.settings',
  stats: 'nav.route.stats',
};
const routeLabelFor = (name: Exclude<Route['name'], 'browse'>) => t(routeLabelKeys[name]);

/**
 * The back entry names its destination the way `store.back()` resolves it: the previous route
 * for a stacked page, or the section the browse root returns to.
 */
export function backLabelFor(
  routes: readonly Route[],
  section: Section,
  searchFromCategory: boolean,
  target: 'desktop' | 'tv' = 'desktop',
  rootDestination?: Section,
  libraryKind: 'history' | 'favorites' = 'history',
) {
  const label = (name: Section) => {
    if (name === 'history' && libraryKind === 'favorites') return t('nav.favorites');
    if (target === 'tv') {
      if (name === 'home') return t('nav.featured');
      if (name === 'search') return t('nav.search');
      if (name === 'rankings') return t('nav.rankingsTv');
    }
    return sectionLabels[name];
  };
  const previous = routes.length > 1 ? routes[routes.length - 2] : undefined;
  const destination = previous
    ? previous.name === 'browse'
      ? label(section)
      : routeLabelFor(previous.name)
    : label(rootDestination ?? (searchFromCategory ? 'discover' : 'home'));
  return t('nav.backTo', { destination });
}
