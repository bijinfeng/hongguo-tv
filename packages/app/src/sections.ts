import { t } from 'nsh/i18n';

import type { Section } from './store';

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
