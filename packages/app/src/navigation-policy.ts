import { t, type TranslationKey } from 'nsh/i18n';
import type { ProductTarget } from '../../ui/src/index';
import { sectionLabels } from './sections';
import { windowVisible } from './window-visibility';

import type { Route, Section } from './store';

export type BackContext = {
  routes: () => readonly Route[];
  section: () => Section;
  searchSource: () => Section;
  searchReturn: () => (() => void) | undefined;
  searchFromCategory: () => boolean;
  personalReturn: () => (() => void) | undefined;
  libraryKind: () => 'history' | 'favorites';
};

export type BackDecision =
  | { kind: 'navigate'; destination: Section; restore?: () => void }
  | { kind: 'confirm-exit' };

type PolicyContext = {
  route: () => Route | undefined;
  section: () => Section;
  lifecycle: () => string;
};

export type TargetPolicySpec = {
  target: ProductTarget;
  updatePresentation: 'dialog' | 'settings';
  suggestionsActive: (context: PolicyContext) => boolean;
  decideBack: (context: BackContext) => BackDecision;
  sectionLabel: (name: Section, libraryKind: 'history' | 'favorites') => string;
  rootDestination: (context: BackContext) => Section;
};

export type TargetPolicy = Omit<TargetPolicySpec, 'sectionLabel' | 'rootDestination'> & {
  backLabel: (context: BackContext) => string;
};

/** The store owns these callbacks; this pure ordering keeps overlay behavior before target policy. */
export type BackPreflight = {
  calendarBack: () => boolean;
  playing: () => boolean;
  playerBack?: () => void;
  navDepth: () => number;
};

export type BackPreflightPlan =
  | { kind: 'handled' }
  | { kind: 'player'; run: () => void }
  | { kind: 'pop' }
  | { kind: 'target' };

/** Preserve the existing calendar → player → stack ordering before target-specific root behavior. */
export function resolveBackPreflight(preflight: BackPreflight): BackPreflightPlan {
  if (preflight.calendarBack()) return { kind: 'handled' };
  if (preflight.playing() && preflight.playerBack) {
    return { kind: 'player', run: preflight.playerBack };
  }
  if (preflight.navDepth() > 1) return { kind: 'pop' };
  return { kind: 'target' };
}

const routeLabelKeys: Record<Exclude<Route['name'], 'browse'>, TranslationKey> = {
  detail: 'nav.route.detail',
  actor: 'nav.route.actor',
  player: 'nav.route.player',
  account: 'nav.route.account',
  settings: 'nav.route.settings',
  stats: 'nav.route.stats',
};
const routeLabelFor = (name: Exclude<Route['name'], 'browse'>) => t(routeLabelKeys[name]);

/** Build the neutral policy surface without importing either target composition. */
export function createTargetPolicy(spec: TargetPolicySpec): TargetPolicy {
  return {
    target: spec.target,
    updatePresentation: spec.updatePresentation,
    suggestionsActive: spec.suggestionsActive,
    decideBack: spec.decideBack,
    backLabel(context) {
      const previous = context.routes().at(-2);
      const label = (name: Section) => spec.sectionLabel(name, context.libraryKind());
      const destination = previous
        ? previous.name === 'browse'
          ? label(context.section())
          : routeLabelFor(previous.name)
        : label(spec.rootDestination(context));
      return t('nav.backTo', { destination });
    },
  };
}

const personalSections = new Set<Section>([
  'history',
  'following',
  'reservations',
  'notifications',
]);

const compatibilitySectionLabel =
  (target: ProductTarget) => (name: Section, libraryKind: 'history' | 'favorites') => {
    if (name === 'history' && libraryKind === 'favorites') return t('nav.favorites');
    if (target === 'tv') {
      if (name === 'home') return t('nav.featured');
      if (name === 'search') return t('nav.search');
      if (name === 'rankings') return t('nav.rankingsTv');
    }
    return sectionLabels[name];
  };

/** Compatibility factory for existing createStore(target, ...) tests and neutral previews. */
export function createCompatibilityPolicy(target: ProductTarget): TargetPolicy {
  const tv = target === 'tv';
  return createTargetPolicy({
    target,
    updatePresentation: tv ? 'dialog' : 'settings',
    suggestionsActive(context) {
      return (
        context.route()?.name === 'browse'
        && (target === 'desktop' || context.section() === 'search')
        && windowVisible(context.lifecycle())
      );
    },
    decideBack(context) {
      const section = context.section();
      if (section === 'search' && (context.searchSource() === 'discover' || tv)) {
        return {
          kind: 'navigate',
          destination: context.searchSource(),
          restore: context.searchReturn(),
        };
      }
      if (tv && section === 'calendar') return { kind: 'navigate', destination: 'discover' };
      if (tv && personalSections.has(section)) {
        return {
          kind: 'navigate',
          destination: 'mine',
          restore: context.personalReturn(),
        };
      }
      if (tv && section === 'home') return { kind: 'confirm-exit' };
      return { kind: 'navigate', destination: 'home' };
    },
    sectionLabel: compatibilitySectionLabel(target),
    rootDestination(context) {
      if (context.searchFromCategory()) return 'discover';
      if (tv) {
        const section = context.section();
        if (section === 'search') return context.searchSource();
        if (section === 'calendar') return 'discover';
        if (personalSections.has(section)) return 'mine';
      }
      return 'home';
    },
  });
}
