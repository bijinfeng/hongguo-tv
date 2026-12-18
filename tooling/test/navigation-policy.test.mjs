import assert from 'node:assert/strict';
import { i18nURL } from './i18n-mock.mjs';
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'nsh/i18n') return { url: i18nURL, shortCircuit: true };
    if (
      specifier.startsWith('./') &&
      !specifier.endsWith('.ts') &&
      context.parentURL?.includes('/packages/')
    )
      return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});
import { registerHooks } from 'node:module';
import test from 'node:test';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && !specifier.endsWith('.ts'))
      return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});

const { createCompatibilityPolicy, resolveBackPreflight } =
  await import('../../packages/app/src/navigation-policy.ts');
const { desktopNavigationPolicy } = await import('../../packages/app/src/desktop/navigation.ts');
const { tvNavigationPolicy } = await import('../../packages/app/src/tv/navigation.ts');

function context(state) {
  return {
    routes: () => state.routes,
    section: () => state.section,
    searchSource: () => state.searchSource,
    searchReturn: () => state.searchReturn,
    searchFromCategory: () => state.searchFromCategory,
    personalReturn: () => state.personalReturn,
    libraryKind: () => state.libraryKind,
  };
}

test('target policy reads changing back context instead of retaining the first route intent', () => {
  const state = {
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

  let decision = tv.decideBack(context(state));
  assert.equal(decision.kind, 'navigate');
  assert.equal(decision.destination, 'discover');
  assert.equal(decision.restore, restoreSearch);

  state.searchSource = 'home';
  state.searchFromCategory = false;
  decision = tv.decideBack(context(state));
  assert.equal(decision.destination, 'home');
  assert.equal(decision.restore, restoreSearch);

  state.section = 'history';
  state.personalReturn = () => {};
  decision = tv.decideBack(context(state));
  assert.equal(decision.destination, 'mine');
  assert.equal(decision.restore, state.personalReturn);

  state.section = 'home';
  state.personalReturn = undefined;
  decision = tv.decideBack(context(state));
  assert.deepEqual(decision, { kind: 'confirm-exit' });
  assert.equal(tv.updatePresentation, 'dialog');
});

test('back labels follow route replacement and target-specific section aliases', () => {
  const state = {
    routes: [{ name: 'browse' }, { name: 'detail' }, { name: 'player' }],
    section: 'rankings',
    searchSource: 'home',
    searchReturn: undefined,
    searchFromCategory: false,
    personalReturn: undefined,
    libraryKind: 'history',
  };
  const tv = tvNavigationPolicy;
  assert.equal(tv.backLabel(context(state)), '返回详情');

  state.routes = [{ name: 'browse' }, { name: 'detail' }];
  assert.equal(tv.backLabel(context(state)), '返回榜单');

  state.routes = [{ name: 'browse' }];
  state.section = 'rankings';
  assert.equal(tv.backLabel(context(state)), '返回精选');
  state.section = 'calendar';
  assert.equal(tv.backLabel(context(state)), '返回找剧');
  state.libraryKind = 'favorites';
  state.section = 'history';
  assert.equal(tv.backLabel(context(state)), '返回我的');
});

test('production target policies match the shared compatibility decisions for every root section', () => {
  const cases = [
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
  for (const target of ['desktop', 'tv']) {
    const production = target === 'tv' ? tvNavigationPolicy : desktopNavigationPolicy;
    const compatibility = createCompatibilityPolicy(target);
    for (const [section, searchSource, searchFromCategory] of cases) {
      const current = {
        routes: [{ name: 'browse' }],
        section,
        searchSource,
        searchReturn: undefined,
        searchFromCategory,
        personalReturn: undefined,
        libraryKind: 'favorites',
      };
      const ctx = context(current);
      assert.deepEqual(
        production.decideBack(ctx),
        compatibility.decideBack(ctx),
        `${target}:${section}`,
      );
      assert.equal(production.backLabel(ctx), compatibility.backLabel(ctx), `${target}:${section}`);
      assert.equal(production.updatePresentation, compatibility.updatePresentation, target);
      assert.equal(
        production.suggestionsActive({
          route: () => ({ name: 'browse' }),
          section: () => section,
          lifecycle: () => 'active',
        }),
        compatibility.suggestionsActive({
          route: () => ({ name: 'browse' }),
          section: () => section,
          lifecycle: () => 'active',
        }),
        `${target}:${section}`,
      );
    }
  }
});

test('suggestions policy follows route, section and lifecycle getters', () => {
  const state = { route: { name: 'browse' }, section: 'home', lifecycle: 'active' };
  const desktop = desktopNavigationPolicy;
  const tv = tvNavigationPolicy;
  const read = (policy) =>
    policy.suggestionsActive({
      route: () => state.route,
      section: () => state.section,
      lifecycle: () => state.lifecycle,
    });

  assert.equal(read(desktop), true);
  assert.equal(read(tv), false);
  state.section = 'search';
  assert.equal(read(tv), true);
  state.route = { name: 'detail' };
  assert.equal(read(desktop), false);
  state.route = { name: 'browse' };
  state.lifecycle = 'background';
  assert.equal(read(tv), false);
});

test('the store delegates root back, labels, update presentation and suggestions to the injected policy', async () => {
  registerHooks({
    resolve(specifier, context, next) {
      if (specifier === 'nsh')
        return {
          url:
            'data:text/javascript,' +
            encodeURIComponent(`
              const preferences = new Map();
              export const Storage = {
                getItem: async (key) => preferences.get(key) ?? null,
                setItem: async (key, value) => { preferences.set(key, value); },
              };
              export const setColorScheme = () => {};
              export const locale = () => 'zh-CN';
              export const localeSettings = () => ({
                languages: ['zh-CN'], timeZone: 'UTC', hourCycle: 'h23', firstDayOfWeek: 1,
                measurementSystem: 'metric', temperatureUnit: 'celsius',
              });
              export const signal = (initial) => {
                let value = initial;
                return Object.assign(() => value, {
                  set: (next) => { value = next; },
                  update: (work) => { value = work(value); },
                });
              };
              export const batch = (work) => work();
              export const effect = (work) => work();
              export const cleanup = () => {};
              export const untracked = (work) => work();
              export const lifecycle = () => 'active';
              export const resource = (source) => {
                let value;
                const result = Object.assign(() => value, {
                  state: () => 'ready', error: () => undefined, refetch: async () => {},
                  mutate: (next) => { value = next; },
                });
                return result;
              };
            `),
          shortCircuit: true,
        };
      if (specifier === 'nsh/base')
        return {
          url:
            'data:text/javascript,' +
            encodeURIComponent(`
              export const createNavStack = (initial) => {
                let routes = initial;
                return {
                  routes: () => routes,
                  push: (route) => { routes = [...routes, route]; },
                  pop: () => { routes = routes.slice(0, -1); },
                  popToRoot: () => { routes = routes.slice(0, 1); },
                  replace: (route) => { routes = [...routes.slice(0, -1), route]; },
                };
              };
            `),
          shortCircuit: true,
        };
      if (specifier === '@hongguo/core-client')
        return {
          url:
            'data:text/javascript,' +
            encodeURIComponent(`
              export class CoreError extends Error {
                constructor(message, code, status) { super(message); this.code = code; this.status = status; }
              }
              export const providers = () => ({ providers: [] });
              export const aggregateSearch = () => ({ groups: [], state: 'ok' });
              export const continueAggregateSearch = () => ({
                provider_id: 'hongguo', display_name: '红果',
                items: [], has_more: false, state: 'ok'
              });
              export const captureRequest = () => async () => ({});
              export const libraryDrama = ({ episodes, ...summary }) => summary;
              export const readFollow = () => { throw new Error('unexpected follow read'); };
              export const setFollow = () => { throw new Error('unexpected follow write'); };
              export const readReservations = () => { throw new Error('unexpected reservation read'); };
              export const setReservation = () => { throw new Error('unexpected reservation write'); };
              export const readNotifications = () => { throw new Error('unexpected notification read'); };
              export const markNotificationRead = () => { throw new Error('unexpected notification write'); };
              export const reservationMembership = () => undefined;
              export const validNotificationSnapshot = () => false;
              export const readWatchStatistics = () => { throw new Error('unexpected statistics read'); };
              export const appendWatchStatistics = () => { throw new Error('unexpected statistics append'); };
              export const resetWatchStatistics = () => { throw new Error('unexpected statistics reset'); };
              export const configureTransport = () => {};
              export class LibraryWriteError extends Error {
                constructor(message, status) { super(message); this.status = status; }
              }
              export const createLibraryWriter = () => ({
                write: async () => { throw new Error('unexpected library write'); },
                resolve: async () => undefined,
              });
              export const validLibrarySnapshot = () => false;
            `),
          shortCircuit: true,
        };
      return next(specifier, context);
    },
  });
  globalThis.cancelAnimationFrame = () => {};
  globalThis.requestAnimationFrame = () => 0;
  const { createStore } = await import('../../packages/app/src/store.ts');
  const decisions = [];
  const policy = {
    target: 'tv',
    updatePresentation: 'settings',
    suggestionsActive(context) {
      decisions.push(['suggestions', context.section(), context.lifecycle()]);
      return context.section() === 'search';
    },
    decideBack(context) {
      decisions.push(['back', context.section(), context.searchSource()]);
      return context.section() === 'discover'
        ? { kind: 'confirm-exit' }
        : { kind: 'navigate', destination: 'discover' };
    },
    backLabel(context) {
      return `label:${context.section()}`;
    },
  };
  const store = createStore('tv', undefined, undefined, policy);
  store.navigate('home');
  store.back();
  assert.equal(store.section(), 'discover');
  assert.equal(store.backLabel(), 'label:discover');
  store.back();
  assert.equal(store.exitConfirmation(), true);
  store.openUpdatesEntry();
  assert.equal(store.updateDialogOpen(), false);
  assert.equal(store.nav.routes().at(-1)?.name, 'settings');
  assert.deepEqual(decisions, [
    ['suggestions', 'home', 'active'],
    ['back', 'home', 'home'],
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

  assert.equal(preflight().kind, 'player');
  const playerPlan = preflight();
  if (playerPlan.kind === 'player') playerPlan.run();
  assert.equal(playerCalls, 1);

  calendarHandled = true;
  assert.equal(preflight().kind, 'handled');
  calendarHandled = false;
  playing = false;
  depth = 2;
  assert.equal(preflight().kind, 'pop');
  depth = 1;
  assert.equal(preflight().kind, 'target');
});
