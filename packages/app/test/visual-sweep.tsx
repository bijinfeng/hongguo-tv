import { expect, open, test, type App, type SafeArea } from 'nsh/test';
import { tvInsets } from '../src/shell/tv-layout';
import { layoutContains } from './layout-geometry';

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
    if (surface === 'id:settings-content' && app.shows('id:settings-back'))
      await app.press('id:settings-back');
    else await app.back();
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
    ready: 'id:home-scroll',
  },
  {
    name: 'discover',
    open: (app) => section(app, 'nav-discover'),
    ready: 'id:category-results',
  },
  {
    name: 'rankings',
    open: async (app) => {
      await section(app, 'nav-rank');
      await app.press('id:ranking-view-official');
    },
    ready: 'id:ranking-results',
  },
  { name: 'radar', open: (app) => app.press('id:ranking-view-radar'), ready: 'id:radar-page' },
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
    ready: 'id:release-calendar',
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
    name: 'about',
    open: (app) => settings(app, 'about'),
    ready: 'id:settings-about',
  },
  {
    name: 'detail',
    open: async (app) => {
      await section(app, 'nav-home');
      await openFromHome(app, 'id:home-poster-123', 'id:detail-scroll');
    },
    ready: 'id:detail-scroll',
  },
  {
    // The largest business component and the one TV viewing conditions affect most: the picture
    // carries the frame, the controls sit over it, and the episode panel is a separate layer.
    name: 'player',
    open: async (app) => {
      await section(app, 'nav-home');
      await openFromHome(app, 'id:home-poster-123', 'id:detail-scroll');
      await app.press('id:detail-start');
      await app.waitFor('id:player-controls-back', { timeout: 10_000 });
    },
    ready: 'id:player-controls-back',
  },
  {
    name: 'player-episodes',
    open: async (app) => {
      await section(app, 'nav-home');
      await openFromHome(app, 'id:home-poster-123', 'id:detail-scroll');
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

/**
 * Scrolls the home rail until `selector` opens `ready`; at 960x540dp the rail starts below the
 * fold. A press can navigate and still reject because the pressed view disappears, so the
 * destination decides, not the press.
 */
async function openFromHome(app: App, selector: string, ready: string) {
  for (let attempt = 0; attempt < 8; attempt++) {
    if (app.shows(ready)) return;
    await app.press(selector).catch(() => {});
    await app.waitFor(ready, { timeout: 2000 }).catch(() => {});
    if (app.shows(ready)) return;
    await app.scroll('id:home-scroll', 600);
    await app.wait(200);
  }
  throw new Error(`${selector} never opened ${ready} from the TV home rail`);
}

/** Same production pages and HTTP fixtures, with the desktop shell's destinations and viewport. */
export function registerDesktopVisualSweep(
  entry: string,
  artifacts: string,
  /** Restrict the sweep to one viewport and appearance; the default runs all four. */
  variant?: { width: number; height: number; colorScheme: 'light' | 'dark' },
) {
  const desktopScreens: Screen[] = [
    ...screens.filter((screen) =>
      ['home', 'discover', 'rankings', 'radar', 'detail'].includes(screen.name),
    ),
    { name: 'calendar', open: (app) => section(app, 'nav-calendar'), ready: 'id:release-calendar' },
    { name: 'history', open: (app) => section(app, 'nav-history'), ready: 'id:history-page' },
    { name: 'following', open: (app) => section(app, 'nav-following'), ready: 'id:following-page' },
    {
      name: 'notifications',
      open: (app) => section(app, 'nav-notifications'),
      ready: 'id:notifications-page',
    },
    {
      name: 'search',
      open: async (app) => {
        await browse(app);
        await app.clear('id:search-input');
        await app.type('id:search-input', '重生');
        await app.submit('id:search-input');
      },
      ready: 'id:drama-123',
    },
    {
      name: 'account',
      open: async (app) => {
        await browse(app);
        await app.press('id:nav-account');
      },
      ready: 'id:account-scroll',
    },
    {
      name: 'settings',
      open: (app) => section(app, 'nav-settings'),
      ready: 'id:settings-theme-row',
    },
    {
      name: 'player',
      open: async (app) => {
        await section(app, 'nav-home');
        await openFromHome(app, 'id:home-poster-123', 'id:detail-scroll');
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
      });
      const suffix = `${width}-${colorScheme}`;
      const capture = async (name: string) => {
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
          fits('nav-theme');
          await capture(screen.name);
          if (screen.name === 'history') {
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
                if (app.layout(`id:${id}`)?.y === before)
                  await app.scroll('id:settings-content', 350);
                await app.wait(80);
              }
              fits(id);
              await capture(`settings-${name}`);
            }
          }
        }
      } catch (error) {
        await capture('failure').catch((captureError) =>
          console.error('DESKTOP_FAILURE_CAPTURE', captureError),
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
                box.action &&
                box.frame &&
                box.lane &&
                box.page &&
                box.root &&
                !Object.values(box).some((node) => node?.hidden) &&
                layoutContains(box.root, box.page) &&
                layoutContains(box.page, box.lane) &&
                layoutContains(box.lane, box.frame) &&
                layoutContains(box.frame, box.action)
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
          if (artifacts && !screen.paging)
            await app.screenshot(`${artifacts}/tv-${screen.name}-${scheme}.png`);
          if (screen.name === 'history') {
            await app.press('id:history-statistics');
            await app.waitFor('id:watch-statistics-panel');
            if (artifacts) await app.screenshot(`${artifacts}/tv-history-statistics-${scheme}.png`);
            await app.press('id:watch-statistics-close');
            await app.press('id:history-manage');
            await app.press('id:history-clear');
            await app.waitFor('id:history-confirm-cancel');
            if (artifacts) await app.screenshot(`${artifacts}/tv-history-confirm-${scheme}.png`);
            await app.press('id:history-confirm-cancel');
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
            await app.press('label:关闭播放设置');
          }
          if (screen.name === 'search' && app.shows('id:clear-recent-searches')) {
            await app.press('id:clear-recent-searches');
            await app.waitFor('id:clear-recent-confirm-cancel');
            if (artifacts) await app.screenshot(`${artifacts}/tv-search-confirm-${scheme}.png`);
            await app.press('id:clear-recent-confirm-cancel');
          }
          if (screen.name === 'settings-local-data') {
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
        if (artifacts)
          await app
            .screenshot(`${artifacts}/failure-${scheme}.png`)
            .catch((captureError) => console.error('TV_FAILURE_CAPTURE', captureError));
        throw error;
      } finally {
        app.dispose();
      }
    }
  }, 300_000);
}
