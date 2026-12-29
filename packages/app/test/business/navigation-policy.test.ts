import { expect, test } from 'nsh/test';
import { t } from 'nsh/i18n';
import { configureTransport } from '../../../core-client/src/index';
import { createDesktopStore, desktopNavigationPolicy } from '../../src/desktop/navigation';
import { createMobileNavigationPolicy, createMobileStore } from '../../src/mobile/navigation';
import {
  type BackContext,
  type BackDecision,
  resolveBackPreflight,
  type TargetPolicy,
} from '../../src/navigation-policy';
import {
  createStore,
  type NavigationSource,
  type Route,
  type Section,
  type Store,
} from '../../src/store';
import { createTvStore, tvNavigationPolicy } from '../../src/tv/navigation';
import { createTvPresentation, type TvPresentation } from '../../src/tv/presentation';
import { settle, withLocale } from './support';

type State = {
  routes: { name: string }[];
  section: Section;
  searchSource: Section;
  searchReturn?: NavigationSource;
  searchFromCategory: boolean;
  personalReturn?: NavigationSource;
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

function configureNavigationFixture() {
  const calls: string[] = [];
  configureTransport({
    mediaOrigin: 'http://127.0.0.1:1',
    async request(path) {
      calls.push(path);
      if (path === '/api/v1/account') {
        return {
          logged_in: false,
          owner_id: '',
          owner_epoch: 'a'.repeat(32),
          sync: { state: 'local', pending: 0 },
          qr_login_available: false,
          phone_login_available: false,
        };
      }
      if (path === '/api/v1/library') return { owner_id: '', entries: [], favorites: [] };
      if (path === '/api/v1/providers') return { providers: [] };
      return { items: [], guesses: [], boards: [], filters: [], has_more: false };
    },
  });
  return calls;
}

/** An explicit test-only TV factory exercises required policy injection, not a default policy. */
function createInjectedPolicyStore(policy: TargetPolicy) {
  let presentation: TvPresentation;
  const store: Store = createStore({
    target: 'tv',
    policy,
    defaultAutoUpdate: true,
    presentation: {
      focusSearchInput: () => presentation.focusSearchInput(),
      blurSearchInput: () => presentation.blurSearchInput(),
      focusPrimary: () => presentation.focusPrimary(),
      focusSettings: () => presentation.focusSettings(),
      restoreFocus: () => presentation.restoreFocus(),
      rememberSource: (restore) => presentation.rememberSource(restore),
      captureSource: (restore) => presentation.captureSource(restore),
      restoreSource: (source) => presentation.restoreSource(source),
      clearSources: () => presentation.clearSources(),
      confirmExit: () => presentation.confirmExit(),
      openUpdatesEntry: (restore) => store.settingsPage(restore),
      openLibrary() {},
    },
  });
  presentation = createTvPresentation(store);
  return Object.assign(store, { presentation });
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
    const restoreSearch: NavigationSource = { navigationSource: true };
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
    state.personalReturn = { navigationSource: true };
    decision = navigate(tv.decideBack(context(state)));
    expect(decision.destination).toBe('mine');
    expect(decision.restore).toBe(state.personalReturn);

    state.section = 'home';
    state.personalReturn = undefined;
    expect(tv.decideBack(context(state))).toEqual({ kind: 'confirm-exit' });
    expect(tv.loginDestination()).toEqual({ name: 'account', openLogin: true });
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

  test('each target explicitly owns every root back destination, label and suggestions scope', () => {
    type Destination = Section | 'exit';
    const cases: [Section, Section, boolean, Destination, Destination, Destination][] = [
      ['home', 'home', false, 'home', 'exit', 'exit'],
      ['search', 'discover', true, 'discover', 'discover', 'discover'],
      ['search', 'home', false, 'home', 'home', 'home'],
      ['calendar', 'home', false, 'home', 'discover', 'discover'],
      ['history', 'home', false, 'home', 'mine', 'home'],
      ['following', 'home', false, 'home', 'mine', 'history'],
      ['reservations', 'home', false, 'home', 'mine', 'mine'],
      ['notifications', 'home', false, 'home', 'mine', 'mine'],
      ['rankings', 'home', false, 'home', 'home', 'discover'],
      ['discover', 'home', false, 'home', 'home', 'home'],
      ['mine', 'home', false, 'home', 'home', 'home'],
    ];
    const mobile = createMobileNavigationPolicy(true);
    const destination = (decision: BackDecision): Destination =>
      decision.kind === 'confirm-exit' ? 'exit' : decision.destination;
    for (
      const [section, searchSource, searchFromCategory, desktopBack, tvBack, mobileBack] of cases
    ) {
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
      expect(destination(desktopNavigationPolicy.decideBack(ctx))).toBe(desktopBack);
      expect(destination(tvNavigationPolicy.decideBack(ctx))).toBe(tvBack);
      expect(destination(mobile.decideBack(ctx))).toBe(mobileBack);
      const desktopLabel = desktopBack === 'discover' ? t('nav.browse') : t('nav.discover');
      const tvLabel = tvBack === 'discover'
        ? t('nav.browse')
        : tvBack === 'mine'
        ? t('nav.mine')
        : t('nav.featured');
      const mobileLabel = mobileBack === 'discover'
        ? t('nav.browse')
        : mobileBack === 'mine'
        ? t('nav.mine')
        : mobileBack === 'history'
        ? t('nav.favorites')
        : t('mobile.tabs.home');
      expect(desktopNavigationPolicy.backLabel(ctx)).toBe(
        t('nav.backTo', { destination: desktopLabel }),
      );
      expect(tvNavigationPolicy.backLabel(ctx)).toBe(t('nav.backTo', { destination: tvLabel }));
      expect(mobile.backLabel(ctx)).toBe(t('nav.backTo', { destination: mobileLabel }));
      const active = {
        route: (): Route => ({ name: 'browse' }),
        section: () => section,
        lifecycle: () => 'active',
      };
      expect(desktopNavigationPolicy.suggestionsActive(active)).toBe(true);
      expect(tvNavigationPolicy.suggestionsActive(active)).toBe(section === 'search');
      expect(mobile.suggestionsActive(active)).toBe(section === 'search');
    }
    const root: State = {
      routes: [{ name: 'browse' }],
      section: 'home',
      searchSource: 'home',
      searchFromCategory: false,
      libraryKind: 'history',
    };
    expect(createMobileNavigationPolicy(false).decideBack(context(root))).toEqual({
      kind: 'navigate',
      destination: 'home',
      restore: undefined,
    });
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

  test('the store delegates back, labels and suggestions to its required policy and updates to its presentation port', () => {
    configureNavigationFixture();
    const decisions: string[][] = [];
    const policy: TargetPolicy = {
      loginDestination: () => ({ name: 'account-login' }),
      suggestionsActive(context) {
        decisions.push(['suggestions', context.section(), context.lifecycle()]);
        return context.section() === 'search';
      },
      decideBack(context): BackDecision {
        decisions.push(['back', context.section(), context.searchSource()]);
        return context.section() === 'discover'
          ? { kind: 'confirm-exit' }
          : { kind: 'navigate', destination: 'discover' };
      },
      backLabel(context) {
        return `label:${context.section()}`;
      },
    };
    const store = createInjectedPolicyStore(policy);
    store.navigate('home');
    store.back();
    expect(store.section()).toBe('discover');
    expect(store.backLabel()).toBe('label:discover');
    store.back();
    expect(store.presentation.exitConfirmation()).toBe(true);
    store.openUpdatesEntry();
    expect(store.presentation.updateDialogOpen()).toBe(false);
    expect(store.nav.routes().at(-1)?.name).toBe('settings');
    expect(decisions).toEqual([
      ['suggestions', 'home', 'active'],
      ['back', 'home', 'home'],
      ['suggestions', 'discover', 'active'],
      ['back', 'discover', 'home'],
    ]);
    const origin = store.nav.routes().at(-1);
    store.accountLoginPage();
    expect(store.nav.routes().at(-1)?.name).toBe('account-login');
    store.completeAccountLogin();
    expect(store.nav.routes().at(-1)).toBe(origin);
  });

  test('real target factories own update and root-exit presentation without another business store', () => {
    configureNavigationFixture();
    const desktop = createDesktopStore();
    const desktopRoot = desktop.nav.routes()[0];
    desktop.openUpdatesEntry();
    expect(desktop.nav.routes().at(-1)).toEqual({ name: 'settings', panel: 'about' });
    expect(desktop.nav.routes()[0]).toBe(desktopRoot);

    const tv = createTvStore();
    const tvRoot = tv.nav.routes()[0];
    let restored = 0;
    tv.openUpdatesEntry(() => restored++);
    expect(tv.presentation.updateDialogOpen()).toBe(true);
    expect(tv.nav.routes()).toEqual([tvRoot]);
    tv.presentation.closeUpdateDialog();
    expect(restored).toBe(1);
    tv.presentation.closeUpdateDialog();
    expect(restored).toBe(1);
    tv.presentation.promptUpdateDialog();
    expect(tv.presentation.updateDialogOpen()).toBe(true);
    tv.presentation.closeUpdateDialog();
    tv.presentation.promptUpdateDialog();
    expect(tv.presentation.updateDialogOpen()).toBe(false);
    tv.back();
    expect(tv.presentation.exitConfirmation()).toBe(true);

    const mobile = createMobileStore({ canExit: true });
    mobile.back();
    expect(mobile.presentation.exitConfirmation()).toBe(true);
    mobile.openLibrary('favorites');
    expect(mobile.presentation.libraryTab()).toBe('favorites');
    expect(mobile.libraryKind()).toBe('favorites');
    mobile.presentation.setLibraryTab('following');
    expect(mobile.presentation.libraryTab()).toBe('following');
    expect(mobile.libraryKind()).toBe('favorites');
    mobile.presentation.setLibraryManaging(true);
    expect(mobile.presentation.libraryManaging()).toBe(true);
    mobile.openUpdatesEntry();
    expect(mobile.nav.routes().at(-1)?.name).toBe('settings');
  });

  test('account navigation uses the target login destination without an eager account read', async () => {
    const factories = [
      { create: createDesktopStore, login: { name: 'account', openLogin: true } },
      { create: createTvStore, login: { name: 'account', openLogin: true } },
      { create: () => createMobileStore({ canExit: false }), login: { name: 'account-login' } },
    ];
    for (const target of factories) {
      const calls = configureNavigationFixture();
      const store = target.create();
      await settle();
      calls.length = 0;
      store.accountPage();
      const origin = store.nav.routes().at(-1);
      expect(origin).toEqual({ name: 'account' });
      store.accountPage(undefined, { openLogin: true });
      expect(store.nav.routes().at(-1)).toEqual(target.login);
      store.completeAccountLogin();
      expect(store.nav.routes().at(-1)).toBe(origin);
      expect(calls.filter((path) => path === '/api/v1/account')).toEqual([]);
    }
  });

  test('login Back cancels its exact current route once and stale unregister cannot clear its replacement', () => {
    configureNavigationFixture();
    const store = createMobileStore({ canExit: false });
    const origin = store.nav.routes().at(-1);
    store.accountLoginPage();
    const login = store.nav.routes().at(-1)!;
    const events: string[] = [];
    const stale = store.registerAccountLoginBack(() => events.push('stale'), login);
    const current = store.registerAccountLoginBack(() => events.push('current'), login);
    stale();
    const nested: Route = { name: 'account-login' };
    store.nav.push(nested);
    store.registerAccountLoginBack(() => events.push('nested'), nested);
    store.back();
    expect(events).toEqual(['nested']);
    expect(store.nav.routes().at(-1)).toBe(login);
    store.back();
    expect(events).toEqual(['nested', 'current']);
    expect(store.nav.routes().at(-1)).toBe(origin);
    store.back();
    expect(events).toEqual(['nested', 'current']);
    current();
  });

  test('successful login returns to its retained exact origin and bypasses cancellation', () => {
    configureNavigationFixture();
    const store = createMobileStore({ canExit: false });
    store.settingsPage();
    const origin = store.nav.routes().at(-1)!;
    store.accountLoginPage();
    const login = store.nav.routes().at(-1)!;
    let cancelled = 0;
    store.registerAccountLoginBack(() => cancelled++);
    store.nav.push({ name: 'stats' });
    store.completeAccountLogin();
    expect(store.nav.routes().at(-1)?.name).toBe('stats');
    expect(store.nav.routes().includes(login)).toBe(true);
    store.nav.pop();
    store.completeAccountLogin();
    expect(store.nav.routes().at(-1)).toBe(origin);
    expect(cancelled).toBe(0);
    store.completeAccountLogin();
    expect(store.nav.routes().at(-1)).toBe(origin);
    expect(cancelled).toBe(0);
  });

  test('login completion never pops a same-name replacement or substitutes a missing origin', () => {
    for (const replace of ['destination', 'origin'] as const) {
      configureNavigationFixture();
      const store = createMobileStore({ canExit: false });
      const root = store.nav.routes()[0]!;
      store.settingsPage();
      store.accountLoginPage();
      const destination = store.nav.routes().at(-1)!;
      let cancelled = 0;
      store.registerAccountLoginBack(() => cancelled++);
      if (replace === 'destination') {
        store.nav.replace({ name: 'account-login' });
      } else {
        store.nav.setRoutes([root, { name: 'settings' }, destination]);
      }
      const retained = [...store.nav.routes()];
      store.completeAccountLogin();
      expect(store.nav.routes()).toEqual(retained);
      expect(store.nav.routes().at(-1)).toBe(retained.at(-1));
      expect(cancelled).toBe(0);
    }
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
