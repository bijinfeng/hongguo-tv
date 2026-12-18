import { expect, type App } from 'nsh/test';
import { open } from './open';
import { hostTests, type TestMode } from './host-tests';
import { controlMetrics, space } from '@hongguo/ui/foundation';
import { ACCOUNT_AVATAR_SIZE } from '../src/desktop/sidebar-metrics';
import { tvInsets } from '../src/shell/tv-layout';

/**
 * The shape contract of the TV shell, read from the app the user actually gets.
 *
 * This replaces what a separate HTML prototype used to claim: that a page's boxes are a certain
 * size, in a certain place, in both appearances. It is deliberately not a pixel diff — every
 * expectation below is derived from the token the app itself reads, so a token change moves the
 * expectation with the implementation instead of pinning yesterday's numbers.
 *
 * Only what a token owns is asserted. Composition (which column a poster lands in, how a page
 * divides its height) has no token and is left to the host observations in the feature ledger.
 */

/** Synthetic responses for the shell around the home page; no real account or catalog. */
const ok = (data: unknown) => ({ body: { ok: true, data } });
const poster = {
  series_id: '123',
  title: '合成剧名',
  cover: '',
  intro: '仅用于版式回归',
  episode_count: 1,
  episodes: [{ index: 1, video_id: '456', locked: false }],
};
const fixture = (request: { url: string }) => {
  const path = new URL(request.url).pathname;
  if (path === '/api/v1/library') return ok({ favorites: [], entries: [], owner_id: '' });
  if (path === '/api/v1/account')
    return ok({ logged_in: false, sync: { state: 'local', pending: 0 }, qr_login_available: true });
  if (path === '/api/v1/search/history' || path === '/api/v1/search/suggestions')
    return ok({ items: [] });
  if (path === '/api/v1/search/discovery') return ok({ guesses: [], boards: [] });
  // The home catalog needs a real page shape, or it renders its failure state and the shelf
  // this contract measures never appears.
  if (path === '/api/v1/category')
    return ok({
      items: [poster],
      filters: [
        { type: 'category_dim_theme', options: [{ id: 'urban', label: '都市' }] },
        { type: 'sort', options: [{ id: 'online_time', label: '最新' }] },
      ],
      has_more: false,
      session_id: 'layout-contract',
      next_offset: 0,
    });
  return ok({ items: [], has_more: false });
};

/** The TV design surface, exactly as the product opens it. */
const screen = { width: 960, height: 540 } as const;

async function openShell(entry: string, colorScheme: 'light' | 'dark'): Promise<App> {
  const app = await open(entry, {
    ...screen,
    platform: 'macos',
    colorScheme,
    reducedMotion: true,
    clock: {},
    network: { '*': fixture, 'POST *': () => ok({}) },
  });
  await app.waitFor('id:home-scroll', { timeout: 20_000 });
  return app;
}

const boxOf = (app: App, selector: string) => {
  const layout = app.layout(selector);
  return layout && { x: layout.x, y: layout.y, w: layout.width, h: layout.height };
};

export function registerLayoutContractTests(entry: string, mode: TestMode = 'all') {
  // The TV shell's safe frame is a native layout contract; the Web page measures its own idiom.
  const { native } = hostTests(mode);

  for (const colorScheme of ['dark', 'light'] as const) {
    native(`TV shell keeps its token-owned geometry in ${colorScheme}`, async () => {
      const app = await openShell(entry, colorScheme);
      try {
        const insets = tvInsets(false, { top: 0, right: 0, bottom: 0, left: 0 });
        const scroll = boxOf(app, 'id:home-scroll');
        const content = boxOf(app, 'id:home-content');
        expect(scroll).not.toBeNull();
        expect(scroll!.x).toBe(0);
        expect(scroll!.w).toBe(screen.width);
        expect(scroll!.y + scroll!.h).toBe(screen.height);
        expect(content!.x).toBe(insets.left);
        expect(content!.w).toBe(screen.width - insets.left - insets.right);

        const toolHeight = controlMetrics('lg', 'pointer').height;
        const destinationHeight = space('3xl') + space('xs');
        const search = boxOf(app, 'id:nav-search');
        const settings = boxOf(app, 'id:nav-settings');
        expect(search).not.toBeNull();
        expect(settings).not.toBeNull();
        expect(search!.h).toBeGreaterThanOrEqual(toolHeight);
        expect(settings!.w).toBe(settings!.h); // an icon-only control is square

        const destination = boxOf(app, 'id:nav-home');
        expect(destination!.h).toBe(destinationHeight);
        // The destination strip owns a taller row than the round tools beside it.
        expect(destination!.h).toBeGreaterThan(search!.h);

        // The design marks the current destination with a text-width underline, not a fill.
        const toolBg = app.viewStyle('id:nav-search')?.backgroundColor;
        expect(toolBg ?? 'transparent').toBe('transparent');
        const currentBg = app.viewStyle('id:nav-home')?.backgroundColor;
        expect(currentBg ?? 'transparent').toBe(toolBg ?? 'transparent');
        const underline = boxOf(app, 'id:nav-home-current-underline');
        expect(underline).not.toBeNull();
        expect(underline!.w).toBe(destination!.w - space('sm') * 2);
        expect(underline!.h).toBeGreaterThan(0);
      } finally {
        app.dispose();
      }
    });
  }

  native('the two appearances paint the shell differently', async () => {
    const dark = await openShell(entry, 'dark');
    const light = await openShell(entry, 'light');
    try {
      const darkRule = dark.viewStyle('id:nav-home-current-underline')?.backgroundColor;
      const lightRule = light.viewStyle('id:nav-home-current-underline')?.backgroundColor;
      expect(darkRule).toBeTruthy();
      expect(lightRule).toBeTruthy();
      expect(darkRule).not.toBe(lightRule);
    } finally {
      dark.dispose();
      light.dispose();
    }
  });
}

/** Desktop toolbar and navigation use official sizes, measured on the production composition. */
export function registerDesktopLayoutContractTests(entry: string, mode: TestMode = 'all') {
  // The delayed category response and its loading covers are a native composition check.
  const { native, shared } = hostTests(mode);
  native('the category loading covers occupy the same columns as the resolved covers', async () => {
    const app = await open(entry, {
      width: 1057,
      height: 878,
      platform: 'macos',
      reducedMotion: true,
      network: {
        '*': (request) =>
          new URL(request.url).pathname === '/api/v1/category'
            ? { ...fixture(request), delay: 800 }
            : fixture(request),
      },
    });
    try {
      await app.press('id:nav-discover');
      await app.waitFor('id:category-pending');
      const covers = Array.from({ length: 5 }, (_, index) =>
        boxOf(app, `id:category-pending-0-${index}`),
      );
      expect(covers.every(Boolean)).toBe(true);
      expect(boxOf(app, 'id:category-pending-0-5')).toBeNull();
      expect(Math.round(covers[1]!.x - covers[0]!.x - covers[0]!.w)).toBe(space('md'));
      await app.waitFor('id:drama-123');
      const first = boxOf(app, 'id:drama-123')!;
      expect(covers[0]!.x).toBe(first.x);
      expect(covers[0]!.y).toBe(first.y);
      expect(covers[0]!.w).toBe(first.w);
      expect(app.shows('id:category-pending')).toBe(false);
    } finally {
      app.dispose();
    }
  });

  shared('the title bar search field takes the toolbar control height', async () => {
    const app = await open(entry, {
      width: 1180,
      height: 780,
      platform: 'macos',
      reducedMotion: true,
      network: { '*': fixture, 'POST *': () => ok({}) },
    });
    try {
      await app.waitFor('id:search-input', { timeout: 20_000 });
      const field = app.layout('id:search-field');
      expect(field).not.toBeNull();
      expect(field!.height).toBe(controlMetrics('md', 'pointer').height);
      const large = controlMetrics('lg', 'pointer').height;
      const navigation = boxOf(app, 'id:nav-home')!;
      expect(navigation.h).toBe(large);
      expect(boxOf(app, 'id:nav-discover')!.y - (navigation.y + navigation.h)).toBe(space('xxs'));
      const calendar = boxOf(app, 'id:nav-calendar')!;
      expect(boxOf(app, 'id:nav-history')!.y - (calendar.y + calendar.h)).toBe(space('lg'));
      const compact = controlMetrics('sm', 'pointer').height;
      const account = boxOf(app, 'id:nav-account')!;
      const settings = boxOf(app, 'id:nav-settings');
      const theme = boxOf(app, 'id:nav-theme');
      expect(settings).not.toBeNull();
      expect(theme).not.toBeNull();
      expect(settings!.w).toBe(compact);
      expect(settings!.h).toBe(compact);
      expect(theme!.w).toBe(compact);
      expect(theme!.h).toBe(compact);
      expect(settings!.y).toBe(theme!.y);
      expect(theme!.x - settings!.x - settings!.w).toBe(space('xs'));
      expect(account.w).toBe(ACCOUNT_AVATAR_SIZE);
      expect(account.h).toBe(account.w);
      expect(account.x).toBe(navigation.x);
      expect(theme!.x + theme!.w).toBe(navigation.x + navigation.w);
      expect(account.y + account.h / 2).toBe(theme!.y + theme!.h / 2);
      expect(theme!.y + theme!.h).toBe(780 - space('xs'));
      expect(app.count('role:button[我的账号]')).toBe(1);
    } finally {
      app.dispose();
    }
  });
}
