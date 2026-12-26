import { t } from 'nsh/i18n';
import { type BackContext, createTargetPolicy } from '../navigation-policy';
import { sectionLabels } from '../sections';
import { windowVisible } from '../window-visibility';
import type { Section } from '../store';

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
  target: 'mobile',
  updatePresentation: 'settings',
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
