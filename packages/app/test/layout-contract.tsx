import { type App, expect } from 'nsh/test';
import { open } from './open';
import { hostTests, type TestMode } from './host-tests';
import { controlMetrics, space } from '../../ui/src/foundation';
import { tvSpace } from '../../ui/src/tv';
import { ACCOUNT_AVATAR_SIZE } from '../src/desktop/sidebar-metrics';
import { desktopSidebarGutter, desktopSidebarWidth } from '../src/desktop/ContentColumn';
import { SETTINGS_STORAGE_KEY } from '../src/settings';
import { tvInsets } from '../src/tv/layout';
import { businessCover } from '../src/business-row';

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
  if (path === '/api/v1/account') {
    return ok({ logged_in: false, sync: { state: 'local', pending: 0 }, qr_login_available: true });
  }
  if (path === '/api/v1/search/history' || path === '/api/v1/search/suggestions') {
    return ok({ items: [] });
  }
  if (path === '/api/v1/search/discovery') return ok({ guesses: [], boards: [] });
  // The home catalog needs a real page shape, or it renders its failure state and the shelf
  // this contract measures never appears.
  if (path === '/api/v1/category') {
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
  }
  return ok({ items: [], has_more: false });
};

/** The TV design surface, exactly as the product opens it. */
const screen = { width: 960, height: 540 } as const;
const compactScreen = { width: 800, height: 450 } as const;
const tvLayoutProfiles = [
  { name: 'dark', colorScheme: 'dark', ...screen, fontScale: 1 },
  { name: 'light', colorScheme: 'light', ...screen, fontScale: 1 },
  { name: 'compact 16:9', colorScheme: 'dark', ...compactScreen, fontScale: 1 },
] as const;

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
  const { shared } = hostTests(mode);

  const followOwner = '9007199254740993';
  const followEpoch = 'b'.repeat(32);
  const followRows = [
    {
      series_id: '123',
      drama: {
        series_id: '123',
        title: '重生之后再一次走向属于自己的明亮人生',
        cover: '',
        intro: '',
        episode_count: 80,
      },
      series_status: 'ongoing',
      show_update_frequency: '每周三更新',
      latest_watched_episode: 4,
    },
    { series_id: '124', series_status: 'ended' },
  ];
  const followFixture = (request: { url: string }, delay = 0) => {
    const path = new URL(request.url).pathname;
    if (path === '/api/v1/account') {
      return ok({
        logged_in: true,
        owner_id: followOwner,
        owner_epoch: followEpoch,
        profile: { uid: followOwner, name: '版式合成账号' },
        sync: { state: 'idle', pending: 0 },
      });
    }
    if (path === '/api/v1/library') {
      return ok({ owner_id: followOwner, entries: [], favorites: [] });
    }
    if (path === '/api/v1/follow') {
      return {
        ...ok({ owner_id: followOwner, owner_epoch: followEpoch, items: followRows }),
        delay,
      };
    }
    if (path === '/api/v1/series/detail') return ok(poster);
    return fixture(request);
  };
  for (const profile of tvLayoutProfiles) {
    shared(
      `TV following keeps compact cards and reachable actions in ${profile.name}`,
      async () => {
        const app = await open(entry, {
          ...screen,
          ...profile,
          platform: 'macos',
          reducedMotion: true,
          clock: {},
          network: { '*': (request) => followFixture(request) },
        });
        try {
          await app.waitFor('id:nav-mine');
          await app.press('id:nav-mine');
          await app.press('id:mine-following');
          await app.waitFor('id:following-open-123');
          const toolbar = boxOf(app, 'id:following-toolbar')!;
          const lane = boxOf(app, 'id:following-list')!;
          const first = boxOf(app, 'id:following-row-123')!;
          const second = boxOf(app, 'id:following-row-124')!;
          const title = boxOf(app, 'id:following-title-123')!;
          const action = boxOf(app, 'id:following-open-123')!;
          const cancel = boxOf(app, 'id:following-cancel-123')!;
          expect(first.x).toBe(toolbar.x);
          expect(first.y - (toolbar.y + toolbar.h)).toBe(tvSpace('page'));
          expect(lane.y + lane.h).toBeLessThanOrEqual(profile.height);
          expect(title.x + title.w).toBeLessThanOrEqual(action.x);
          expect(cancel.y).toBeGreaterThanOrEqual(action.y + action.h);
          expect(cancel.y + cancel.h).toBeLessThanOrEqual(first.y + first.h);
          expect(boxOf(app, 'id:following-cover-123')!.h).toBe(businessCover.tvPoster.height);
          if (profile.width === screen.width) {
            expect(first.y).toBe(second.y);
            expect(second.x - (first.x + first.w)).toBe(tvSpace('heading'));
            expect(second.x + second.w).toBe(toolbar.x + toolbar.w);
          } else {
            expect(first.w).toBe(toolbar.w);
            expect(second.y - (first.y + first.h)).toBe(tvSpace('heading'));
          }
          expect(app.shows('id:following-open-124')).toBe(false);
          expect(app.enabled('id:following-cancel-124')).toBe(true);
          await app.wait(120);
          await app.keyboard.press('enter');
          await app.waitFor('id:detail-scroll');
          await app.back();
          await app.wait(100);
          await app.keyboard.press('enter');
          await app.waitFor('id:detail-scroll');
          expect(app.requests().filter((request) => request.method === 'POST')).toEqual([]);
        } finally {
          app.dispose();
        }
      },
    );
  }
  shared('TV following keeps its skeleton inside the bounded list lane', async () => {
    const app = await open(entry, {
      ...screen,
      platform: 'macos',
      reducedMotion: true,
      clock: {},
      network: { '*': (request) => followFixture(request, 20_000) },
    });
    try {
      await app.waitFor('id:nav-mine');
      await app.press('id:nav-mine');
      await app.press('id:mine-following');
      await app.waitFor('id:following-list >> id:following-pending');
      const lane = boxOf(app, 'id:following-list')!;
      expect(lane.h).toBeGreaterThan(screen.height / 2);
      expect(lane.y + lane.h).toBeLessThanOrEqual(screen.height);
      expect(app.shows('id:following-state-loading')).toBe(false);
    } finally {
      app.dispose();
    }
  });
  shared('TV following offers one remote-sized guest login action', async () => {
    const app = await openShell(entry, 'light');
    try {
      await app.press('id:nav-mine');
      await app.press('id:mine-following');
      await app.waitFor('id:following-login');
      const guest = boxOf(app, 'id:following-signed-out')!;
      const login = boxOf(app, 'id:following-login')!;
      expect(guest.h).toBeLessThan(160);
      expect(login.h).toBeGreaterThanOrEqual(space('2xl'));
      expect(login.y + login.h).toBeLessThanOrEqual(guest.y + guest.h);
      expect(app.shows('id:following-refresh')).toBe(false);
      expect(
        app.requests().some((request) => new URL(request.url).pathname === '/api/v1/follow'),
      ).toBe(false);
    } finally {
      app.dispose();
    }
  });
  shared('TV following offers discovery after a successful empty read', async () => {
    const app = await open(entry, {
      ...screen,
      platform: 'macos',
      reducedMotion: true,
      clock: {},
      network: {
        '*': (request) =>
          new URL(request.url).pathname === '/api/v1/follow'
            ? ok({ owner_id: followOwner, owner_epoch: followEpoch, items: [] })
            : followFixture(request),
      },
    });
    try {
      await app.waitFor('id:nav-mine');
      await app.press('id:nav-mine');
      await app.press('id:mine-following');
      await app.waitFor('id:following-empty-discover');
      expect(boxOf(app, 'id:following-empty')!.h).toBeLessThan(160);
      await app.wait(120);
      await app.keyboard.press('enter');
      await app.waitFor('id:category-tv-filters');
    } finally {
      app.dispose();
    }
  });

  const mineEntries = ['123', '124'].map((series_id) => ({
    drama: {
      series_id,
      title: '重生之后再一次走向属于自己的明亮人生',
      cover: '',
      intro: '',
      episode_count: 80,
    },
    episode: 12,
    video_id: '456',
    position: 19,
    duration: 157,
    last_played_at: 1,
  }));
  const mineLibrary = ok({ owner_id: '', favorites: [], entries: mineEntries });
  for (const profile of tvLayoutProfiles) {
    shared(
      `TV library keeps readable rows and management feedback in ${profile.name}`,
      async () => {
        const app = await open(entry, {
          ...screen,
          ...profile,
          platform: 'macos',
          reducedMotion: true,
          clock: {},
          network: {
            '*': (request) => {
              if (new URL(request.url).pathname === '/api/v1/library') {
                return ok({
                  owner_id: '',
                  entries: mineEntries,
                  favorites: [{ drama: mineEntries[0]!.drama, favorite_at: 1 }],
                });
              }
              return fixture(request);
            },
          },
        });
        try {
          await app.waitFor('id:nav-mine');
          await app.press('id:nav-mine');
          await app.press('id:mine-history');
          await app.waitFor('id:history-123');
          const toolbar = boxOf(app, 'id:history-toolbar')!;
          const lane = boxOf(app, 'id:history-list')!;
          const row = boxOf(app, 'id:history-123')!;
          const cover = boxOf(app, 'id:history-cover-123')!;
          expect(row.x).toBe(toolbar.x);
          const second = boxOf(app, 'id:history-124')!;
          if (profile.width === 960) {
            expect(second.y).toBe(row.y);
            expect(second.x - (row.x + row.w)).toBe(tvSpace('heading'));
            expect(second.x + second.w).toBe(toolbar.x + toolbar.w);
            expect(row.w).toBeLessThan(toolbar.w);
          } else {
            expect(row.w).toBe(toolbar.w);
            expect(second.y - (row.y + row.h)).toBe(tvSpace('heading'));
          }
          expect(lane.y - (toolbar.y + toolbar.h)).toBe(tvSpace('page'));
          expect(row.y).toBeGreaterThanOrEqual(lane.y);
          expect(cover.h).toBe(businessCover.tvPoster.height);
          expect(lane.h).toBeGreaterThan(0);
          expect(lane.y + lane.h).toBeLessThanOrEqual(profile.height);
          await app.press('id:history-manage');
          await app.waitFor('id:history-select-123');
          const managed = boxOf(app, 'id:history-123')!;
          expect(managed.h).toBe(row.h);
          const remove = boxOf(app, 'id:history-remove-123')!;
          const detail = boxOf(app, 'id:history-open-123')!;
          const title = boxOf(app, 'id:history-title-123')!;
          expect(title.x + title.w).toBeLessThanOrEqual(detail.x);
          expect(remove.x).toBeGreaterThan(cover.x + cover.w);
          expect(remove.y).toBeGreaterThanOrEqual(detail.y + detail.h);
          expect(boxOf(app, 'id:history-list')!.h).toBeGreaterThan(businessCover.tvPoster.height);
          const background = app.viewStyle('id:history-123')?.backgroundColor;
          await app.press('id:history-select-123');
          expect(app.accessibility('id:history-select-123')?.checked).toBe('true');
          expect(app.viewStyle('id:history-123')?.backgroundColor === background).toBe(false);
          await app.press('id:history-remove-123');
          await app.waitFor('id:history-confirm');
          await app.back();
          await app.wait(100);
          await app.keyboard.press('enter');
          await app.waitFor('id:history-confirm');
          await app.back();
          await app.press('id:library-tabs-favorites');
          await app.waitFor('id:history-123');
          expect(app.shows('id:history-select-123')).toBe(false);
          expect(app.texts().some((value) => value.includes('看到 00:19'))).toBe(false);
          expect(app.requests().filter((request) => request.method === 'DELETE')).toEqual([]);
        } finally {
          app.dispose();
        }
      },
    );
  }

  shared('TV library keeps loading inside its scroll lane', async () => {
    const app = await open(entry, {
      ...screen,
      platform: 'macos',
      reducedMotion: true,
      clock: {},
      network: {
        '*': (request) =>
          new URL(request.url).pathname === '/api/v1/library'
            ? { ...mineLibrary, delay: 20_000 }
            : fixture(request),
      },
    });
    try {
      await app.waitFor('id:nav-mine');
      await app.press('id:nav-mine');
      await app.press('id:mine-history');
      await app.waitFor('id:history-list >> id:library-pending');
      const lane = boxOf(app, 'id:history-list')!;
      expect(lane.h).toBeGreaterThan(screen.height / 2);
      expect(lane.y + lane.h).toBeLessThanOrEqual(screen.height);
      expect(app.enabled('id:history-manage')).toBe(false);
    } finally {
      app.dispose();
    }
  });

  shared('TV library statistics preserve the lane and restore their source', async () => {
    const app = await open(entry, {
      ...screen,
      platform: 'macos',
      reducedMotion: true,
      clock: {},
      network: {
        '*': (request) => {
          const path = new URL(request.url).pathname;
          if (path === '/api/v1/library') return mineLibrary;
          if (path === '/api/v1/account') {
            return ok({
              logged_in: false,
              owner_id: '',
              owner_epoch: 'test-guest',
              sync: { state: 'local', pending: 0 },
            });
          }
          if (path === '/api/v1/watch-statistics') {
            return ok({
              version: 1,
              since: '2026-12-01',
              reset_at_ms: 1,
              revision: 'a'.repeat(32),
              days: [],
            });
          }
          return fixture(request);
        },
      },
    });
    try {
      await app.waitFor('id:nav-mine');
      await app.press('id:nav-mine');
      await app.press('id:mine-history');
      await app.waitFor('id:history-123');
      const before = boxOf(app, 'id:history-list')!;
      await app.press('id:history-statistics');
      await app.waitFor('id:history-statistics-sheet');
      await app.waitFor('id:watch-statistics-panel');
      expect(boxOf(app, 'id:history-list')).toEqual(before);
      await app.back();
      await app.waitFor('id:history-statistics-sheet', { state: 'gone' });
      await app.wait(100);
      await app.keyboard.press('enter');
      await app.waitFor('id:history-statistics-sheet');
      await app.press('id:watch-statistics-close');
      await app.waitFor('id:history-statistics-sheet', { state: 'gone' });
      expect(boxOf(app, 'id:history-list')).toEqual(before);
    } finally {
      app.dispose();
    }
  });
  for (const identity of [
    { label: 'guest', loggedIn: false, name: '', expected: '还未登录', action: '登录账号' },
    {
      label: 'signed in with a long name',
      loggedIn: true,
      name: '这是一位拥有很长很长昵称的短剧观众',
      expected: '这是一位拥有很长很长昵称的短剧观众',
      action: '账号与同步',
    },
    {
      label: 'signed in without a name',
      loggedIn: true,
      name: '',
      expected: '已登录',
      action: '账号与同步',
    },
    {
      label: 'a long name in a compact 16:9 layout',
      loggedIn: true,
      name: '这是一位拥有很长很长昵称的短剧观众',
      expected: '这是一位拥有很长很长昵称的短剧观众',
      action: '账号与同步',
      ...compactScreen,
    },
  ]) {
    shared(`TV Mine account band handles ${identity.label}`, async () => {
      const app = await open(entry, {
        ...screen,
        width: 'width' in identity ? identity.width : screen.width,
        height: 'height' in identity ? identity.height : screen.height,
        fontScale: 1,
        platform: 'macos',
        reducedMotion: true,
        clock: {},
        network: {
          '*': (request) => {
            if (new URL(request.url).pathname === '/api/v1/account') {
              return ok({
                logged_in: identity.loggedIn,
                profile: { uid: 'mine-account', name: identity.name },
                sync: { state: 'local', pending: 0 },
                qr_login_available: true,
              });
            }
            return fixture(request);
          },
        },
      });
      try {
        await app.waitFor('id:nav-mine');
        await app.press('id:nav-mine');
        await app.waitFor(`id:mine-identity >> text:${identity.expected}`);
        await app.waitFor(`id:mine-account >> text:${identity.action}`);
        const band = boxOf(app, 'id:mine-identity')!;
        const overview = boxOf(app, 'id:mine-overview')!;
        const name = boxOf(app, 'id:mine-account-name')!;
        const action = boxOf(app, 'id:mine-account')!;
        const actionText = boxOf(app, 'id:mine-account-action')!;
        expect(action.w).toBe(overview.w);
        expect(band.h).toBeGreaterThan(controlMetrics('lg').height);
        expect(name.x + name.w).toBeLessThanOrEqual(actionText.x);
        expect(actionText.x + actionText.w).toBeLessThanOrEqual(action.x + action.w);
        await app.press('id:mine-account');
        await app.waitFor(identity.loggedIn ? 'id:account-logout' : 'id:account-login-open');
        await app.back();
        await app.waitFor('id:mine-overview');
        await app.wait(100);
        await app.keyboard.press('enter');
        await app.waitFor(identity.loggedIn ? 'id:account-logout' : 'id:account-login-open');
      } finally {
        app.dispose();
      }
    });
  }
  for (
    const profile of [
      ...tvLayoutProfiles.map((profile) => ({ ...profile, locale: 'zh-CN' as const })),
      { name: 'English', colorScheme: 'dark', ...screen, fontScale: 1, locale: 'en-US' },
      {
        name: 'compact English 16:9',
        colorScheme: 'light',
        ...compactScreen,
        fontScale: 1,
        locale: 'en-US',
      },
    ] as const
  ) {
    shared(`TV Mine keeps readable continuation cards in ${profile.name}`, async () => {
      const app = await open(entry, {
        height: profile.height,
        width: profile.width,
        fontScale: profile.fontScale,
        colorScheme: profile.colorScheme,
        locale: profile.locale,
        platform: 'macos',
        reducedMotion: true,
        clock: {},
        network: {
          '*': (request) =>
            new URL(request.url).pathname === '/api/v1/library' ? mineLibrary : fixture(request),
        },
      });
      try {
        await app.waitFor('id:nav-mine');
        await app.press('id:nav-mine');
        if (profile.width === compactScreen.width) await app.scroll('id:mine-scroll', 240);
        const selector = 'id:mine-continue-section >> id:home-continue-123-focus-surface';
        await app.waitFor(selector);
        const viewport = boxOf(app, 'id:mine-scroll')!;
        const overview = boxOf(app, 'id:mine-overview')!;
        const continuation = boxOf(app, 'id:mine-continue-section')!;
        const card = boxOf(app, selector)!;
        expect(continuation.x).toBe(overview.x);
        expect(continuation.w).toBe(overview.w);
        expect(overview.x - viewport.x).toBe(space('sm'));
        expect(continuation.y - (overview.y + overview.h)).toBe(space('xl'));
        expect(card.w).toBeGreaterThanOrEqual(Math.min(320 * profile.fontScale, overview.w));
        const shortcuts = [
          'history',
          'favorites',
          'following',
          'reservations',
          'notifications',
        ].map((destination) => boxOf(app, `id:mine-${destination}`)!);
        for (const shortcut of shortcuts) {
          expect(shortcut.x).toBeGreaterThanOrEqual(overview.x);
          expect(shortcut.x + shortcut.w).toBeLessThanOrEqual(overview.x + overview.w + 1);
          expect(shortcut.y + shortcut.h).toBeLessThanOrEqual(continuation.y);
        }
        if (profile.width === screen.width) {
          expect(shortcuts.every((shortcut) => shortcut.y === shortcuts[0]!.y)).toBe(true);
          expect(card.y + card.h).toBeLessThanOrEqual(viewport.y + viewport.h);
        } else {
          expect(shortcuts.at(-1)!.y).toBeGreaterThan(shortcuts[0]!.y);
        }
        const second = boxOf(
          app,
          'id:mine-continue-section >> id:home-continue-124-focus-surface',
        )!;
        expect(second.y).toBe(card.y);
        expect(second.x - (card.x + card.w)).toBe(space('md'));
      } finally {
        app.dispose();
      }
    });
  }

  for (const fontScale of [1.3, 2]) {
    shared(`TV text accessibility boundary at ${fontScale * 100}%`, async () => {
      const app = await open(entry, {
        ...screen,
        fontScale,
        platform: 'macos',
        colorScheme: 'dark',
        reducedMotion: true,
        clock: {},
        network: { '*': fixture },
      });
      try {
        await app.waitFor('id:nav-mine');
        await app.press('id:nav-mine');
        await app.waitFor('id:mine-account');
        const header = boxOf(app, 'id:tv-header')!;
        const viewport = boxOf(app, 'id:mine-scroll')!;
        expect(viewport.y).toBeGreaterThanOrEqual(header.y + header.h);
        expect(viewport.h).toBeGreaterThan(0);
        expect(viewport.y + viewport.h).toBeLessThanOrEqual(screen.height);
        for (const selector of ['id:nav-mine', 'id:nav-search', 'id:nav-settings']) {
          const action = boxOf(app, selector)!;
          expect(action.x).toBeGreaterThanOrEqual(header.x);
          expect(action.x + action.w).toBeLessThanOrEqual(header.x + header.w);
          expect(action.y + action.h).toBeLessThanOrEqual(header.y + header.h);
        }
        const name = boxOf(app, 'id:mine-account-name')!;
        const label = boxOf(app, 'id:mine-account-action')!;
        expect(name.x + name.w).toBeLessThanOrEqual(label.x);
        await app.scroll('id:mine-scroll', 1000);
        await app.waitFor('id:mine-notifications');
        const action = boxOf(app, 'id:mine-notifications')!;
        expect(action.x).toBeGreaterThanOrEqual(viewport.x);
        expect(action.x + action.w).toBeLessThanOrEqual(viewport.x + viewport.w);
        expect(action.y).toBeGreaterThanOrEqual(viewport.y);
        expect(action.y + action.h).toBeLessThanOrEqual(viewport.y + viewport.h);
        await app.press('id:mine-notifications');
        await app.waitFor('id:notifications-page');
        await app.back();
        await app.waitFor('id:mine-overview');
        await app.wait(100);
        await app.keyboard.press('enter');
        await app.waitFor('id:notifications-page');
      } finally {
        app.dispose();
      }
    });
  }

  shared('TV Mine keeps its shortcut source when returning from favorites', async () => {
    const app = await openShell(entry, 'dark');
    try {
      await app.press('id:nav-mine');
      await app.press('id:mine-favorites');
      await app.waitFor('id:history-page');
      await app.back();
      await app.waitFor('id:mine-overview');
      await app.wait(100);
      await app.keyboard.press('enter');
      await app.waitFor('id:history-page');
    } finally {
      app.dispose();
    }
  });

  shared('TV Mine keeps shortcuts available through continuation loading and retry', async () => {
    let reads = 0;
    const app = await open(entry, {
      ...screen,
      platform: 'macos',
      reducedMotion: true,
      clock: {},
      network: {
        '*': (request) => {
          if (new URL(request.url).pathname !== '/api/v1/library') return fixture(request);
          reads++;
          return reads === 1
            ? { status: 503, body: { ok: false }, delay: 800 }
            : ok({ owner_id: '', favorites: [], entries: [] });
        },
      },
    });
    try {
      await app.waitFor('id:nav-mine');
      await app.press('id:nav-mine');
      await app.waitFor('id:mine-continue-section >> id:home-continue-pending');
      const overview = boxOf(app, 'id:mine-overview')!;
      const pending = boxOf(app, 'id:mine-continue-section >> id:home-continue-pending')!;
      expect(pending.y).toBeGreaterThan(overview.y + overview.h);
      expect(pending.w).toBe(overview.w);
      await app.waitFor('id:mine-continue-section >> id:home-continue-retry');
      expect(app.enabled('id:mine-history')).toBe(true);
      expect(app.enabled('id:mine-account')).toBe(true);
      await app.press('id:mine-continue-section >> role:button[重试]');
      await app.waitFor('id:mine-continue-section >> id:home-continue-discover');
      expect(app.shows('id:mine-continue-section >> id:home-continue-retry')).toBe(false);
      expect(reads).toBe(2);
    } finally {
      app.dispose();
    }
  });

  for (const colorScheme of ['dark', 'light'] as const) {
    shared(`TV ranking skeletons stay inside their lanes in ${colorScheme}`, async () => {
      const app = await open(entry, {
        ...screen,
        platform: 'macos',
        colorScheme,
        reducedMotion: true,
        clock: {},
        network: {
          '*': (request) =>
            new URL(request.url).pathname === '/api/v1/lists/rank'
              ? { ...ok({ items: [], has_more: false }), delay: 20_000 }
              : fixture(request),
        },
      });
      try {
        await app.waitFor('id:nav-rank');
        await app.press('id:nav-rank');
        await app.waitFor('id:ranking-filters-pending');
        await app.waitFor('id:ranking-pending-0');
        const filters = boxOf(app, 'id:ranking-filters-pending')!;
        const posters = boxOf(app, 'id:ranking-pending')!;
        expect(posters.x - (filters.x + filters.w)).toBe(tvSpace('page'));
        let previousBottom = filters.y;
        for (const group of [0, 1, 2]) {
          const block = boxOf(app, `id:ranking-filter-pending-${group}-value`)!;
          expect(block).not.toBeNull();
          expect(block.x).toBe(filters.x + tvSpace('heading'));
          expect(block.x + block.w).toBe(filters.x + filters.w - tvSpace('heading'));
          expect(block.y).toBeGreaterThanOrEqual(previousBottom);
          expect(block.h).toBe(controlMetrics('md').height);
          expect(block.y + block.h).toBeLessThanOrEqual(filters.y + filters.h);
          previousBottom = block.y + block.h;
        }
        const cover = boxOf(app, 'id:ranking-pending-0')!;
        expect(cover.x).toBeGreaterThan(filters.x + filters.w);
        expect(app.shows('id:ranking-filters-toggle')).toBe(false);
      } finally {
        app.dispose();
      }
    });
  }

  shared('TV ranking selectors keep their values and result lane readable', async () => {
    const option = (id: string, label: string, selected = false) => ({
      id,
      label,
      selected,
      children: [],
      panels: [],
    });
    const ranks = [{
      ...option('all', '全部', true),
      children: [option('recommended', '推荐榜', true), option('hot', '热播榜')],
      panels: [{
        type: 'period',
        label: '统计周期',
        options: [
          option('', '本周', true),
          ...Array.from({ length: 23 }, (_, index) => option(`month-${index}`, `统计周期${index}`)),
        ],
      }],
    }, option('comic', '漫剧')];
    for (const profile of tvLayoutProfiles) {
      const app = await open(entry, {
        ...profile,
        platform: 'macos',
        reducedMotion: true,
        clock: {},
        network: {
          '*': (request) =>
            new URL(request.url).pathname === '/api/v1/lists/rank'
              ? ok({
                ranks,
                items: [{ entry: { kind: 'drama', drama: poster } }],
                has_more: false,
                next_offset: 0,
                session_id: 'ranking-layout',
              })
              : fixture(request),
        },
      });
      try {
        await app.waitFor('id:nav-rank');
        await app.press('id:nav-rank');
        await app.waitFor('id:ranking-drama:123');
        const filters = boxOf(app, 'id:ranking-filters')!;
        const results = boxOf(app, 'id:ranking-results')!;
        expect(results.x - filters.x - filters.w).toBe(tvSpace('page'));
        expect(results.y).toBe(filters.y);
        expect(results.h).toBeGreaterThan(profile.height / 2);
        let previousBottom = filters.y;
        for (const group of ['rank', 'sub:["all"]', 'panel:["all"]:period:0']) {
          const action = boxOf(app, `id:ranking-filter-${encodeURIComponent(group)}`)!;
          expect(action.h).toBe(controlMetrics('md').height);
          expect(action.y).toBeGreaterThan(previousBottom);
          expect(action.x).toBe(filters.x + tvSpace('heading'));
          expect(action.x + action.w).toBe(filters.x + filters.w - tvSpace('heading'));
          expect(action.y + action.h).toBeLessThanOrEqual(filters.y + filters.h);
          previousBottom = action.y + action.h;
        }
        expect(app.shows('role:header[推荐榜]')).toBe(true);
        expect(app.shows('id:ranking-choice-rank-comic')).toBe(false);
        const period = encodeURIComponent('panel:["all"]:period:0');
        await app.press(`id:ranking-filter-${period}`);
        await app.waitFor(`id:ranking-options-${period}`);
        await app.wait(80);
        await app.keyboard.press('end');
        await app.wait(80);
        const panel = boxOf(app, `id:ranking-options-${period}`)!;
        const last = boxOf(app, `id:ranking-choice-${period}-month-22`)!;
        expect(last.y).toBeGreaterThan(panel.y + tvSpace('heading'));
        expect(last.y + last.h).toBeLessThanOrEqual(panel.y + panel.h - tvSpace('heading'));
      } finally {
        app.dispose();
      }
    }
  });

  shared('TV header and root pages share the same horizontal frame', async () => {
    const app = await openShell(entry, 'dark');
    try {
      const header = boxOf(app, 'id:tv-header')!;
      for (const selector of [
        'id:home-content',
        'id:home-hero',
        'id:home-continue-section',
        'id:home-catalog-section',
      ]) {
        await app.waitFor(selector);
        const frame = boxOf(app, selector)!;
        expect(frame.x).toBe(header.x);
        expect(frame.w).toBe(header.w);
      }
      for (
        const [destination, selector] of [
          ['id:nav-discover', 'id:category-tv-filters'],
          ['id:nav-rank', 'id:rankings-page'],
          ['id:nav-mine', 'id:mine-overview'],
          ['id:nav-settings', 'id:settings-page'],
        ] as const
      ) {
        await app.press(destination);
        await app.waitFor(selector);
        const frame = boxOf(app, selector)!;
        expect(frame.x).toBe(header.x);
        expect(frame.w).toBe(header.w);
      }
    } finally {
      app.dispose();
    }
  });

  for (const profile of tvLayoutProfiles) {
    shared(`TV discover filters leave a usable result lane in ${profile.name}`, async () => {
      const app = await open(entry, {
        ...profile,
        platform: 'macos',
        reducedMotion: true,
        clock: {},
        network: { '*': fixture },
      });
      try {
        await app.waitFor('id:nav-discover');
        await app.press('id:nav-discover');
        await app.waitFor('id:filter-sort-online_time');
        const filters = boxOf(app, 'id:category-tv-filters')!;
        const genre = boxOf(app, 'id:filter-genre-all')!;
        const sort = boxOf(app, 'id:filter-sort-all')!;
        const theme = boxOf(app, 'id:discover-theme-trigger')!;
        const calendar = boxOf(app, 'id:discover-calendar')!;
        const results = boxOf(app, 'id:category-results')!;
        expect(genre.x).toBe(sort.x);
        expect(genre.h).toBe(controlMetrics('md').height);
        expect(sort.h).toBe(genre.h);
        expect(theme.h).toBe(genre.h);
        expect(calendar.h).toBe(genre.h);
        expect(calendar.y + calendar.h / 2).toBe(genre.y + genre.h / 2);
        expect(theme.y + theme.h / 2).toBe(sort.y + sort.h / 2);
        expect(sort.y - genre.y - genre.h).toBeGreaterThanOrEqual(tvSpace('control'));
        expect(theme.x).toBe(calendar.x);
        expect(theme.x + theme.w).toBeLessThanOrEqual(filters.x + filters.w);
        expect(results.y - filters.y - filters.h).toBe(tvSpace('page'));
        expect(results.h).toBeGreaterThan(profile.height / 3);
      } finally {
        app.dispose();
      }
    });
  }

  shared(
    'TV discover theme chooser commits only on confirmation and restores its trigger',
    async () => {
      let selectedTheme = '';
      const themes = Array.from({ length: 32 }, (_, index) => ({
        id: `theme-${index}`,
        label: `题材${index}`,
      }));
      const app = await open(entry, {
        ...screen,
        platform: 'macos',
        reducedMotion: true,
        clock: {},
        network: {
          '*': (request) => {
            const url = new URL(request.url);
            if (url.pathname !== '/api/v1/category') return fixture(request);
            selectedTheme = url.searchParams.get('category_dim_theme') ?? '';
            return ok({
              items: [poster],
              filters: [
                { type: 'category_dim_theme', options: themes },
                { type: 'sort', options: [{ id: 'online_time', label: '最新' }] },
              ],
              has_more: false,
              session_id: 'discover-filters',
              next_offset: 0,
            });
          },
        },
      });
      try {
        await app.waitFor('id:nav-discover');
        await app.press('id:nav-discover');
        await app.waitFor('id:filter-sort-online_time');
        await app.press('id:discover-theme-trigger');
        await app.waitFor('id:discover-theme-panel');
        await app.wait(80);
        await app.keyboard.press('end');
        expect(selectedTheme).toBe('');
        await app.keyboard.press('escape');
        await app.wait(80);
        expect(app.shows('id:discover-theme-panel')).toBe(false);
        expect(selectedTheme).toBe('');
        await app.keyboard.press('enter');
        await app.waitFor('id:discover-theme-panel');
        await app.wait(80);
        await app.keyboard.press('end');
        await app.keyboard.press('enter');
        await app.waitFor('text:题材 · 题材31');
        expect(selectedTheme).toBe('theme-31');
        expect(app.shows('id:discover-theme-panel')).toBe(false);
        await app.wait(80);
        await app.keyboard.press('enter');
        await app.waitFor('id:discover-theme-panel');
        await app.wait(80);
        await app.keyboard.press('enter');
        await app.wait(80);
        expect(app.shows('id:discover-theme-panel')).toBe(false);
        expect(selectedTheme).toBe('theme-31');
      } finally {
        app.dispose();
      }
    },
  );

  for (const colorScheme of ['dark', 'light'] as const) {
    shared(`TV shell keeps its token-owned geometry in ${colorScheme}`, async () => {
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
        const header = boxOf(app, 'id:tv-header');
        expect(header).not.toBeNull();
        expect(header!.x).toBe(content!.x);
        expect(header!.w).toBe(content!.w);
        expect(scroll!.y - (header!.y + header!.h)).toBe(space('lg'));

        await app.waitFor('id:home-hero');
        const hero = boxOf(app, 'id:home-hero')!;
        const continuation = boxOf(app, 'id:home-continue-section')!;
        const catalog = boxOf(app, 'id:home-catalog-section')!;
        for (const section of [hero, continuation, catalog]) {
          expect(section.x).toBe(header!.x);
          expect(section.w).toBe(header!.w);
        }
        expect(continuation.y - (hero.y + hero.h)).toBe(space('xl'));
        expect(catalog.y - (continuation.y + continuation.h)).toBe(space('xl'));
        const heading = boxOf(app, 'id:home-catalog-heading')!;
        const shelf = boxOf(app, 'id:home-catalog-shelf')!;
        expect(shelf.y - (heading.y + heading.h)).toBe(space('md'));

        const toolHeight = 40;
        const search = boxOf(app, 'id:nav-search');
        const settings = boxOf(app, 'id:nav-settings');
        expect(search).not.toBeNull();
        expect(settings).not.toBeNull();
        expect(search!.h).toBeGreaterThanOrEqual(toolHeight);
        expect(settings!.w).toBe(settings!.h); // an icon-only control is square

        const destination = boxOf(app, 'id:nav-home');
        expect(destination!.h).toBe(toolHeight);
        expect(destination!.h).toBe(search!.h);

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

  shared('TV search prioritizes the remote keyboard and keeps the editor compact', async () => {
    const app = await open(entry, {
      ...screen,
      platform: 'macos',
      reducedMotion: true,
      clock: {},
      network: { '*': fixture, 'POST *': () => ok({}) },
    });
    try {
      await app.waitFor('id:nav-search');
      await app.press('id:nav-search');
      await app.waitFor('id:search-input');
      await app.waitFor('id:search-keyboard-A');
      const field = boxOf(app, 'id:search-field')!;
      const keyboard = boxOf(app, 'id:search-keyboard')!;
      expect(keyboard.y).toBeGreaterThanOrEqual(field.y + field.h + tvSpace('heading'));
      expect(boxOf(app, 'id:search-keyboard-A')!.y).toBe(keyboard.y);
      await app.keyboard.press('down');
      await app.keyboard.press('enter');
      expect(app.value('id:search-input')).toBe('A');
    } finally {
      app.dispose();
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
      const covers = Array.from(
        { length: 5 },
        (_, index) => boxOf(app, `id:category-pending-0-${index}`),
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
      expect(boxOf(app, 'id:nav-history')!.y - (calendar.y + calendar.h)).toBe(space('md'));
      const footerRow = controlMetrics('lg', 'pointer').height;
      const rowWidth = desktopSidebarWidth() - desktopSidebarGutter() * 2;
      const account = boxOf(app, 'id:nav-account')!;
      expect(app.shows('id:nav-settings')).toBe(false);
      expect(app.shows('id:nav-theme')).toBe(false);
      expect(app.shows('id:nav-language')).toBe(false);
      expect(app.shows('id:nav-logout')).toBe(false);
      expect(account.x).toBe(navigation.x);
      expect(account.h).toBe(footerRow);
      expect(account.w).toBe(rowWidth);
      expect(account.w).toBe(navigation.w);
      expect(account.y + account.h).toBe(780 - space('xs'));
      const avatar = app.layout('id:nav-account-avatar')!;
      expect(avatar.width).toBe(ACCOUNT_AVATAR_SIZE);
      expect(avatar.height).toBe(ACCOUNT_AVATAR_SIZE);
      expect(avatar.x).toBe(navigation.x + space('xs'));
      expect(avatar.y + avatar.height / 2).toBe(account.y + account.h / 2);
      const navLabel = app.layout('id:nav-home >> text:发现')!;
      expect(navLabel.x).toBe(
        navigation.x + space('xs') + controlMetrics('lg', 'pointer').iconSize + space('xs'),
      );
      const accountLabel = app.layout('id:nav-account >> text:账号')!;
      expect(accountLabel.x).toBe(avatar.x + avatar.width + space('xs'));
      expect(app.count('role:button[我的账号]')).toBe(1);
      expect(app.count('role:button[更多]')).toBe(0);

      await app.press('id:nav-account');
      await app.waitFor('id:nav-account-menu-label');
      await app.waitFor('id:nav-account-page');
      await app.waitFor('id:nav-settings');
      await app.waitFor('id:nav-theme');
      await app.waitFor('id:nav-language');
      // The sign-out group exists only while signed in; this shell is a guest.
      expect(app.shows('id:nav-logout')).toBe(false);
      const head = boxOf(app, 'id:nav-account-menu-label')!;
      const accountItem = boxOf(app, 'id:nav-account-page')!;
      const settingsItem = boxOf(app, 'id:nav-settings')!;
      const themeItem = boxOf(app, 'id:nav-theme')!;
      const languageItem = boxOf(app, 'id:nav-language')!;
      expect(head.x).toBe(accountItem.x);
      expect(head.y + head.h).toBeLessThanOrEqual(accountItem.y);
      expect(settingsItem.x).toBe(themeItem.x);
      expect(languageItem.x).toBe(accountItem.x);
      expect(settingsItem.w).toBe(accountItem.w);
      expect(themeItem.w).toBe(accountItem.w);
      expect(languageItem.w).toBe(accountItem.w);
      expect(accountItem.y + accountItem.h).toBeLessThanOrEqual(settingsItem.y);
      expect(themeItem.y).toBeGreaterThanOrEqual(settingsItem.y + settingsItem.h);
      expect(languageItem.y).toBeGreaterThanOrEqual(themeItem.y + themeItem.h);
      // Upward against the account row, one column inside the rail's content width.
      expect(languageItem.y + languageItem.h).toBeLessThanOrEqual(account.y);
      expect(accountItem.x).toBeGreaterThanOrEqual(account.x);
      expect(accountItem.x + accountItem.w).toBeLessThanOrEqual(account.x + account.w);
      expect(app.layout('id:nav-account-page >> text:我的账号')).not.toBeNull();
      expect(app.layout('id:nav-settings >> text:设置')).not.toBeNull();
      expect(app.layout('id:nav-theme >> text:界面主题')).not.toBeNull();
      expect(app.layout('id:nav-language >> text:语言')).not.toBeNull();

      // The theme submenu opens beside its row with the current appearance checked.
      await app.press('id:nav-theme');
      await app.waitFor('id:nav-theme-system');
      await app.waitFor('id:nav-theme-dark');
      await app.waitFor('id:nav-theme-light');
      expect(app.accessibility('id:nav-theme-system')?.checked).toBe('true');
      expect(app.accessibility('id:nav-theme-dark')?.checked).toBe('false');
      const themeDark = boxOf(app, 'id:nav-theme-dark')!;
      expect(themeDark.x).toBeGreaterThan(themeItem.x + themeItem.w);
      await app.press('id:nav-theme-dark');
      await app.waitUntil(
        () => JSON.parse(app.storage()[SETTINGS_STORAGE_KEY] ?? '{}').theme === 'dark',
      );
      await app.waitUntil(() => !app.shows('id:nav-account-page'));
      await app.wait(400);

      // The language submenu changes the menu's own copy as soon as it is chosen.
      await app.press('id:nav-account');
      await app.waitFor('id:nav-language');
      await app.press('id:nav-language');
      await app.waitFor('id:nav-language-en');
      expect(app.layout('id:nav-language-en >> text:English')).not.toBeNull();
      await app.press('id:nav-language-en');
      await app.waitUntil(
        () => JSON.parse(app.storage()[SETTINGS_STORAGE_KEY] ?? '{}').language === 'en',
      );
      await app.waitUntil(() => !app.shows('id:nav-account-page'));
      await app.wait(400);
      await app.press('id:nav-account');
      await app.waitFor('id:nav-account-page');
      await app.waitFor('id:nav-language');
      expect(app.layout('id:nav-account-page >> text:My account')).not.toBeNull();
      expect(app.layout('id:nav-settings >> text:Settings')).not.toBeNull();
      expect(app.layout('id:nav-theme >> text:Theme')).not.toBeNull();
      expect(app.layout('id:nav-language >> text:Language')).not.toBeNull();
    } finally {
      app.dispose();
    }
  });

  shared(
    'the account menu signs a profile out from the rail and hides the sign-out group after',
    async () => {
      const owner = '9007199254740993';
      const epoch = 'b'.repeat(32);
      let account: {
        logged_in: boolean;
        owner_id: string;
        owner_epoch: string;
        profile?: { uid: string; name: string };
        sync: { state: string; pending: number };
      } = {
        logged_in: true,
        owner_id: owner,
        owner_epoch: epoch,
        profile: { uid: owner, name: '版式合成账号' },
        sync: { state: 'idle', pending: 0 },
      };
      const commands: string[] = [];
      const signedInFixture = (request: { url: string; body?: string | null }) => {
        const path = new URL(request.url).pathname;
        if (path === '/api/v1/account') return ok(account);
        const library = { owner_id: account.owner_id, entries: [], favorites: [] };
        if (path === '/api/v1/library') return ok(library);
        if (path === '/api/v1/account/state') return ok({ account, library });
        if (path === '/api/v1/account/command') {
          const payload = JSON.parse(request.body || '{}') as { command?: { action?: string } };
          const command = payload.command ?? {};
          commands.push(command.action ?? '');
          if (command.action !== 'logout') {
            return {
              status: 400,
              body: { ok: false, error: 'Unexpected synthetic account action' },
            };
          }
          account = {
            logged_in: false,
            owner_id: '',
            owner_epoch: 'c'.repeat(32),
            sync: { state: 'local', pending: 0 },
          };
          return ok({ account, library: { owner_id: '', entries: [], favorites: [] } });
        }
        return fixture(request);
      };
      const app = await open(entry, {
        width: 1180,
        height: 780,
        platform: 'macos',
        reducedMotion: true,
        network: { '*': signedInFixture, 'POST *': signedInFixture },
      });
      try {
        await app.waitFor('id:nav-account >> text:版式合成账号', { timeout: 20_000 });
        await app.press('id:nav-account');
        await app.waitFor('id:nav-account-menu-label >> text:版式合成账号');
        await app.waitFor('id:nav-logout');
        expect(app.layout('id:nav-logout >> text:退出登录')).not.toBeNull();
        await app.press('id:nav-logout');
        await app.waitUntil(() => commands.includes('logout'));
        expect(commands).toEqual(['logout']);
        await app.waitFor('id:nav-account >> text:账号');
        await app.wait(400);
        await app.press('id:nav-account');
        await app.waitFor('id:nav-account-page');
        expect(app.shows('id:nav-logout')).toBe(false);
        expect(app.layout('id:nav-account-menu-label >> text:未登录')).not.toBeNull();
      } finally {
        app.dispose();
      }
    },
  );
}
