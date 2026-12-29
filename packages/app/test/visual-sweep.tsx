import {
  type AccessibilityNode,
  type App,
  expect,
  type SafeArea,
  type StubRequest,
  type StubResponse,
  test,
} from 'nsh/test';
import { open } from './open';
import { tvInsets } from '../src/tv/layout';
import { SETTINGS_STORAGE_KEY } from '../src/settings';
import { PLAYBACK_DIAGNOSTICS_STORAGE_KEY } from '../src/playback-diagnostics';
import { layoutContains } from './layout-geometry';

/**
 * Browser visual sweeps assert Chinese labels and photograph the populated diagnostics readout;
 * store both so the Web host's locale or a fresh storage cannot change them.
 */
const chineseStorage = {
  [SETTINGS_STORAGE_KEY]: JSON.stringify({ language: 'zh' }),
  [PLAYBACK_DIAGNOSTICS_STORAGE_KEY]: JSON.stringify({
    version: 1,
    sessions: [
      {
        started_at: 1_735_000_000_000,
        recorded_at: 1_735_000_060_000,
        provider_id: 'hongguo',
        quality: '1080P',
        video_codec: 'hevc',
        width: 1080,
        height: 1920,
        duration_ms: 45_000,
        prepare_ms: 1_760,
        load_ms: 801,
        content_length_bytes: 7_500_000,
        dropped_frames: 0,
        total_frames: 100,
        status: 'ended',
      },
      {
        started_at: 1_734_999_000_000,
        recorded_at: 1_734_999_020_000,
        provider_id: 'hongguo',
        prepare_ms: 1_200,
        load_ms: 800,
        status: 'failed',
        failure_stage: 'playback',
        failure_code: 'VIDEO_UNKNOWN_ERROR',
        failure_message: '播放器返回错误',
      },
    ],
  }),
};

type Screen = {
  name: string;
  /** Moves from whatever the previous step left on screen to this one. */
  open: (app: App) => Promise<void>;
  /** A stable element proving the screen finished loading. */
  ready: string;
  /** The paging control this screen draws, which must not be clipped by the lane holding it. */
  paging?: { id: string; lane: string; page: string };
};

/** Screens the remote reaches from the TV shell, in the order this sweep walks them. */
async function browse(app: App) {
  // Native stacks can keep the browse scene mounted behind a pushed page. Return through
  // each current surface before using its navigation, including the player's modal window.
  for (let depth = 0; depth < 8; depth++) {
    const surface = [
      'label:关闭选集',
      'id:player',
      'id:settings-content',
      'id:account-scroll',
      'id:detail-scroll',
    ].find((selector) => app.shows(selector));
    if (!surface && app.shows('id:nav-home')) break;
    const controls = surface === 'id:player' && app.shows('id:player-controls-back');
    if (surface === 'id:settings-content' && app.shows('id:settings-back')) {
      await app.press('id:settings-back');
    } else await app.back();
    // The first Back hides playback controls; the next leaves the picture.
    if (controls) await app.waitFor('id:player-controls-back', { state: 'gone' });
    else if (surface) await app.waitFor(surface, { state: 'gone' });
  }
  await app.waitFor('id:nav-home');
}
async function section(app: App, id: string) {
  await browse(app);
  await app.press(`id:${id}`);
}
async function mine(app: App, id?: string) {
  await section(app, 'nav-mine');
  if (id) await app.press(`id:mine-${id}`);
}
async function settings(app: App, panel: string) {
  await section(app, 'nav-settings');
  await app.press(`id:settings-panel-${panel}`);
}
const screens: Screen[] = [
  {
    name: 'home',
    open: async (app) => {
      await section(app, 'nav-home');
    },
    ready: 'id:home-hero-detail',
  },
  {
    name: 'discover',
    open: (app) => section(app, 'nav-discover'),
    ready: 'id:category-results',
  },
  {
    name: 'rankings',
    open: (app) => section(app, 'nav-rank'),
    ready: 'id:ranking-results',
  },
  { name: 'mine', open: (app) => mine(app), ready: 'id:mine-scroll' },
  {
    name: 'history',
    open: (app) => mine(app, 'history'),
    ready: 'id:history-page',
  },
  {
    name: 'favorites',
    open: (app) => mine(app, 'favorites'),
    ready: 'id:history-page',
  },
  {
    name: 'following',
    open: (app) => mine(app, 'following'),
    ready: 'id:following-page',
  },
  {
    name: 'reservations',
    open: (app) => mine(app, 'reservations'),
    ready: 'id:reservations-page',
  },
  {
    name: 'notifications',
    open: (app) => mine(app, 'notifications'),
    ready: 'id:notifications-page',
  },
  {
    name: 'calendar',
    open: async (app) => {
      await section(app, 'nav-discover');
      await app.press('id:discover-calendar');
    },
    ready: 'id:calendar-results',
    paging: { id: 'calendar-more', lane: 'calendar-results', page: 'release-calendar' },
  },
  {
    name: 'search',
    open: (app) => section(app, 'nav-search'),
    ready: 'id:results',
  },
  {
    name: 'account',
    open: (app) => mine(app, 'account'),
    ready: 'id:account-scroll',
  },
  {
    name: 'settings',
    open: (app) => settings(app, 'appearance'),
    ready: 'id:settings-theme-row',
  },
  {
    name: 'settings-playback',
    open: (app) => settings(app, 'playback'),
    ready: 'id:settings-autoplay-row',
  },
  {
    name: 'settings-local-data',
    open: (app) => settings(app, 'local-data'),
    ready: 'id:settings-local-data-row',
  },
  {
    name: 'settings-diagnostics',
    open: (app) => settings(app, 'diagnostics'),
    ready: 'id:settings-playback-diagnostics',
  },
  {
    name: 'about',
    open: (app) => settings(app, 'about'),
    ready: 'id:settings-about',
  },
  {
    name: 'detail',
    open: async (app) => {
      await section(app, 'nav-home');
      await openFeaturedDetail(app);
    },
    ready: 'id:detail-scroll',
  },
  {
    // The largest business component and the one TV viewing conditions affect most: the picture
    // carries the frame, the controls sit over it, and the episode panel is a separate layer.
    name: 'player',
    open: async (app) => {
      await section(app, 'nav-home');
      await openFeaturedDetail(app);
      await requirePlayableDetail(app);
      await app.press('id:detail-start');
      await app.waitFor('id:player-controls-back', { timeout: 10_000 });
    },
    ready: 'id:player-controls-back',
  },
  {
    name: 'player-episodes',
    open: async (app) => {
      await section(app, 'nav-home');
      await openFeaturedDetail(app);
      await requirePlayableDetail(app);
      await app.press('id:detail-start');
      await app.waitFor('id:player-episode-panel', { timeout: 10_000 });
      await app.press('id:player-episode-panel');
      // The panel's own close action is the stable proof it opened; which episode page it shows
      // depends on the resume position, so an episode id is not a fixed expectation.
      await app.waitFor('label:关闭选集', { timeout: 10_000 });
    },
    ready: 'label:关闭选集',
  },
];

/** The featured card is present in both layouts and comes from whatever the live catalog returns. */
async function openFeaturedDetail(app: App) {
  await app.waitFor('id:home-hero-detail', { timeout: 20_000 });
  await app.press('id:home-hero-detail');
  await app.waitFor('id:detail-scroll', { timeout: 20_000 });
}

/** Retry the same live detail once through its visible recovery action; never substitute data. */
async function requirePlayableDetail(app: App) {
  await app.waitUntil(
    () => app.enabled('id:detail-start') || app.shows('id:detail-episodes-error'),
    { timeout: 35_000 },
  );
  if (!app.enabled('id:detail-start')) {
    console.warn(
      'LIVE_DETAIL_RETRY same production detail, attempt 1',
      app.texts().filter((value) => /失败|暂时|无法|不匹配|重试/.test(value)),
    );
    await app.press('id:detail-episodes-error >> role:button');
  }
  await app.waitUntil(() => app.enabled('id:detail-start'), { timeout: 35_000 });
}

/** Same production pages and live API data, with the desktop shell's destinations and viewport. */
export function registerDesktopVisualSweep(
  entry: string,
  artifacts: string | undefined,
  /** Restrict the sweep to one viewport and appearance; the default runs all four. */
  variant?: { width: number; height: number; colorScheme: 'light' | 'dark' },
) {
  const desktopScreens: Screen[] = [
    ...screens.filter((screen) => ['home', 'discover', 'rankings', 'detail'].includes(screen.name)),
    { name: 'calendar', open: (app) => section(app, 'nav-calendar'), ready: 'id:calendar-results' },
    { name: 'history', open: (app) => section(app, 'nav-history'), ready: 'id:history-page' },
    { name: 'following', open: (app) => section(app, 'nav-following'), ready: 'id:following-page' },
    {
      name: 'notifications',
      open: (app) => section(app, 'nav-notifications'),
      ready: 'id:notifications-page',
    },
    {
      name: 'search',
      open: (app) => section(app, 'nav-search'),
      ready: 'id:results',
    },
    {
      name: 'account',
      open: async (app) => {
        await browse(app);
        await app.press('id:nav-account');
        await app.waitFor('id:nav-account-page');
        await app.press('id:nav-account-page');
      },
      ready: 'id:account-scroll',
    },
    {
      name: 'settings',
      open: async (app) => {
        await browse(app);
        await app.press('id:nav-account');
        await app.waitFor('id:nav-settings');
        await app.press('id:nav-settings');
      },
      ready: 'id:settings-theme-row',
    },
    {
      name: 'player',
      open: async (app) => {
        await section(app, 'nav-home');
        await openFeaturedDetail(app);
        await requirePlayableDetail(app);
        await app.press('id:detail-start');
      },
      ready: 'id:player-back',
    },
  ];
  // One test per viewport and appearance: the runner parallelizes files, so a caller can split
  // them. `screens` limits a run to the named screens; it is what lets CI cut the sweep into
  // independent files without changing what any one of them proves.
  const variants = variant
    ? [[variant.width, variant.height, variant.colorScheme] as const]
    : ([
      [1180, 780, 'light'],
      [1180, 780, 'dark'],
      [1440, 1000, 'light'],
      [1440, 1000, 'dark'],
    ] as const);
  for (const [width, height, colorScheme] of variants) {
    test(`desktop page sweep ${width}×${height} ${colorScheme}`, async () => {
      const app = await open(entry, {
        width,
        height,
        colorScheme,
        network: 'live',
        reducedMotion: width === 1180,
        storage: chineseStorage,
      });
      const suffix = `${width}-${colorScheme}`;
      const capture = async (name: string) => {
        if (!artifacts) return;
        await app.wait(400);
        await app.screenshot(`${artifacts}/desktop-${name}-${suffix}.png`);
      };
      const fits = (id: string) => {
        const root = app.layout('id:app-desktop');
        const control = app.layout(`id:${id}`);
        expect(root).not.toBeNull();
        expect(control).not.toBeNull();
        expect(control!.hidden).toBe(false);
        expect(layoutContains(root!, control!)).toBe(true);
      };
      try {
        await app.waitFor('id:home-scroll', { timeout: 20_000 });
        for (const screen of desktopScreens) {
          console.log('DESKTOP_VISUAL_SCREEN', suffix, screen.name);
          await screen.open(app);
          await app.waitFor(screen.ready, { timeout: 20_000 });
          // Windowed playback keeps the public shell; only the quiet-watching state drops it, and
          // that state is covered by the player host suite.
          if (screen.name === 'player') fits('player-back');
          fits('desktop-sidebar');
          fits('search-field');
          fits('nav-account');
          await capture(screen.name);
          if (screen.name === 'player') {
            await app.hover('id:player-media-frame').catch(() => {});
            await app.waitFor('id:player-diagnostics-open', { timeout: 8_000 });
            await app.press('id:player-diagnostics-open');
            await app.waitFor('id:player-diagnostics-panel');
            fits('player-diagnostics-panel');
            await capture('player-diagnostics');
            await app.keyboard.press('escape');
            await app.waitFor('id:player-diagnostics-panel', { state: 'gone' });
          }
          if (screen.name === 'history' && app.enabled('id:history-manage')) {
            await app.press('id:history-manage');
            await app.press('id:history-clear');
            await app.waitFor('id:history-confirm-cancel');
            fits('history-confirm-cancel');
            fits('history-confirm-confirm');
            await capture('history-confirm');
            await app.press('id:history-confirm-cancel');
            await app.waitFor('id:history-confirm-cancel', { state: 'gone' });
          }
          if (screen.name === 'settings') {
            // Desktop settings shows one category per tab; a category that is not selected has no
            // layout to measure.
            for (const [name, id, tab] of [
              ['playback', 'settings-autoplay-row', 'playback'],
              ['local-data', 'settings-local-data-row', 'local-data'],
              ['diagnostics', 'settings-playback-diagnostics', 'diagnostics'],
              ['about', 'settings-about', 'about'],
            ]) {
              await app.press(`id:settings-tab-${tab}`);
              await app.waitFor(`id:${id}`);
              for (let attempt = 0; attempt < 8; attempt++) {
                const bounds = app.layout(`id:${id}`);
                const lane = app.layout('id:settings-content');
                if (bounds && lane && layoutContains(lane, bounds)) break;
                // The native host scrolls the inner view directly. On the Web host a programmatic
                // scroll is a no-op, but taking the scroll surface first and then paging moves it;
                // try the direct scroll and fall back to that combination when nothing moved.
                // Focus the selected tab, then page it: the Web host scrolls the focused page,
                // while the native host also scrolls the inner view directly.
                const before = app.layout(`id:${id}`)?.y;
                await app.press(`id:settings-tab-${tab}`);
                await app.keyboard.press('pagedown');
                if (app.layout(`id:${id}`)?.y === before) {
                  await app.scroll('id:settings-content', 350);
                }
                await app.wait(80);
              }
              fits(id);
              if (tab === 'local-data') fits('settings-cache-row');
              await capture(`settings-${name}`);
            }
          }
        }
      } catch (error) {
        await capture('failure').catch((captureError) =>
          console.error('DESKTOP_FAILURE_CAPTURE', captureError)
        );
        throw error;
      } finally {
        app.dispose();
      }
    }, 180_000);
  }
}

/**
 * Walks the TV product screens. `artifacts` names the directory the
 * screenshots go to; without it the run only asserts every screen loads.
 */
export function registerVisualSweep(
  entry: string,
  artifacts: string | undefined,
  options: {
    host?: 'web' | 'android';
    scheme?: 'light' | 'dark';
    textScale?: number;
    safeArea?: SafeArea;
  } = {},
) {
  const android = options.host === 'android';
  // `scheme` narrows the run to one appearance, which is what lets CI split the two passes into
  // independent files; without it both run, as a local `nsh test` expects.
  const schemes = options.scheme
    ? ([options.scheme] as const)
    : android
    ? (['light'] as const)
    : (['light', 'dark'] as const);
  test('visual sweep: every TV product screen in one app', async () => {
    // DESIGN.md: a TV surface is 960x540dp whether the panel is 1080p or 4K.
    const optionsForApp = (scheme: 'light' | 'dark' | undefined) => ({
      ...(android ? {} : { width: 960, height: 540, reducedMotion: true }),
      ...(android || !scheme ? {} : { colorScheme: scheme }),
      network: 'live' as const,
      safeArea: options.safeArea,
      storage: chineseStorage,
    });

    for (const scheme of schemes) {
      // A pass per scheme, each in a freshly opened app. A browse section stays mounted while
      // another section is shown, so one long-lived app carried a section's scroll position into
      // the second pass: the dark home capture began 170 points down, with its hero out of frame,
      // and every scrollable screen was suspect. A new app opens each screen at its own start, so
      // the two schemes photograph the same view.
      const app = await open(entry, optionsForApp(android ? undefined : scheme));
      try {
        await app.waitFor(screens[0].ready, { timeout: 20_000 });
        const viewport = app.layout('id:app-tv');
        console.log('TV_ROOT_GEOMETRY', JSON.stringify(viewport));
        expect(viewport).not.toBeNull();
        // Integer Android density rounds 720p to 961.5×540.8 points.
        expect(Math.abs(viewport!.width - 960)).toBeLessThanOrEqual(2);
        expect(Math.abs(viewport!.height - 540)).toBeLessThanOrEqual(2);
        for (const screen of screens) {
          console.log('TV_VISUAL_SCREEN', scheme, screen.name);
          await screen.open(app);
          await app.waitFor(screen.ready, { timeout: 20_000 });
          // Covers and transitions settle before the frame stands as evidence.
          await app.wait(400);
          expect(app.shows(screen.ready)).toBe(true);
          if (screen.name === 'home') {
            const header = app.layout('id:tv-header')!;
            const scroll = app.layout('id:home-scroll')!;
            const content = app.layout('id:home-content')!;
            expect(Math.abs(scroll.x - viewport!.x)).toBeLessThanOrEqual(1);
            expect(Math.abs(scroll.width - viewport!.width)).toBeLessThanOrEqual(1);
            expect(
              Math.abs(scroll.y + scroll.height - viewport!.y - viewport!.height),
            ).toBeLessThanOrEqual(1);
            expect(content.x).toBeGreaterThanOrEqual(header.x);
            await app.scroll('id:home-scroll', 160);
            await app.waitUntil(() => app.layout('id:home-content')!.y < content.y);
            expect(app.layout('id:tv-header')!.y).toBe(header.y);
            if (artifacts) await app.screenshot(`${artifacts}/tv-home-scrolled-${scheme}.png`);
            await app.scroll('id:home-scroll', -960);
            await app.waitUntil(() => app.layout('id:home-content')!.y >= content.y - 1);
          }
          if (screen.name === 'player') {
            const viewport = app.layout('id:player')!;
            const insets = tvInsets(false, {
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              ...options.safeArea,
            });
            for (const id of ['player-controls-back', 'player-episode-panel', 'player-more']) {
              const action = app.layout(`id:${id}`);
              expect(action).not.toBeNull();
              expect(action!.x).toBeGreaterThanOrEqual(viewport.x + insets.left);
              expect(action!.x + action!.width).toBeLessThanOrEqual(
                viewport.x + viewport.width - insets.right,
              );
              expect(action!.y + action!.height).toBeLessThanOrEqual(
                viewport.y + viewport.height - insets.bottom,
              );
            }
          }
          // Check every owning frame after scrolling; a footer outside the measured list can stay cut off.
          if (screen.paging) {
            const paging = screen.paging;
            const read = () => ({
              action: app.layout(`id:${paging.id}`),
              frame: app.layout(`id:${paging.id}-layout`),
              lane: app.layout(`id:${paging.lane}`),
              page: app.layout(`id:${paging.page}`),
              root: app.layout('id:app-tv'),
            });
            const visible = (box: ReturnType<typeof read>) =>
              !!(
                box.action
                && box.frame
                && box.lane
                && box.page
                && box.root
                && !Object.values(box).some((node) => node?.hidden)
                && layoutContains(box.root, box.page)
                && layoutContains(box.page, box.lane)
                && layoutContains(box.lane, box.frame)
                && layoutContains(box.frame, box.action)
              );
            let geometry = read();
            // Reach the tail through real scrolling; a footer outside the scroll extent fails.
            for (let attempt = 0; !visible(geometry) && attempt < 8; attempt++) {
              await app.scroll(`id:${paging.lane}`, geometry.lane?.height ?? 540);
              await app.wait(200);
              geometry = read();
            }
            if (!visible(geometry)) console.log('TV_PAGING_FAILURE', JSON.stringify(geometry));
            else if (geometry.action?.clipped) console.log('TV_PAGING_F32_INTERSECTION', paging.id);
            if (artifacts) await app.screenshot(`${artifacts}/tv-${screen.name}-${scheme}.png`);
            expect(visible(geometry)).toBe(true);
          }
          if (artifacts && !screen.paging) {
            await app.screenshot(`${artifacts}/tv-${screen.name}-${scheme}.png`);
          }
          if (screen.name === 'history') {
            await app.press('id:history-statistics');
            await app.waitFor('id:watch-statistics-panel');
            if (artifacts) await app.screenshot(`${artifacts}/tv-history-statistics-${scheme}.png`);
            await app.press('id:watch-statistics-close');
            if (app.enabled('id:history-manage')) {
              await app.press('id:history-manage');
              await app.press('id:history-clear');
              await app.waitFor('id:history-confirm-cancel');
              if (artifacts) await app.screenshot(`${artifacts}/tv-history-confirm-${scheme}.png`);
              await app.press('id:history-confirm-cancel');
            }
          }
          if (screen.name === 'account' && app.shows('id:account-login-open')) {
            await app.press('id:account-login-open');
            await app.waitFor('id:account-login-dialog');
            if (artifacts) await app.screenshot(`${artifacts}/tv-account-login-${scheme}.png`);
            await app.back();
            await app.waitFor('id:account-login-dialog', { state: 'gone' });
          }
          if (app.shows(`id:${screen.name}-login`)) {
            await app.press(`id:${screen.name}-login`);
            await app.waitFor('id:account-login-dialog');
            await app.back();
            await app.waitFor('id:account-login-dialog', { state: 'gone' });
            await app.waitFor(screen.ready);
          }
          if (screen.name === 'player') {
            await app.press('id:player-more');
            await app.waitFor('label:关闭播放设置');
            if (artifacts) await app.screenshot(`${artifacts}/tv-player-settings-${scheme}.png`);
            await app.press('id:player-diagnostics-entry');
            await app.waitFor('id:player-diagnostics-panel');
            if (artifacts) {
              await app.screenshot(`${artifacts}/tv-player-diagnostics-${scheme}.png`);
            }
            await app.press('label:关闭播放诊断');
            await app.waitFor('id:player-diagnostics-panel', { state: 'gone' });
            await app.press('label:关闭播放设置');
          }
          if (screen.name === 'search' && app.shows('id:clear-recent-searches')) {
            await app.press('id:clear-recent-searches');
            await app.waitFor('id:clear-recent-confirm-cancel');
            if (artifacts) await app.screenshot(`${artifacts}/tv-search-confirm-${scheme}.png`);
            await app.press('id:clear-recent-confirm-cancel');
          }
          if (screen.name === 'settings-local-data') {
            expect(app.shows('id:settings-cache-row')).toBe(true);
            expect(app.shows('id:settings-cache-divider')).toBe(true);
            await app.press('id:settings-panel-playback');
            await app.waitFor('id:settings-autoplay');
            await app.press('id:settings-autoplay');
            await app.press('id:settings-panel-local-data');
            await app.waitUntil(() => app.enabled('id:settings-reset'));
            await app.press('id:settings-reset');
            await app.waitFor('id:settings-reset-confirm-cancel');
            if (artifacts) await app.screenshot(`${artifacts}/tv-settings-confirm-${scheme}.png`);
            await app.press('id:settings-reset-confirm-cancel');
            await app.press('id:settings-panel-playback');
            await app.press('id:settings-autoplay');
          }
        }
        await section(app, 'nav-home');
      } catch (error) {
        if (artifacts) {
          await app
            .screenshot(`${artifacts}/failure-${scheme}.png`)
            .catch((captureError) => console.error('TV_FAILURE_CAPTURE', captureError));
        }
        throw error;
      } finally {
        app.dispose();
      }
    }
  }, 300_000);
}

const ok = (data: unknown): StubResponse => ({ body: { ok: true, data } });

const localizationProvider = {
  provider_id: 'hongguo',
  display_name: '红果',
  protocol_version: 1,
  enabled: true,
  trust: 'builtin',
  publisher: 'host',
  version: '1.0.0',
  capabilities: {
    detail: true,
    episodes: true,
    playback_resolve: true,
    search: true,
    browse: true,
    suggestions: true,
    seasons: true,
    rankings: true,
    calendar: true,
    account: true,
    share_resolve: false,
  },
  routes: [{ route_id: 'hongguo.app', kind: 'app', priority: 1, enabled: true }],
};

/** Deterministic empty/error search responses; only these edges are stubbed. */
function localizationEmptyNetwork(fail: () => boolean) {
  return (request: StubRequest): StubResponse => {
    const url = new URL(request.url);
    if (url.pathname === '/api/v1/providers') return ok({ providers: [localizationProvider] });
    if (url.pathname === '/api/v1/providers/hongguo') {
      return ok({
        provider: localizationProvider,
        builtin: true,
        installed: true,
        pending_consent: false,
        network_domains: [],
        permissions: [],
      });
    }
    if (url.pathname === '/api/v1/search') {
      return fail()
        ? { status: 502, body: { ok: false, error: 'synthetic' } }
        : ok({
          provider_id: 'hongguo',
          items: [],
          has_more: false,
          next_offset: 0,
          source: 'app',
        });
    }
    if (
      url.pathname === '/api/v1/search/history' || url.pathname === '/api/v1/search/suggestions'
    ) {
      return ok({ items: [] });
    }
    if (url.pathname === '/api/v1/search/discovery') return ok({ guesses: [], boards: [] });
    if (url.pathname === '/api/v1/library') return ok({ favorites: [], entries: [], owner_id: '' });
    if (url.pathname === '/api/v1/account') {
      return ok({
        logged_in: false,
        sync: { state: 'local', pending: 0 },
        qr_login_available: false,
        owner_id: '',
        owner_epoch: 'c'.repeat(32),
      });
    }
    if (url.pathname === '/api/v1/category') {
      return ok({
        items: [],
        filters: [],
        has_more: false,
        session_id: 'localization-en',
        next_offset: 0,
      });
    }
    if (url.pathname === '/api/v1/notifications') return ok({ items: [], unread: 0 });
    return ok({ items: [] });
  };
}

/** The English layout probes: key screens, localized controls and readable edge states. */
function localizationHelpers(
  app: App,
  rootId: string,
  product: string,
  artifacts: string | undefined,
) {
  const has = (value: string) => app.texts().some((text) => text.includes(value));
  const expectText = async (value: string, timeout = 12_000) => {
    await app.waitUntil(() => has(value), { timeout });
    expect(has(value)).toBe(true);
  };
  const nameOf = (id: string) => {
    const node = app.accessibility(`id:${id}`);
    return node?.label || node?.name || '';
  };
  const allNames = (selector?: string) => {
    const walk = (node: AccessibilityNode | null): string[] =>
      node ? [node.label ?? '', node.name, ...node.children.flatMap(walk)] : [];
    return walk(app.accessibility(selector));
  };
  const fits = (id: string) => {
    const outer = app.layout(`id:${rootId}`);
    const control = app.layout(`id:${id}`);
    expect(outer).not.toBeNull();
    expect(control).not.toBeNull();
    expect(control!.hidden).toBe(false);
    expect(control!.clipped).toBe(false);
    expect(layoutContains(outer!, control!)).toBe(true);
  };
  const capture = async (name: string) => {
    if (!artifacts) return;
    await app.wait(400);
    await app.screenshot(`${artifacts}/${product}-en-${name}.png`);
  };
  return { has, expectText, nameOf, allNames, fits, capture };
}

export function registerLocalizationSweep(
  product: 'desktop' | 'tv',
  entry: string,
  artifacts: string | undefined,
) {
  const tv = product === 'tv';
  const rootId = tv ? 'app-tv' : 'app-desktop';
  const dimensions = { width: tv ? 960 : 1180, height: tv ? 540 : 780 };
  // The Web host's system locale follows the browser; store the explicit choice so the
  // English screenshots do not depend on it.
  const englishStorage = {
    [SETTINGS_STORAGE_KEY]: JSON.stringify({ language: 'en' }),
  };

  test(`English layout: ${product} key screens keep readable controls and focus`, async () => {
    const app = await open(entry, {
      ...dimensions,
      colorScheme: 'light',
      reducedMotion: true,
      network: 'live',
      locale: 'en-US',
      storage: englishStorage,
    });
    const { expectText, nameOf, allNames, fits, capture } = localizationHelpers(
      app,
      rootId,
      product,
      artifacts,
    );
    try {
      await app.waitFor('id:home-hero-detail', { timeout: 35_000 });
      if (tv) {
        await expectText('Featured');
        await expectText('Browse');
        await expectText('Rankings');
        await expectText('Me');
        expect(nameOf('nav-search')).toContain('Search dramas');
        expect(nameOf('nav-settings')).toContain('Settings');
        fits('tv-header');
        fits('nav-home');
        fits('nav-search');
        fits('nav-settings');
      } else {
        for (const label of [
          'Discover',
          'Browse',
          'Rankings',
          'Release calendar',
          'Watch history',
          'Following',
          'Notifications',
        ]) {
          await expectText(label);
        }
        expect(nameOf('nav-account')).toContain('My account');
        expect(nameOf('nav-calendar')).toBe('Release calendar');
        expect(nameOf('search-input')).toContain('Search dramas and actors');
        fits('desktop-sidebar');
        fits('search-field');
        fits('nav-account');
        fits('nav-calendar');
      }
      expect(nameOf('home-hero-detail')).toContain('View details');
      fits('home-hero-detail');
      fits('home-hero-watch');
      await capture('home');

      if (tv) {
        await app.press('id:nav-settings');
      } else {
        await app.press('id:nav-account');
        await app.waitFor('id:nav-account-page');
        await app.waitFor('id:nav-settings');
        await app.waitFor('id:nav-theme');
        await app.waitFor('id:nav-language');
        expect(nameOf('nav-account-page')).toContain('My account');
        expect(nameOf('nav-settings')).toContain('Settings');
        expect(nameOf('nav-theme')).toContain('Theme');
        expect(nameOf('nav-language')).toContain('Language');
        fits('nav-account-page');
        fits('nav-settings');
        fits('nav-theme');
        fits('nav-language');
        await app.press('id:nav-settings');
      }
      await app.waitFor('id:settings-page');
      await app.waitFor('id:settings-language-row');
      await expectText('Appearance');
      await expectText('Theme');
      await expectText('Language');
      await expectText('System');
      if (tv) {
        await expectText('English');
        await expectText('简体中文');
        await expectText('Dark');
        await expectText('Light');
        fits('settings-back');
        fits('settings-navigation');
        fits('settings-content');
        fits('settings-theme-row');
        fits('settings-language-row');
      } else {
        await expectText('Settings');
        fits('settings-back');
        fits('settings-title');
        fits('settings-tabs');
        fits('settings-theme-row');
        fits('settings-language-row');
      }
      await capture('settings');
      if (!tv) {
        await app.press('id:settings-language');
        await app.waitUntil(
          () =>
            app.texts().some((text) => text.includes('English'))
            && app.texts().some((text) => text.includes('简体中文')),
          { timeout: 5000 },
        );
        await app.keyboard.press('escape');
        await app.waitFor('id:settings-language-row');
      }
      await app.press('id:settings-back');
      await app.waitFor('id:settings-page', { state: 'gone' });
      await app.waitFor('id:home-hero-detail', { timeout: 15_000 });

      await app.press('id:home-hero-detail');
      await app.waitFor('id:detail-scroll', { timeout: 35_000 });
      await expectText('Episodes');
      const startName = nameOf('detail-start');
      expect(startName).toMatch(/Watch|Continue|Start/);
      expect(startName).not.toMatch(/[\u4e00-\u9fff]/);
      fits('detail-back');
      fits('detail-start');
      await capture('detail');

      await app.press('id:detail-back');
      await app.waitFor('id:home-hero-detail', { timeout: 10_000 });
      await app.keyboard.press('enter');
      await app.waitFor('id:detail-scroll', { timeout: 15_000 });
      await requirePlayableDetail(app);
      await app.press('id:detail-start');
      if (tv) {
        await app.waitFor('id:player-controls-back', { timeout: 15_000 });
        expect(allNames('id:player').some((name) => name.includes('Episodes'))).toBe(true);
        expect(allNames('id:player').some((name) => name.includes('More'))).toBe(true);
        expect(allNames('id:player').some((name) => name.includes('Playback progress'))).toBe(true);
        fits('player-controls-back');
        fits('player-episode-panel');
        fits('player-more');
        fits('player-timeline');
      } else {
        await app.waitFor('id:player-back', { timeout: 15_000 });
        await app.hover('id:player-media-frame').catch(() => {});
        await app.waitFor('id:player-quality', { timeout: 8_000 });
        expect(nameOf('player-quality')).toContain('Quality');
        expect(nameOf('player-rate')).toContain('Speed');
        expect(nameOf('player-volume')).toContain('Adjust volume');
        expect(allNames('id:player').some((name) => name === 'Play' || name === 'Pause')).toBe(
          true,
        );
        fits('player-quality');
        fits('player-rate');
        fits('player-volume');
        fits('player-diagnostics-open');
        await app.press('id:player-diagnostics-open');
        await app.waitFor('id:player-diagnostics-panel');
        fits('player-diagnostics-panel');
        await capture('player-diagnostics');
        await app.keyboard.press('escape');
        await app.waitFor('id:player-diagnostics-panel', { state: 'gone' });
      }
      await capture('player');
    } catch (error) {
      await capture('failure').catch(() => {});
      throw error;
    } finally {
      app.dispose();
    }
  }, 180_000);

  test(`English layout: ${product} empty and error states stay readable`, async () => {
    let fail = false;
    const handler = localizationEmptyNetwork(() => fail);
    const app = await open(entry, {
      ...dimensions,
      colorScheme: 'light',
      reducedMotion: true,
      locale: 'en-US',
      storage: englishStorage,
      network: { '*': handler, 'POST *': handler },
    });
    const { has, expectText, fits, capture } = localizationHelpers(app, rootId, product, artifacts);
    try {
      await app.waitFor('id:nav-search', { timeout: 10_000 });
      await app.press('id:nav-search');
      await app.waitFor('id:search-input', { timeout: 10_000 });
      await app.waitFor('id:results', { timeout: 10_000 });
      await app.type('id:search-input', 'zzzz');
      await app.submit('id:search-input');
      await app.waitFor('id:search-empty', { timeout: 12_000 });
      await expectText('No matching dramas found', 10_000);
      await expectText('Try a different keyword, or search part of a title.');
      fits('search-input');
      await capture('search-empty');
      await app.clear('id:search-input');
      fail = true;
      await app.type('id:search-input', '重生');
      await app.submit('id:search-input');
      await app.waitUntil(() => has('Search failed'), { timeout: 12_000 });
      expect(has('Search failed')).toBe(true);
      expect(has('Retry')).toBe(true);
      expect(has('synthetic')).toBe(false);
      await capture('search-error');
    } catch (error) {
      await capture('empty-failure').catch(() => {});
      throw error;
    } finally {
      app.dispose();
    }
  }, 90_000);
}
