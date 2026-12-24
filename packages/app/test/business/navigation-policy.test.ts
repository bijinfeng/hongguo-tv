import { expect, test } from 'nsh/test';
import { desktopNavigationPolicy } from '../../src/desktop/navigation';
import {
  type BackContext,
  type BackDecision,
  createCompatibilityPolicy,
  resolveBackPreflight,
} from '../../src/navigation-policy';
import { createStore, type Route, type Section } from '../../src/store';
import { tvNavigationPolicy } from '../../src/tv/navigation';
import { withLocale } from './support';

type State = {
  routes: { name: string }[];
  section: Section;
  searchSource: Section;
  searchReturn?: () => void;
  searchFromCategory: boolean;
  personalReturn?: () => void;
  libraryKind: 'history' | 'favorites';
};

function context(state: State): BackContext {
  return {
    routes: () => state.routes as unknown as Route[],
    section: () => state.section,
    searchSource: () => state.searchSource,
    searchReturn: () => state.searchReturn,
    searchFromCategory: () => state.searchFromCategory,
    personalReturn: () => state.personalReturn,
    libraryKind: () => state.libraryKind,
  };
}

function navigate(decision: BackDecision) {
  expect(decision.kind).toBe('navigate');
  if (decision.kind !== 'navigate') throw new Error('expected a navigate decision');
  return decision;
}

export function registerNavigationPolicyTests() {
  test('target policy reads changing back context instead of retaining the first route intent', () => {
    const state: State = {
      routes: [{ name: 'browse' }],
      section: 'search',
      searchSource: 'discover',
      searchReturn: undefined,
      searchFromCategory: true,
      personalReturn: undefined,
      libraryKind: 'history',
    };
    const tv = tvNavigationPolicy;
    const restoreSearch = () => {};
    state.searchReturn = restoreSearch;

    let decision = navigate(tv.decideBack(context(state)));
    expect(decision.destination).toBe('discover');
    expect(decision.restore).toBe(restoreSearch);

    state.searchSource = 'home';
    state.searchFromCategory = false;
    decision = navigate(tv.decideBack(context(state)));
    expect(decision.destination).toBe('home');
    expect(decision.restore).toBe(restoreSearch);

    state.section = 'history';
    state.personalReturn = () => {};
    decision = navigate(tv.decideBack(context(state)));
    expect(decision.destination).toBe('mine');
    expect(decision.restore).toBe(state.personalReturn);

    state.section = 'home';
    state.personalReturn = undefined;
    expect(tv.decideBack(context(state))).toEqual({ kind: 'confirm-exit' });
    expect(tv.updatePresentation).toBe('dialog');
  });

  test('back labels follow route replacement and target-specific section aliases', () =>
    withLocale('zh', () => {
      const state: State = {
        routes: [{ name: 'browse' }, { name: 'detail' }, { name: 'player' }],
        section: 'rankings',
        searchSource: 'home',
        searchReturn: undefined,
        searchFromCategory: false,
        personalReturn: undefined,
        libraryKind: 'history',
      };
      const tv = tvNavigationPolicy;
      expect(tv.backLabel(context(state))).toBe('返回详情');

      state.routes = [{ name: 'browse' }, { name: 'detail' }];
      expect(tv.backLabel(context(state))).toBe('返回榜单');

      state.routes = [{ name: 'browse' }];
      state.section = 'rankings';
      expect(tv.backLabel(context(state))).toBe('返回精选');
      state.section = 'calendar';
      expect(tv.backLabel(context(state))).toBe('返回找剧');
      state.libraryKind = 'favorites';
      state.section = 'history';
      expect(tv.backLabel(context(state))).toBe('返回我的');
    }));

  test('production target policies match the shared compatibility decisions for every root section', () => {
    const cases: [Section, Section, boolean][] = [
      ['home', 'home', false],
      ['search', 'discover', true],
      ['search', 'home', false],
      ['calendar', 'home', false],
      ['history', 'home', false],
      ['following', 'home', false],
      ['reservations', 'home', false],
      ['notifications', 'home', false],
      ['rankings', 'home', false],
      ['discover', 'home', false],
    ];
    for (const target of ['desktop', 'tv'] as const) {
      const production = target === 'tv' ? tvNavigationPolicy : desktopNavigationPolicy;
      const compatibility = createCompatibilityPolicy(target);
      for (const [section, searchSource, searchFromCategory] of cases) {
        const current: State = {
          routes: [{ name: 'browse' }],
          section,
          searchSource,
          searchReturn: undefined,
          searchFromCategory,
          personalReturn: undefined,
          libraryKind: 'favorites',
        };
        const ctx = context(current);
        expect(production.decideBack(ctx)).toEqual(compatibility.decideBack(ctx));
        expect(production.backLabel(ctx)).toBe(compatibility.backLabel(ctx));
        expect(production.updatePresentation).toBe(compatibility.updatePresentation);
        expect(
          production.suggestionsActive({
            route: () => ({ name: 'browse' }),
            section: () => section,
            lifecycle: () => 'active',
          }),
        ).toBe(
          compatibility.suggestionsActive({
            route: () => ({ name: 'browse' }),
            section: () => section,
            lifecycle: () => 'active',
          }),
        );
      }
    }
  });

  test('suggestions policy follows route, section and lifecycle getters', () => {
    const state = { route: { name: 'browse' }, section: 'home' as Section, lifecycle: 'active' };
    const desktop = desktopNavigationPolicy;
    const tv = tvNavigationPolicy;
    const read = (policy: typeof desktop) =>
      policy.suggestionsActive({
        route: () => state.route as Route,
        section: () => state.section,
        lifecycle: () => state.lifecycle,
      });

    expect(read(desktop)).toBe(true);
    expect(read(tv)).toBe(false);
    state.section = 'search';
    expect(read(tv)).toBe(true);
    state.route = { name: 'detail' };
    expect(read(desktop)).toBe(false);
    state.route = { name: 'browse' };
    state.lifecycle = 'inactive';
    expect(read(tv)).toBe(true);
    state.lifecycle = 'background';
    expect(read(tv)).toBe(false);
  });

  test('the store delegates root back, labels, update presentation and suggestions to the injected policy', () => {
    const decisions: string[][] = [];
    const policy = {
      target: 'tv' as const,
      updatePresentation: 'settings' as const,
      suggestionsActive(context: { section: () => Section; lifecycle: () => string }) {
        decisions.push(['suggestions', context.section(), context.lifecycle()]);
        return context.section() === 'search';
      },
      decideBack(context: BackContext): BackDecision {
        decisions.push(['back', context.section(), context.searchSource()]);
        return context.section() === 'discover'
          ? { kind: 'confirm-exit' }
          : { kind: 'navigate', destination: 'discover' };
      },
      backLabel(context: BackContext) {
        return `label:${context.section()}`;
      },
    };
    const store = createStore('tv', undefined, undefined, policy);
    store.navigate('home');
    store.back();
    expect(store.section()).toBe('discover');
    expect(store.backLabel()).toBe('label:discover');
    store.back();
    expect(store.exitConfirmation()).toBe(true);
    store.openUpdatesEntry();
    expect(store.updateDialogOpen()).toBe(false);
    expect(store.nav.routes().at(-1)?.name).toBe('settings');
    expect(decisions).toEqual([
      ['suggestions', 'home', 'active'],
      ['back', 'home', 'home'],
      ['suggestions', 'discover', 'active'],
      ['back', 'discover', 'home'],
    ]);
  });

  test('store-owned calendar/player/stack preflight keeps overlay ordering', () => {
    let calendarHandled = false;
    let playing = true;
    let playerCalls = 0;
    let depth = 1;
    const preflight = () =>
      resolveBackPreflight({
        calendarBack: () => calendarHandled,
        playing: () => playing,
        playerBack: () => {
          playerCalls++;
        },
        navDepth: () => depth,
      });

    expect(preflight().kind).toBe('player');
    const playerPlan = preflight();
    if (playerPlan.kind === 'player') playerPlan.run();
    expect(playerCalls).toBe(1);

    calendarHandled = true;
    expect(preflight().kind).toBe('handled');
    calendarHandled = false;
    playing = false;
    depth = 2;
    expect(preflight().kind).toBe('pop');
    depth = 1;
    expect(preflight().kind).toBe('target');
  });
}
