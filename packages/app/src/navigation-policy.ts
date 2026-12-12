import type { ProductTarget } from '@hongguo/ui';
import { sectionLabels } from './sections';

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
  if (preflight.playing() && preflight.playerBack)
    return { kind: 'player', run: preflight.playerBack };
  if (preflight.navDepth() > 1) return { kind: 'pop' };
  return { kind: 'target' };
}

const routeLabels: Record<Exclude<Route['name'], 'browse'>, string> = {
  detail: '详情',
  actor: '演员作品',
  player: '播放',
  account: '账号',
  settings: '设置',
};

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
      if (previous)
        return `返回${previous.name === 'browse' ? label(context.section()) : routeLabels[previous.name]}`;
      return `返回${label(spec.rootDestination(context))}`;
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
    if (name === 'history' && libraryKind === 'favorites') return '收藏';
    if (target === 'tv')
      return (
        (
          {
            home: '精选',
            search: '搜索',
            rankings: '榜单',
          } as Partial<Record<Section, string>>
        )[name] ?? sectionLabels[name]
      );
    return name === 'home'
      ? '发现'
      : name === 'discover'
        ? '找剧'
        : name === 'search'
          ? '搜索'
          : name === 'calendar'
            ? '上新日历'
            : name === 'rankings'
              ? '排行榜'
              : name === 'history'
                ? '观看记录'
                : name === 'following'
                  ? '追更'
                  : name === 'reservations'
                    ? '预约'
                    : name === 'notifications'
                      ? '更新提醒'
                      : '我的';
  };

/** Compatibility factory for existing createStore(target, ...) tests and neutral previews. */
export function createCompatibilityPolicy(target: ProductTarget): TargetPolicy {
  const tv = target === 'tv';
  return createTargetPolicy({
    target,
    updatePresentation: tv ? 'dialog' : 'settings',
    suggestionsActive(context) {
      return (
        context.route()?.name === 'browse' &&
        (target === 'desktop' || context.section() === 'search') &&
        context.lifecycle() === 'active'
      );
    },
    decideBack(context) {
      const section = context.section();
      if (section === 'search' && (context.searchSource() === 'discover' || tv))
        return {
          kind: 'navigate',
          destination: context.searchSource(),
          restore: context.searchReturn(),
        };
      if (tv && section === 'calendar') return { kind: 'navigate', destination: 'discover' };
      if (tv && personalSections.has(section))
        return {
          kind: 'navigate',
          destination: 'mine',
          restore: context.personalReturn(),
        };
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
