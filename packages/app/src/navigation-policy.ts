import { t, type TranslationKey } from 'nsh/i18n';
import type { NavigationSource, Route, Section } from './store';

export type BackContext = {
  routes: () => readonly Route[];
  section: () => Section;
  searchSource: () => Section;
  searchReturn: () => NavigationSource | undefined;
  searchFromCategory: () => boolean;
  personalReturn: () => NavigationSource | undefined;
  libraryKind: () => 'history' | 'favorites';
};

export type BackDecision =
  | { kind: 'navigate'; destination: Section; restore?: NavigationSource }
  | { kind: 'confirm-exit' };

type PolicyContext = {
  route: () => Route | undefined;
  section: () => Section;
  lifecycle: () => string;
};

export type LoginDestination = Extract<Route, { name: 'account' | 'account-login' }>;

export type TargetPolicySpec = {
  /** Authentication is a destination; the target decides whether it is a page or account entry. */
  loginDestination: () => LoginDestination;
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
  'account-login': 'nav.route.account',
  settings: 'nav.route.settings',
  stats: 'nav.route.stats',
};
const routeLabelFor = (name: Exclude<Route['name'], 'browse'>) => t(routeLabelKeys[name]);

/** Build the neutral policy surface without importing either target composition. */
export function createTargetPolicy(spec: TargetPolicySpec): TargetPolicy {
  return {
    loginDestination: spec.loginDestination,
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
