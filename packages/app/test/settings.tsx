import { expect, type OpenOptions, type StubRequest, type StubResponse } from 'nsh/test';
import { open } from './open';
import { hostTests, type TestMode } from './host-tests';
import { SETTINGS_STORAGE_KEY } from '../src/settings';
import { PLAYBACK_DIAGNOSTICS_STORAGE_KEY } from '../src/playback-diagnostics';
import { controlMetrics, space } from '../../ui/src/foundation';
import { tvSpace } from '../../ui/src/tv';

const ok = (data: unknown): StubResponse => ({ body: { ok: true, data } });

const hongguoProvider = {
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

/** Synthetic responses only exercise the production App/store; functional acceptance stays external. */
function fixture(request: StubRequest): StubResponse {
  const url = new URL(request.url);
  if (url.pathname === '/api/v1/providers/hongguo') {
    return ok({
      provider: hongguoProvider,
      builtin: true,
      installed: true,
      pending_consent: false,
      network_domains: [],
      permissions: [],
    });
  }
  if (url.pathname === '/api/v1/search/history') return ok({ items: [] });
  if (url.pathname === '/api/v1/search/suggestions') return ok({ items: [] });
  if (url.pathname === '/api/v1/search/discovery') return ok({ guesses: [], boards: [] });
  if (url.pathname === '/api/v1/library') return ok({ favorites: [], entries: [], owner_id: '' });
  if (url.pathname === '/api/v1/account') {
    return ok({
      logged_in: false,
      sync: { state: 'local', pending: 0 },
      owner_id: '',
      owner_epoch: 'c'.repeat(32),
      qr_login_available: true,
      phone_login_available: true,
    });
  }
  if (url.pathname === '/api/v1/category') {
    return ok({
      items: [],
      filters: [],
      has_more: false,
      session_id: 'settings-fixture',
      next_offset: 0,
    });
  }
  if (url.pathname === '/api/v1/search') {
    return ok({
      provider_id: 'hongguo',
      items: [],
      has_more: false,
      next_offset: 0,
      source: 'app',
    });
  }
  if (url.pathname === '/api/v1/notifications') return ok({ items: [], unread: 0 });
  if (url.pathname === '/api/v1/play/cache') {
    return ok({ used_bytes: 0, reclaimable_entries: 0 });
  }
  if (url.pathname === '/api/v1/play/cache/clear') {
    return ok({
      removed_entries: 0,
      usage: { used_bytes: 0, reclaimable_entries: 0 },
    });
  }
  return ok({ items: [] });
}
const network = { '*': fixture, 'POST *': fixture };

const stored = (app: { storage(): Record<string, string> }) => {
  const raw = app.storage()[SETTINGS_STORAGE_KEY];
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : undefined;
};

export function registerSettingsTests(
  target: 'desktop' | 'tv' = 'desktop',
  entry = './App.tsx',
  mode: TestMode = 'all',
  previewEntry = './SuitePreview.tsx',
) {
  const { shared } = hostTests(mode);
  const selectPanel = async (app: Awaited<ReturnType<typeof open>>, panel: string) => {
    await app.press(`id:${target === 'tv' ? 'settings-panel' : 'settings-tab'}-${panel}`);
  };
  const dimensions = {
    width: target === 'tv' ? 1920 : 1440,
    height: target === 'tv' ? 1080 : 1000,
  };
  const sectionGap = target === 'tv' ? tvSpace('section') : space('sm');
  const openSettings = async (
    options: {
      storage?: Record<string, string>;
      modules?: OpenOptions['modules'];
      network?: OpenOptions['network'];
      fontScale?: OpenOptions['fontScale'];
      host?: OpenOptions['host'];
    } = {},
  ) => {
    const app = await open(entry, {
      ...dimensions,
      platform: target === 'tv' ? 'android' : 'macos',
      reducedMotion: true,
      network,
      ...options,
    });
    if (target === 'tv') {
      await app.waitFor('id:nav-settings');
      await app.press('id:nav-settings');
    } else {
      await app.waitFor('id:nav-account');
      await app.press('id:nav-account');
      await app.waitFor('id:nav-settings');
      await app.press('id:nav-settings');
    }
    await app.waitFor('id:settings-page');
    return app;
  };

  shared(
    'settings background playback explains its disabled state on unverified hosts and is absent on TV',
    async () => {
      const app = await openSettings({
        storage: { [SETTINGS_STORAGE_KEY]: JSON.stringify({ backgroundPlayback: true }) },
      });
      await selectPanel(app, 'playback');
      if (target === 'desktop') {
        await app.waitFor('id:settings-background-playback-row');
        expect(app.enabled('id:settings-background-playback')).toBe(false);
        expect(app.texts().some((value) => value.includes('此设备暂不支持后台播放'))).toBe(true);
        for (const theme of ['light', 'dark'] as const) {
          await app.setColorScheme(theme);
          expect(app.accessibility('id:settings-background-playback')).toMatchObject({
            role: 'switch',
            name: '后台播放',
            disabled: true,
            checked: 'false',
            description: '此设备暂不支持后台播放。',
          });
        }
        const stored = app.storage()[SETTINGS_STORAGE_KEY];
        await expect(app.press('id:settings-background-playback')).rejects.toMatchObject({
          code: 'ERR_NSH_TEST_DISABLED',
        });
        expect(app.storage()[SETTINGS_STORAGE_KEY]).toBe(stored);
      } else {
        expect(app.shows('id:settings-background-playback-row')).toBe(false);
      }
    },
  );

  if (target === 'desktop') {
    shared(
      'desktop settings close with the app version and offer no dead auxiliary entries',
      async () => {
        // Desktop switches modules with one tab row; the app version lives in About. Tipping and
        // third-party app promotion were removed by product decision, so neither may reappear as
        // a label, a panel or a placeholder row.
        const app = await openSettings();
        expect(app.shows('id:settings-tab-updates')).toBe(false);
        await selectPanel(app, 'about');
        await app.waitFor('id:settings-about');
        expect(app.texts().some((text) => /开源许可/.test(text))).toBe(true);
        expect(app.texts().some((text) => /构建版本/.test(text))).toBe(false);
        expect(app.texts().some((text) => /打赏|应用推荐/.test(text))).toBe(false);
      },
    );
  }

  shared('settings page lists only real preferences and persists a playback change', async () => {
    const app = await openSettings();
    expect(app.shows(`id:${target === 'tv' ? 'settings-panel' : 'settings-tab'}-updates`)).toBe(
      false,
    );
    for (const section of ['外观', '播放', '账号', '本机数据']) {
      expect(app.texts().some((text) => text.includes(section))).toBe(true);
    }
    // Tipping and third-party app promotion are out of scope, so no panel or placeholder remains.
    expect(app.shows('id:settings-panel-support')).toBe(false);
    expect(app.shows('id:settings-panel-recommendations')).toBe(false);
    expect(app.texts().some((text) => /打赏|应用推荐/.test(text))).toBe(false);
    // The headless entry has no update adapter, so the update section stays absent.
    expect(app.shows('id:settings-auto-updates-row')).toBe(false);
    await selectPanel(app, 'playback');
    await app.waitUntil(() => app.enabled('id:settings-autoplay'));
    await selectPanel(app, 'local-data');
    expect(app.enabled('id:settings-reset')).toBe(false);
    await selectPanel(app, 'playback');
    await app.press('id:settings-autoplay');
    await app.waitUntil(() => stored(app)?.autoplayNext === false);
    await selectPanel(app, 'local-data');
    expect(app.enabled('id:settings-reset')).toBe(true);
    await app.press('id:settings-reset');
    expect(stored(app)?.autoplayNext).toBe(false);
    await app.press('id:settings-reset-confirm-confirm');
    await app.waitUntil(() => stored(app)?.autoplayNext === true);
    expect(app.enabled('id:settings-reset')).toBe(false);
    expect(app.texts().some((text) => text.includes('设置未能保存'))).toBe(false);
  });

  shared('settings rows use square separators and never cap the list', async () => {
    const app = await openSettings();
    await app.waitFor('id:settings-language-row');
    await app.waitFor('id:settings-theme-divider');
    const appearanceDivider = app.viewStyle('id:settings-theme-divider');
    expect(appearanceDivider?.cornerRadii ?? null).toBeNull();
    expect(appearanceDivider?.borderWidths ?? null).toBeNull();
    expect(appearanceDivider?.backgroundColor).toBeTruthy();
    const themeRow = app.layout('id:settings-theme-row');
    const divider = app.layout('id:settings-theme-divider');
    const languageRow = app.layout('id:settings-language-row');
    expect(themeRow).not.toBeNull();
    expect(divider).not.toBeNull();
    expect(languageRow).not.toBeNull();
    expect(divider!.y).toBeGreaterThanOrEqual(themeRow!.y + themeRow!.height);
    expect(divider!.y + divider!.height).toBeLessThanOrEqual(languageRow!.y);
    await selectPanel(app, 'playback');
    await app.waitUntil(() => app.enabled('id:settings-autoplay'));
    await app.waitFor('id:settings-remember-row');
    await app.waitFor('id:settings-quality-row');
    await app.waitFor('id:settings-rate-row');
    await app.waitFor('id:settings-remember-volume-row');
    await app.waitFor('id:settings-autoplay-divider');
    await app.waitFor('id:settings-autoplay-season-row');
    await app.waitFor('id:settings-autoplay-season-divider');
    await app.waitFor('id:settings-remember-divider');
    await app.waitFor('id:settings-seek-row');
    await app.waitFor('id:settings-seek-divider');
    await app.waitFor('id:settings-quality-divider');
    await app.waitFor('id:settings-rate-divider');
    for (
      const id of [
        'settings-autoplay-divider',
        'settings-autoplay-season-divider',
        'settings-remember-divider',
        'settings-seek-divider',
        'settings-quality-divider',
        'settings-rate-divider',
      ]
    ) {
      const style = app.viewStyle(`id:${id}`);
      expect(style?.cornerRadii ?? null).toBeNull();
      expect(style?.borderWidths ?? null).toBeNull();
      expect(style?.backgroundColor).toBeTruthy();
    }
    expect(app.shows('id:settings-remember-volume-divider')).toBe(target === 'desktop');
    await selectPanel(app, 'local-data');
    await app.waitFor('id:settings-cache-row');
    await app.waitFor('id:settings-cache-divider');
    await app.waitFor('id:settings-local-data-row');
    expect(app.enabled('id:settings-cache-clear')).toBe(false);
    const cacheRow = app.layout('id:settings-cache-row');
    const cacheDivider = app.layout('id:settings-cache-divider');
    const resetRow = app.layout('id:settings-local-data-row');
    expect(cacheRow && cacheDivider && resetRow).toBeTruthy();
    expect(cacheDivider!.y).toBeGreaterThanOrEqual(cacheRow!.y + cacheRow!.height);
    expect(cacheDivider!.y + cacheDivider!.height).toBeLessThanOrEqual(resetRow!.y);
    const dividerStyle = app.viewStyle('id:settings-cache-divider');
    expect(dividerStyle?.cornerRadii ?? null).toBeNull();
    expect(dividerStyle?.borderWidths ?? null).toBeNull();
    expect(dividerStyle?.backgroundColor).toBeTruthy();
    expect(app.shows('id:settings-local-data-divider')).toBe(false);
    app.dispose();
  });

  shared('settings: playback cache shows real bytes and cleans idle entries once', async () => {
    let usage = { used_bytes: 1536, reclaimable_entries: 1 };
    const clears: unknown[] = [];
    const network = (request: StubRequest): StubResponse => {
      const url = new URL(request.url);
      if (url.pathname === '/api/v1/play/cache') return ok(usage);
      if (url.pathname === '/api/v1/play/cache/clear') {
        clears.push(JSON.parse(request.body || '{}'));
        usage = { used_bytes: 512, reclaimable_entries: 0 };
        return { ...ok({ removed_entries: 1, usage }), delay: 250 };
      }
      return fixture(request);
    };
    const app = await openSettings({ network: { '*': network, 'POST *': network } });
    try {
      await selectPanel(app, 'local-data');
      await app.waitUntil(() => app.texts().some((text) => text.includes('1.5 KB')));
      await app.waitUntil(() => app.enabled('id:settings-cache-clear'));
      expect(app.texts().some((text) => text.includes('1 个闲置条目可清理'))).toBe(true);
      expect(app.texts().some((text) => text.includes('512 MB'))).toBe(false);
      await app.press('id:settings-cache-clear');
      await app.waitUntil(() => app.texts().some((text) => text.includes('正在清理')));
      expect(app.enabled('id:settings-cache-clear')).toBe(false);
      await app.waitUntil(() => app.texts().some((text) => text.includes('已清理 1 个闲置条目')));
      expect(app.texts().some((text) => text.includes('512 B'))).toBe(true);
      expect(app.enabled('id:settings-cache-clear')).toBe(false);
      expect(clears).toEqual([{}]);
    } finally {
      app.dispose();
    }
  });

  shared('settings: playback cache distinguishes loading, empty and in-use usage', async () => {
    let used = 0;
    let delay = 800;
    const network = (request: StubRequest): StubResponse => {
      const url = new URL(request.url);
      if (url.pathname === '/api/v1/play/cache') {
        return { ...ok({ used_bytes: used, reclaimable_entries: 0 }), delay };
      }
      return fixture(request);
    };
    const loading = await openSettings({ network: { '*': network, 'POST *': network } });
    try {
      await selectPanel(loading, 'local-data');
      await loading.waitFor('id:settings-cache-row');
      await loading.waitUntil(() =>
        loading.texts().some((text) => text.includes('正在读取播放缓存占用'))
      );
      expect(loading.enabled('id:settings-cache-clear')).toBe(false);
      expect(loading.texts().some((text) => text.includes('0 B'))).toBe(false);
      await loading.waitUntil(() =>
        loading.texts().some((text) => text.includes('当前没有占用播放缓存'))
      );
      expect(loading.enabled('id:settings-cache-clear')).toBe(false);
    } finally {
      loading.dispose();
    }
    used = 4096;
    delay = 0;
    const inUse = await openSettings({ network: { '*': network, 'POST *': network } });
    try {
      await selectPanel(inUse, 'local-data');
      await inUse.waitUntil(() => inUse.texts().some((text) => text.includes('4 KB')));
      expect(inUse.texts().some((text) => text.includes('当前占用仍在播放或尚未闲置'))).toBe(true);
      expect(inUse.enabled('id:settings-cache-clear')).toBe(false);
    } finally {
      inUse.dispose();
    }
  });

  shared('settings: playback cache failure keeps its last real value and recovers', async () => {
    const usage = { used_bytes: 4096, reclaimable_entries: 1 };
    let failRead = true;
    let failClear = true;
    let reads = 0;
    let clears = 0;
    const network = (request: StubRequest): StubResponse => {
      const url = new URL(request.url);
      if (url.pathname === '/api/v1/play/cache') {
        reads++;
        return failRead
          ? { status: 503, body: { ok: false, code: 'CACHE_UNAVAILABLE', error: 'synthetic' } }
          : ok(usage);
      }
      if (url.pathname === '/api/v1/play/cache/clear') {
        clears++;
        if (failClear) {
          return { status: 503, body: { ok: false, code: 'CACHE_BUSY', error: 'synthetic' } };
        }
        return ok({ removed_entries: 1, usage: { used_bytes: 1024, reclaimable_entries: 0 } });
      }
      return fixture(request);
    };
    const app = await openSettings({ network: { '*': network, 'POST *': network } });
    try {
      await selectPanel(app, 'local-data');
      await app.waitUntil(() => app.texts().some((text) => text.includes('播放缓存占用未能读取')));
      expect(app.texts().some((text) => text.includes('0 B'))).toBe(false);
      expect(app.enabled('id:settings-cache-clear')).toBe(false);
      failRead = false;
      await app.press('id:settings-cache-row-retry');
      await app.waitUntil(() => app.texts().some((text) => text.includes('4 KB')));
      await app.waitUntil(() => app.enabled('id:settings-cache-clear'));
      expect(reads).toBeGreaterThanOrEqual(2);

      await app.press('id:settings-cache-clear');
      await app.waitUntil(() => app.texts().some((text) => text.includes('播放缓存未能清理')));
      expect(app.texts().some((text) => text.includes('4 KB'))).toBe(true);
      expect(app.texts().some((text) => text.includes('已清理'))).toBe(false);
      failClear = false;
      await app.press('id:settings-cache-row-retry');
      await app.waitUntil(() => app.texts().some((text) => text.includes('已清理 1 个闲置条目')));
      expect(app.texts().some((text) => text.includes('1 KB'))).toBe(true);
      expect(clears).toBe(2);
      expect(app.enabled('id:settings-cache-clear')).toBe(false);
    } finally {
      app.dispose();
    }
  });

  shared('TV local-data cache remains readable and reachable at 200% text', async () => {
    if (target !== 'tv') return;
    const network = (request: StubRequest): StubResponse => {
      const url = new URL(request.url);
      if (url.pathname === '/api/v1/play/cache') {
        return ok({ used_bytes: 12 * 1024 * 1024, reclaimable_entries: 3 });
      }
      return fixture(request);
    };
    const app = await openSettings({
      fontScale: 2,
      network: { '*': network, 'POST *': network },
    });
    try {
      await selectPanel(app, 'local-data');
      await app.waitUntil(() => app.texts().some((text) => text.includes('12 MB')));
      const viewport = app.layout('id:settings-content');
      const row = app.layout('id:settings-cache-row');
      const action = app.layout('id:settings-cache-clear');
      const divider = app.layout('id:settings-cache-divider');
      const reset = app.layout('id:settings-local-data-row');
      expect(viewport && row && action && divider && reset).toBeTruthy();
      for (const box of [row!, action!, divider!, reset!]) {
        expect(box.x).toBeGreaterThanOrEqual(viewport!.x);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport!.x + viewport!.width);
      }
      expect(action!.x).toBeGreaterThanOrEqual(row!.x);
      expect(action!.x + action!.width).toBeLessThanOrEqual(row!.x + row!.width);
      expect(divider!.y).toBeGreaterThanOrEqual(row!.y + row!.height);
      expect(reset!.y).toBeGreaterThanOrEqual(divider!.y + divider!.height);
      expect(app.enabled('id:settings-cache-clear')).toBe(true);
    } finally {
      app.dispose();
    }
  });

  shared(
    'settings: account panel lays identity, library and content out as full-width surfaces',
    async () => {
      const app = await openSettings();
      try {
        await selectPanel(app, 'account');
        await app.waitFor('id:account-summary');
        await app.waitFor('id:account-library');
        await app.waitFor('id:account-content');
        // The guest summary says what signing in adds without crowding its action.
        expect(app.texts().some((text) => text.includes('还未登录'))).toBe(true);
        expect(app.texts().some((text) => text.includes('登录后可同步观看记录与收藏'))).toBe(true);
        expect(app.shows('id:account-login-open')).toBe(true);
        const links = [
          'account-history',
          'account-favorites',
          'account-following',
          'account-reservations',
          'account-notifications',
        ];
        for (const id of links) await app.waitFor(`id:${id}`);
        // Guests have nothing to sync or merge yet.
        expect(app.shows('id:account-sync')).toBe(false);
        expect(app.shows('id:account-sync-state')).toBe(false);
        expect(app.shows('id:account-import-open')).toBe(false);

        const summary = app.layout('id:account-summary');
        const library = app.layout('id:account-library');
        const content = app.layout('id:account-content');
        expect(summary && library && content).toBeTruthy();
        for (const box of [library!, content!]) {
          expect(box.x).toBe(summary!.x);
          expect(box.width).toBe(summary!.width);
        }
        expect(library!.y).toBeGreaterThanOrEqual(summary!.y + summary!.height);
        expect(content!.y).toBeGreaterThanOrEqual(library!.y + library!.height);
        const gapAfterSummary = library!.y - (summary!.y + summary!.height);
        const gapAfterLibrary = content!.y - (library!.y + library!.height);
        expect(gapAfterSummary).toBe(sectionGap);
        expect(gapAfterLibrary).toBe(sectionGap);

        // Destination rows share one height and stay inside the surface that owns them.
        const heights = links.map((id) => app.layout(`id:${id}`)!.height);
        expect(new Set(heights).size).toBe(1);
        for (const id of links) {
          const row = app.layout(`id:${id}`)!;
          const surface = id === 'account-history' || id === 'account-favorites'
            ? library!
            : content!;
          expect(row.x).toBeGreaterThanOrEqual(surface.x);
          expect(row.x + row.width).toBeLessThanOrEqual(surface.x + surface.width);
        }

        // A row still opens the shared library on the tab it names.
        await app.press('id:account-favorites');
        await app.waitFor('id:history-page');
        await app.waitFor('还没有收藏的短剧');
      } finally {
        app.dispose();
      }
    },
  );

  shared('settings: signed-in library keeps sync and merge rows inside its surface', async () => {
    const ownerId = '9007199254740993';
    const account = {
      logged_in: true,
      sync: { state: 'local', pending: 0 },
      owner_id: ownerId,
      owner_epoch: 'd'.repeat(32),
      profile: { uid: ownerId, name: '设置账号' },
      qr_login_available: true,
      phone_login_available: true,
      guest_history: { total: 3, available: 2 },
    };
    const library = { owner_id: ownerId, favorites: [], entries: [] };
    const network = (request: StubRequest): StubResponse => {
      const url = new URL(request.url);
      if (url.pathname === '/api/v1/account') return ok(account);
      if (url.pathname === '/api/v1/library') return ok(library);
      if (url.pathname === '/api/v1/account/state') return ok({ account, library });
      return fixture(request);
    };
    const app = await openSettings({ network: { '*': network, 'POST *': network } });
    try {
      await selectPanel(app, 'account');
      await app.waitFor('id:account-sync-row');
      await app.waitFor('id:account-import-row');
      expect(app.texts().some((text) => text.includes('设置账号'))).toBe(true);
      expect(app.texts().some((text) => text.includes('尚未同步'))).toBe(true);
      expect(app.texts().some((text) => text.includes('登录前观看记录'))).toBe(true);
      expect(app.texts().some((text) => text.includes('2 条可合并'))).toBe(true);
      expect(app.shows('id:account-sync')).toBe(true);
      expect(app.shows('id:account-import-open')).toBe(true);
      // Sync and merge carry a leading icon like the destination rows above them, and their
      // labels sit on the same text edge.
      const iconSize = controlMetrics('md', 'pointer').iconSize;
      const historyLabel = app.layout('id:account-history >> text:观看记录');
      const favoritesLabel = app.layout('id:account-favorites >> text:收藏');
      const syncLabel = app.layout('id:account-sync-row >> text:账号与同步');
      const importLabel = app.layout('id:account-import-row >> text:登录前观看记录');
      const syncIcon = app.layout('id:account-sync-row-icon');
      const importIcon = app.layout('id:account-import-row-icon');
      expect(historyLabel && favoritesLabel && syncLabel && importLabel).toBeTruthy();
      expect(syncIcon && importIcon).toBeTruthy();
      expect(syncIcon!.width).toBe(iconSize);
      expect(importIcon!.width).toBe(iconSize);
      expect(syncIcon!.height).toBeGreaterThanOrEqual(iconSize);
      expect(importIcon!.height).toBeGreaterThanOrEqual(iconSize);
      const centerY = (box: { y: number; height: number }) => box.y + box.height / 2;
      expect(Math.abs(centerY(syncIcon!) - centerY(syncLabel!))).toBeLessThanOrEqual(1);
      expect(Math.abs(centerY(importIcon!) - centerY(importLabel!))).toBeLessThanOrEqual(1);
      expect(syncLabel!.x).toBe(historyLabel!.x);
      expect(importLabel!.x).toBe(favoritesLabel!.x);
      expect(syncLabel!.x - (syncIcon!.x + syncIcon!.width)).toBe(space('xs'));
      expect(importLabel!.x - (importIcon!.x + importIcon!.width)).toBe(space('xs'));

      const surface = app.layout('id:account-library')!;
      const order = [
        'account-history',
        'account-favorites',
        'account-sync-row',
        'account-import-row',
      ];
      const boxes = order.map((id) => app.layout(`id:${id}`)!);
      expect(boxes.every(Boolean)).toBe(true);
      for (const row of boxes) {
        expect(row.x).toBeGreaterThanOrEqual(surface.x);
        expect(row.x + row.width).toBeLessThanOrEqual(surface.x + surface.width);
        expect(row.y).toBeGreaterThanOrEqual(surface.y);
        expect(row.y + row.height).toBeLessThanOrEqual(surface.y + surface.height);
      }
      for (let index = 1; index < boxes.length; index++) {
        const previous = boxes[index - 1]!;
        expect(boxes[index]!.y).toBeGreaterThanOrEqual(previous.y + previous.height);
      }
    } finally {
      app.dispose();
    }
  });

  shared('TV settings rows keep their content clear of the panel edges', async () => {
    if (target !== 'tv') return;
    const app = await openSettings();
    try {
      await selectPanel(app, 'playback');
      await app.waitUntil(() => app.enabled('id:settings-autoplay'));
      for (
        const [rowId, controlId] of [
          ['settings-autoplay-row', 'settings-autoplay'],
          ['settings-seek-row', 'settings-seek'],
          ['settings-quality-row', 'settings-quality'],
          ['settings-rate-row', 'settings-rate'],
        ]
      ) {
        const row = app.layout(`id:${rowId}`);
        const control = app.layout(`id:${controlId}`);
        expect(row && control).toBeTruthy();
        expect(control!.x).toBeGreaterThanOrEqual(row!.x + 4);
        expect(control!.x + control!.width).toBeLessThanOrEqual(row!.x + row!.width - 4);
      }
      // The remote switch row fills its surface with the same inset as a link row.
      const switchRow = app.layout('id:settings-autoplay-row')!;
      const switchControl = app.layout('id:settings-autoplay')!;
      expect(switchControl.x - switchRow.x).toBe(4);
      expect(switchRow.x + switchRow.width - (switchControl.x + switchControl.width)).toBe(4);

      await selectPanel(app, 'appearance');
      await app.waitFor('id:settings-theme');
      const themeRow = app.layout('id:settings-theme-row')!;
      const theme = app.layout('id:settings-theme')!;
      expect(theme.x + theme.width).toBeLessThanOrEqual(themeRow.x + themeRow.width - 8);
    } finally {
      app.dispose();
    }
  });

  shared('TV playback shortcuts divide their rows like the other settings cards', async () => {
    if (target !== 'tv') return;
    const app = await openSettings();
    try {
      await selectPanel(app, 'playback');
      await app.waitFor('id:settings-shortcuts-editor');
      for (const action of ['toggle', 'seekBack', 'seekForward', 'reveal']) {
        const id = `settings-shortcuts-${action}-divider`;
        await app.waitFor(`id:${id}`);
        const style = app.viewStyle(`id:${id}`);
        expect(style?.cornerRadii ?? null).toBeNull();
        expect(style?.borderWidths ?? null).toBeNull();
        expect(style?.backgroundColor).toBeTruthy();
      }
    } finally {
      app.dispose();
    }
  });

  shared('settings: playback and diagnostics keep the target section gap', async () => {
    const app = await openSettings({
      host: { handlers: { 'diagnostics.consent': true, 'diagnostics.report': null } },
    });
    try {
      await selectPanel(app, 'playback');
      await app.waitFor('id:settings-playback-section');
      await app.waitFor('id:settings-shortcuts-editor');
      const playback = app.layout('id:settings-playback-section')!;
      const shortcuts = app.layout('id:settings-shortcuts-editor')!;
      expect(shortcuts.y - (playback.y + playback.height)).toBe(sectionGap);

      await selectPanel(app, 'diagnostics');
      await app.waitFor('id:settings-diagnostics-section');
      await app.waitFor('id:settings-playback-diagnostics');
      const reporting = app.layout('id:settings-diagnostics-section')!;
      const diagnostics = app.layout('id:settings-playback-diagnostics')!;
      expect(diagnostics.y - (reporting.y + reporting.height)).toBe(sectionGap);
    } finally {
      app.dispose();
    }
  });

  shared('settings: about rows share aligned values and square dividers', async () => {
    const app = await openSettings();
    await selectPanel(app, 'about');
    await app.waitFor('id:settings-about');
    const rows = [
      'settings-about-version-row',
      'settings-about-website-row',
      'settings-about-license-row',
      'settings-about-community-row',
      'settings-about-feedback-row',
    ];
    const dividers = [
      'settings-about-version-divider',
      'settings-about-website-divider',
      'settings-about-license-divider',
      'settings-about-community-divider',
    ];
    for (const id of [...rows, ...dividers]) await app.waitFor(`id:${id}`);
    const boxes = rows.map((id) => app.layout(`id:${id}`));
    expect(boxes.every(Boolean)).toBe(true);
    for (const box of boxes) {
      expect(box!.x).toBe(boxes[0]!.x);
      expect(box!.width).toBe(boxes[0]!.width);
      expect(box!.height).toBe(boxes[0]!.height);
    }
    dividers.forEach((id, index) => {
      const hairline = app.layout(`id:${id}`);
      expect(hairline).not.toBeNull();
      expect(hairline!.y).toBeGreaterThanOrEqual(boxes[index]!.y + boxes[index]!.height);
      expect(hairline!.y + hairline!.height).toBeLessThanOrEqual(boxes[index + 1]!.y);
      const style = app.viewStyle(`id:${id}`);
      expect(style?.cornerRadii ?? null).toBeNull();
      expect(style?.borderWidths ?? null).toBeNull();
      expect(style?.backgroundColor).toBeTruthy();
    });
    expect(app.shows('id:settings-about-build-row')).toBe(false);
    expect(app.shows('id:settings-about-updates-divider')).toBe(false);
    app.dispose();
  });

  shared('settings: about opens the real links and reports when one cannot open', async () => {
    const app = await openSettings();
    await selectPanel(app, 'about');
    const links = [
      ['settings-about-website-open', 'bijinfeng.github.io/hongguo-tv'],
      ['settings-about-license-open', 'MIT'],
      ['settings-about-community-open', 'GitHub'],
      ['settings-about-feedback-open', 'GitHub Issues'],
    ];
    for (const [id, label] of links) {
      await app.waitFor(`id:${id}`);
      const link = app.accessibility(`id:${id}`);
      expect(link?.role).toBe('link');
      expect(link?.label).toBe(label);
    }
    expect(app.texts().some((text) => text.trim() === '打开')).toBe(false);
    for (const [id] of links) await app.press(`id:${id}`);
    expect(app.openedUrls()).toEqual([
      'https://bijinfeng.github.io/hongguo-tv/',
      'https://github.com/bijinfeng/hongguo-tv/blob/master/LICENSE',
      'https://github.com/bijinfeng/hongguo-tv',
      'https://github.com/bijinfeng/hongguo-tv/issues',
    ]);
    await app.failOpenUrls('*');
    await app.press('id:settings-about-website-open');
    await app.waitUntil(() => app.texts().some((text) => text.includes('未能打开链接')));
    app.dispose();
  });

  shared('TV settings rows share one remote-sized row height', async () => {
    if (target !== 'tv') return;
    const app = await openSettings();
    await selectPanel(app, 'playback');
    await app.waitUntil(() => app.enabled('id:settings-autoplay'));
    await app.waitFor('id:settings-rate-row');
    const rows = [
      'settings-autoplay-row',
      'settings-autoplay-season-row',
      'settings-remember-row',
      'settings-seek-row',
      'settings-quality-row',
      'settings-rate-row',
      'settings-remember-volume-row',
    ]
      .map((id) => app.layout(`id:${id}`));
    expect(rows.every(Boolean)).toBe(true);
    expect(new Set(rows.map((row) => row!.height)).size).toBe(1);
  });

  shared('settings: a stored theme and speed survive a new mount', async () => {
    const first = await openSettings();
    // TV lays both choices on the row itself as segments; desktops open the anchored select.
    const pick = async (id: string, option: string, value: string) => {
      const control = target === 'tv' ? `id:${id}-${value}` : `id:${id}`;
      await first.waitUntil(() => first.enabled(control));
      await first.press(control);
      if (target !== 'tv') await first.press(option);
    };
    await pick('settings-theme', '浅色', 'light');
    await first.waitUntil(() => stored(first)?.theme === 'light');
    await selectPanel(first, 'playback');
    await pick('settings-rate', '1.5×', '1.5');
    await first.waitUntil(() => stored(first)?.defaultRate === '1.5');
    const second = await openSettings({ storage: first.storage() });
    await second.waitUntil(() => second.texts().some((text) => text.includes('浅色')));
    await selectPanel(second, 'playback');
    expect(second.texts().some((text) => text.includes('1.5×'))).toBe(true);
  });

  shared('settings: default quality and remember volume persist and reset', async () => {
    const first = await openSettings();
    await selectPanel(first, 'playback');
    await first.waitUntil(() =>
      first.enabled(target === 'tv' ? 'id:settings-quality-720P' : 'id:settings-quality')
    );
    if (target === 'tv') {
      await first.press('id:settings-quality-720P');
    } else {
      await first.press('id:settings-quality');
      await first.press('720P');
    }
    await first.waitUntil(() => stored(first)?.defaultQuality === '720P');
    await first.press('id:settings-remember-volume');
    await first.waitUntil(() => stored(first)?.rememberVolume === false);

    const second = await openSettings({ storage: first.storage() });
    await selectPanel(second, 'playback');
    await second.waitUntil(() =>
      second.enabled(target === 'tv' ? 'id:settings-quality-720P' : 'id:settings-quality')
    );
    if (target === 'tv') {
      expect(second.accessibility('id:settings-quality-720P')?.pressed).toBe('true');
    } else {
      expect(second.texts().some((text) => text.includes('720P'))).toBe(true);
    }
    await second.press('id:settings-remember-volume');
    await second.waitUntil(() => stored(second)?.rememberVolume === true);

    await selectPanel(second, 'local-data');
    await second.waitUntil(() => second.enabled('id:settings-reset'));
    await second.press('id:settings-reset');
    await second.press('id:settings-reset-confirm-confirm');
    await second.waitUntil(() => stored(second)?.defaultQuality === 'auto');
    expect(stored(second)?.rememberVolume).toBe(true);
    first.dispose();
    second.dispose();
  });

  shared('settings: seek step and next-season autoplay persist and reset', async () => {
    const first = await openSettings();
    await selectPanel(first, 'playback');
    await first.waitUntil(() =>
      first.enabled(target === 'tv' ? 'id:settings-seek-30' : 'id:settings-seek')
    );
    if (target === 'tv') {
      await first.press('id:settings-seek-30');
    } else {
      await first.press('id:settings-seek');
      await first.press('30 秒');
    }
    await first.waitUntil(() => stored(first)?.seekStep === 30);
    await first.press('id:settings-autoplay-season');
    await first.waitUntil(() => stored(first)?.autoplayNextSeason === false);

    const second = await openSettings({ storage: first.storage() });
    await selectPanel(second, 'playback');
    await second.waitUntil(() =>
      second.enabled(target === 'tv' ? 'id:settings-seek-30' : 'id:settings-seek')
    );
    if (target === 'tv') {
      expect(second.accessibility('id:settings-seek-30')?.pressed).toBe('true');
    } else {
      expect(second.texts().some((text) => text.includes('30 秒'))).toBe(true);
    }
    expect(second.accessibility('id:settings-autoplay-season')?.checked).toBe('false');

    await selectPanel(second, 'local-data');
    await second.waitUntil(() => second.enabled('id:settings-reset'));
    await second.press('id:settings-reset');
    await second.press('id:settings-reset-confirm-confirm');
    await second.waitUntil(() => stored(second)?.seekStep === 10);
    expect(stored(second)?.autoplayNextSeason).toBe(true);
    await selectPanel(second, 'playback');
    await second.waitUntil(() =>
      second.enabled(target === 'tv' ? 'id:settings-seek-10' : 'id:settings-seek')
    );
    if (target === 'tv') {
      expect(second.accessibility('id:settings-seek-10')?.pressed).toBe('true');
    } else {
      expect(second.texts().some((text) => text.includes('10 秒'))).toBe(true);
    }
    first.dispose();
    second.dispose();
  });

  shared(
    'settings: language switches immediately, survives remounting and resets to system',
    async () => {
      const first = await openSettings();
      expect(first.shows('id:settings-language-row')).toBe(true);
      await first.waitUntil(() =>
        first.enabled(target === 'tv' ? 'id:settings-language-en' : 'id:settings-language')
      );
      if (target === 'tv') {
        expect(first.shows('id:settings-language-system')).toBe(true);
        expect(first.shows('id:settings-language-zh')).toBe(true);
        await first.waitUntil(() => first.texts().some((text) => text.includes('简体中文')));
        expect(first.texts().some((text) => text.includes('English'))).toBe(true);
        await first.press('id:settings-language-en');
      } else {
        await first.press('id:settings-language');
        await first.waitUntil(() => first.texts().some((text) => text.includes('简体中文')));
        expect(first.texts().some((text) => text.includes('English'))).toBe(true);
        expect(first.texts().some((text) => text.includes('跟随系统'))).toBe(true);
        await first.press('English');
      }
      await first.waitUntil(() => stored(first)?.language === 'en');
      await first.waitUntil(
        () =>
          first.texts().some((text) => text.includes('Language'))
          && first.texts().some((text) => text.includes('Appearance')),
      );

      const second = await openSettings({ storage: first.storage() });
      await second.waitUntil(
        () =>
          second.texts().some((text) => text.includes('Language'))
          && second.texts().some((text) => text.includes('Appearance')),
      );
      expect(stored(second)?.language).toBe('en');
      await selectPanel(second, 'local-data');
      await second.waitUntil(() => second.enabled('id:settings-reset'));
      await second.press('id:settings-reset');
      await second.press('id:settings-reset-confirm-confirm');
      await second.waitUntil(() => stored(second)?.language === 'system');
      await second.waitFor('id:settings-reset-confirm', { state: 'gone' });
      await selectPanel(second, 'appearance');
      await second.waitUntil(() => second.texts().some((text) => text.includes('外观')));
      expect(second.texts().some((text) => text.includes('Language'))).toBe(false);
      first.dispose();
      second.dispose();
    },
  );

  // Quiet watching belongs to the desktop window player, so the TV player never lists the row.
  if (target === 'desktop') {
    shared(
      'settings: quiet watching defaults off and a saved choice survives remounting',
      async () => {
        const first = await openSettings();
        await selectPanel(first, 'playback');
        await first.waitUntil(() => first.enabled('id:settings-quiet'));
        await first.press('id:settings-quiet');
        await first.waitUntil(() => stored(first)?.quietWatching === true);

        const second = await openSettings({ storage: first.storage() });
        await selectPanel(second, 'playback');
        await second.waitUntil(() => second.enabled('id:settings-quiet'));
        await second.press('id:settings-quiet');
        await second.waitUntil(() => stored(second)?.quietWatching === false);
      },
    );
  }

  shared(
    'settings: failed saves keep their row and retry the intended value until it survives reopening',
    async () => {
      const values = new Map<string, string>();
      let fail = true;
      let attempts = 0;
      const app = await openSettings({
        modules: {
          nsh: {
            'Storage.getItem': (key) => values.get(String(key)) ?? null,
            'Storage.setItem': (key, value) => {
              if (key === 'settings.v1') {
                attempts++;
                if (fail) throw new Error('synthetic storage write failure');
              }
              values.set(String(key), String(value));
            },
          },
        },
      });
      await selectPanel(app, 'playback');
      await app.waitUntil(() => app.enabled('id:settings-autoplay'));
      await app.press('id:settings-autoplay');
      await app.waitFor('id:settings-autoplay-row-retry');
      expect(values.has('settings.v1')).toBe(false);
      await app.press('id:settings-autoplay-row-retry');
      await app.waitUntil(() => attempts === 2 && app.shows('id:settings-autoplay-row-retry'));
      expect(app.shows('id:settings-save-error')).toBe(false);
      fail = false;
      await app.press('id:settings-autoplay-row-retry');
      await app.waitUntil(
        () => JSON.parse(values.get('settings.v1') ?? '{}').autoplayNext === false,
      );
      await app.waitFor('id:settings-autoplay-row-retry', { state: 'gone' });
      expect(attempts).toBe(3);
      app.dispose();
      const reopened = await openSettings({ storage: Object.fromEntries(values) });
      await selectPanel(reopened, 'playback');
      await reopened.waitUntil(() => reopened.enabled('id:settings-autoplay'));
      await reopened.press('id:settings-autoplay');
      await reopened.waitUntil(() => stored(reopened)?.autoplayNext === true);
      reopened.dispose();
    },
  );

  shared('settings: unreadable storage falls back to defaults and says so', async () => {
    const app = await openSettings({ storage: { 'settings.v1': '{not json' } });
    await app.waitUntil(() => app.texts().some((text) => text.includes('设置未能读取')));
    expect(app.texts().some((text) => text.includes('跟随系统'))).toBe(true);
  });

  shared(
    'settings: a value stored before a preference existed keeps its other fields',
    async () => {
      // The shape written before `diagnosticsReporting` existed: no such key, real choices.
      const older = {
        theme: 'light',
        autoplayNext: false,
        rememberPosition: true,
        defaultRate: '1.5',
        quietWatching: true,
        autoCheckUpdates: true,
      };
      const app = await openSettings({ storage: { 'settings.v1': JSON.stringify(older) } });
      await selectPanel(app, 'playback');
      await app.waitUntil(() => app.texts().some((text) => text.includes('1.5×')));
      await app.waitFor('id:settings-autoplay-season-row');
      await app.waitFor('id:settings-seek-row');
      if (target === 'tv') {
        expect(app.accessibility('id:settings-seek-10')?.pressed).toBe('true');
      } else {
        expect(app.texts().some((text) => text.includes('10 秒'))).toBe(true);
      }
      await app.waitFor('id:settings-quality-row');
      expect(app.texts().some((text) => text.includes('自动'))).toBe(true);
      // No "unrecognized" notice: only the absent field took its default, and it is off.
      expect(app.texts().some((text) => text.includes('无法识别'))).toBe(false);
    },
  );

  shared(
    'settings: playback requests the default quality and falls back to automatic per source',
    async () => {
      const drama = {
        series_id: '321',
        title: '播放偏好',
        cover: '',
        intro: '',
        episode_count: 1,
        episodes: [{ index: 1, video_id: '654', locked: false }],
      };
      const requested: string[] = [];
      let reject1080 = false;
      const network = (request: StubRequest): StubResponse => {
        const url = new URL(request.url);
        if (url.pathname === '/api/v1/search') {
          return ok({
            provider_id: 'hongguo',
            items: [drama],
            has_more: false,
            next_offset: 0,
            source: 'app',
          });
        }
        if (url.pathname === '/api/v1/series/detail') return ok(drama);
        if (url.pathname === '/api/v1/series/seasons') return ok({ items: [] });
        if (url.pathname === '/api/v1/play/info') {
          const quality = url.searchParams.get('quality') ?? '';
          requested.push(quality);
          if (reject1080 && quality === '1080P') {
            return {
              status: 409,
              body: {
                ok: false,
                code: 'PLAYBACK_QUALITY_UNAVAILABLE',
                error: 'synthetic unavailable quality',
              },
            };
          }
          return ok({
            path: '/minireel-proxy/media/' + 'a'.repeat(64),
            vid: url.searchParams.get('vid'),
            video_codec: 'h264',
            quality: quality || '720P',
            qualities: ['720P', '480P'],
          });
        }
        if (url.pathname === '/api/v1/play/release') return ok({ released: true });
        return fixture(request);
      };
      const launch = (defaultQuality: string) =>
        open(entry, {
          ...dimensions,
          platform: target === 'tv' ? 'android' : 'macos',
          reducedMotion: true,
          network: { '*': network, 'POST *': network },
          storage: {
            [SETTINGS_STORAGE_KEY]: JSON.stringify({ defaultQuality }),
          },
        });
      const enter = async (app: Awaited<ReturnType<typeof open>>) => {
        if (target === 'tv') await app.press('id:nav-search');
        await app.type('id:search-input', '播放偏好');
        await app.submit('id:search-input');
        await app.waitFor('id:drama-321');
        await app.press('id:drama-321');
        await app.waitUntil(() => app.enabled('开始观看'));
        await app.press('开始观看');
        await app.waitFor('id:player-video');
      };

      const preferred = await launch('720P');
      await enter(preferred);
      await preferred.waitUntil(() => requested.length === 1);
      expect(requested).toEqual(['720P']);
      preferred.dispose();

      requested.length = 0;
      reject1080 = true;
      const fallback = await launch('1080P');
      await enter(fallback);
      await fallback.waitUntil(() => requested.length === 2);
      expect(requested).toEqual(['1080P', '']);
      expect(fallback.texts().some((text) => text.includes('播放失败'))).toBe(false);
      fallback.dispose();
    },
  );

  shared('settings: local playback diagnostics remains visible without a report host', async () => {
    // The headless fixture embeds no host handler, so the send row must not promise it while
    // the local playback summaries remain available.
    const app = await openSettings();
    await selectPanel(app, 'diagnostics');
    await app.waitFor('id:settings-playback-diagnostics-empty');
    expect(app.shows('id:settings-diagnostics-row')).toBe(false);
    expect(app.texts().some((text) => text.includes('还没有本机播放摘要'))).toBe(true);
    expect(app.texts().some((text) => text.includes('0 毫秒'))).toBe(false);
    // Whatever the surface shows, the stored default is off.
    expect(stored(app)?.diagnosticsReporting ?? false).toBe(false);
  });

  shared(
    'settings: playback diagnostics shows the latest summary and switches sessions',
    async () => {
      const latest = {
        started_at: 1_735_000_000_000,
        recorded_at: 1_735_000_060_000,
        provider_id: 'hongguo',
        quality: '720P',
        video_codec: 'h264',
        width: 1280,
        height: 720,
        duration_ms: 60_000,
        prepare_ms: 120,
        load_ms: 80,
        first_frame_ms: 500,
        content_length_bytes: 7_500_000,
        dropped_frames: 0,
        total_frames: 100,
        status: 'ended',
      };
      const older = {
        started_at: 1_734_999_000_000,
        recorded_at: 1_734_999_020_000,
        provider_id: 'hongguo',
        status: 'failed',
        failure_stage: 'load',
        failure_code: 'ERR_ACCESS_DENIED',
        failure_message: 'GET https://media.example/a.mp4?sig=leak failed',
        prepare_ms: 200,
        load_ms: 30,
      };
      const app = await openSettings({
        storage: {
          [PLAYBACK_DIAGNOSTICS_STORAGE_KEY]: JSON.stringify({
            version: 1,
            sessions: [latest, older],
          }),
        },
      });
      try {
        await selectPanel(app, 'diagnostics');
        await app.waitFor('id:settings-playback-diagnostic-bitrate');
        await app.waitUntil(() => app.texts().some((text) => text.includes('500 毫秒')));
        expect(app.texts().some((text) => text.includes('1 Mbps'))).toBe(true);
        expect(app.texts().some((text) => text.includes('0 /'))).toBe(true);
        if (target === 'tv') {
          await app.press('id:settings-playback-diagnostics-session-1');
        } else {
          await app.press('id:settings-playback-diagnostics-session');
          await app.press('会话 2');
        }
        await app.waitUntil(() => app.texts().some((text) => text.includes('ERR_ACCESS_DENIED')));
        expect(app.texts().some((text) => text.includes('https://'))).toBe(false);
        expect(app.texts().some((text) => text.includes('sig=leak'))).toBe(false);
        const firstFrame = app.shows('id:settings-playback-diagnostic-first-frame')
          ? app.layout('id:settings-playback-diagnostic-first-frame')
          : null;
        expect(firstFrame).not.toBeNull();
        if (target === 'tv') {
          await app.press('id:settings-playback-diagnostics-session-0');
        } else {
          await app.press('id:settings-playback-diagnostics-session');
          await app.press('会话 1');
        }
        await app.waitUntil(() => app.texts().some((text) => text.includes('500 毫秒')));
      } finally {
        app.dispose();
      }
    },
  );

  shared('settings: enabling diagnostic reports does not upload playback summaries', async () => {
    const app = await openSettings({
      host: { handlers: { 'diagnostics.consent': true, 'diagnostics.report': null } },
      storage: {
        [PLAYBACK_DIAGNOSTICS_STORAGE_KEY]: JSON.stringify({
          version: 1,
          sessions: [{
            started_at: 1_735_000_000_000,
            recorded_at: 1_735_000_060_000,
            provider_id: 'hongguo',
            status: 'ended',
            prepare_ms: 120,
          }],
        }),
      },
    });
    try {
      await selectPanel(app, 'diagnostics');
      await app.waitFor('id:settings-diagnostics-row');
      await app.press('id:settings-diagnostics');
      await app.waitUntil(() => stored(app)?.diagnosticsReporting === true);
      await app.waitFor('id:settings-playback-diagnostic-status');
      expect(app.host.posts().some((post) => post.name === 'diagnostics.report')).toBe(false);
      await app.press('id:settings-diagnostics');
      await app.waitUntil(() => stored(app)?.diagnosticsReporting === false);
      await app.waitFor('id:settings-playback-diagnostic-status');
      expect(app.host.posts().some((post) => post.name === 'diagnostics.report')).toBe(false);
    } finally {
      app.dispose();
    }
  });

  shared('TV playback diagnostics remains readable at 200% text', async () => {
    if (target !== 'tv') return;
    const app = await openSettings({
      fontScale: 2,
      storage: {
        [PLAYBACK_DIAGNOSTICS_STORAGE_KEY]: JSON.stringify({
          version: 1,
          sessions: [
            {
              started_at: 1_735_000_000_000,
              recorded_at: 1_735_000_060_000,
              provider_id: 'hongguo',
              quality: '720P',
              video_codec: 'h264',
              status: 'failed',
              failure_stage: 'playback',
              failure_code: 'VIDEO_UNKNOWN_ERROR',
              failure_message: `播放器错误 ${'详情 '.repeat(40)}`,
              prepare_ms: 1200,
              load_ms: 800,
            },
            {
              started_at: 1_734_999_000_000,
              recorded_at: 1_734_999_020_000,
              provider_id: 'hongguo',
              status: 'ended',
              prepare_ms: 100,
            },
          ],
        }),
      },
    });
    try {
      await selectPanel(app, 'diagnostics');
      await app.waitFor('id:settings-playback-diagnostic-error');
      const viewport = app.layout('id:settings-content');
      const sessionRow = app.layout('id:settings-playback-diagnostics-session-row');
      const errorRow = app.layout('id:settings-playback-diagnostic-error');
      const recorded = app.layout('id:settings-playback-diagnostic-recorded');
      expect(viewport && sessionRow && errorRow && recorded).toBeTruthy();
      for (const box of [sessionRow!, errorRow!, recorded!]) {
        expect(box.x).toBeGreaterThanOrEqual(viewport!.x);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport!.x + viewport!.width);
      }
      expect(recorded!.y).toBeGreaterThanOrEqual(errorRow!.y + errorRow!.height);
      expect(app.enabled('id:settings-playback-diagnostics-session-1')).toBe(true);
    } finally {
      app.dispose();
    }
  });

  shared('settings: reachable from the target navigation and back leaves the page', async () => {
    const app = await openSettings();
    await selectPanel(app, 'playback');
    await app.waitUntil(() => app.enabled('id:settings-autoplay'));
    // The page's own crumb names the destination and returns through the same stack.
    expect(
      app.texts().some((text) => text.includes(target === 'tv' ? '返回精选' : '返回发现')),
    ).toBe(true);
    // The back's leading edge is the page's content edge, not its own padded box.
    const back = app.layout('id:settings-back');
    expect(back).not.toBeNull();
    if (target === 'tv') {
      const navigation = app.layout('id:settings-navigation');
      expect(navigation).not.toBeNull();
      expect(back!.x).toBe(navigation!.x);
    } else {
      const title = app.layout('id:settings-title');
      expect(title).not.toBeNull();
      expect(back!.x).toBe(title!.x);
      // The header travels with the page: it sits inside the scroll surface, not above it.
      const lane = app.layout('id:settings-content');
      expect(lane).not.toBeNull();
      expect(back!.y).toBeGreaterThanOrEqual(lane!.y);
      expect(back!.y).toBeLessThan(lane!.y + lane!.height);
    }
    await app.press('id:settings-back');
    await app.waitFor('id:settings-page', { state: 'gone' });
    const reopened = await openSettings();
    await selectPanel(reopened, 'playback');
    await reopened.waitUntil(() => reopened.enabled('id:settings-autoplay'));
    await reopened.back();
    await reopened.waitFor('id:settings-page', { state: 'gone' });
  });

  shared('settings: returning restores the tool so confirmation reopens it', async () => {
    // The platform is the target's own: a Web-host run rejects `platform` (the app runs on
    // the web there), so passing one would fail before the contract this row proves.
    const app = await openSettings();
    await app.back();
    await app.waitFor('id:settings-page', { state: 'gone' });
    await app.wait(100);
    await app.keyboard.press('enter');
    if (target === 'desktop') {
      await app.waitFor('id:nav-settings');
      await app.press('id:nav-settings');
    }
    await app.waitFor('id:settings-page');
    app.dispose();
  });

  const openProviderFocus = () => open(previewEntry, {
    ...dimensions,
    platform: target === 'tv' ? 'android' : 'macos',
    host: { params: { preview: 'provider-focus', target } },
    clock: {},
    reducedMotion: false,
    network: {},
  });
  type ProviderFocusAction = 'install' | 'update' | 'enable' | 'remove';
  const beginProviderFocus = async (
    app: Awaited<ReturnType<typeof open>>,
    action: ProviderFocusAction,
    commit = true,
  ) => {
    await app.waitFor('id:settings-provider-focus-plugin');
    if (action === 'install' || action === 'update') {
      await app.press(
        action === 'install'
          ? 'id:settings-provider-add'
          : 'id:settings-provider-focus-plugin-update',
      );
      await app.waitFor('id:settings-provider-install');
      if (!commit) return;
      for (const [field, value] of [['manifest', '{}'], ['signature', 'fixture-signature']]) {
        if (target === 'tv') await app.press(`id:settings-provider-${field}-activate`);
        await app.type(`id:settings-provider-${field}`, value);
        if (target === 'tv') await app.keyboard.press('escape');
      }
      await app.press('id:settings-provider-install-confirm');
    } else {
      await app.press(
        `id:settings-provider-focus-plugin-${action === 'enable' ? 'toggle' : 'remove'}`,
      );
      await app.waitFor(`id:settings-provider-${action}-confirm`);
      if (commit) await app.press(`id:settings-provider-${action}-confirm-confirm`);
    }
  };
  const expectProviderReturn = async (
    app: Awaited<ReturnType<typeof open>>,
    action: ProviderFocusAction,
  ) => {
    await app.keyboard.press('enter');
    await app.waitFor(
      action === 'enable'
        ? 'id:settings-provider-focus-plugin-permissions'
        : 'id:settings-provider-install',
    );
  };
  shared(
    'provider focus: completion and dismissal return once to the surviving local source',
    async () => {
      for (const action of ['install', 'update', 'enable', 'remove'] as const) {
        const app = await openProviderFocus();
        try {
          await beginProviderFocus(app, action);
          await app.host.send('provider-focus-complete', null);
          await app.wait(600);
          await expectProviderReturn(app, action);
        } finally {
          app.dispose();
        }
      }
      for (const action of ['update', 'enable', 'remove'] as const) {
        const app = await openProviderFocus();
        try {
          await beginProviderFocus(app, action, false);
          await app.back();
          await app.wait(600);
          await expectProviderReturn(app, action === 'remove' ? 'enable' : action);
        } finally {
          app.dispose();
        }
      }
    },
    60_000,
  );
  shared(
    'provider focus: background completion waits and foreground rejects a newer input intent',
    async () => {
      for (const action of ['update', 'enable', 'remove'] as const) {
        for (const state of ['inactive', 'background'] as const) {
          const app = await openProviderFocus();
          try {
            await beginProviderFocus(app, action);
            await app.setLifecycle(state);
            app.clock!.pause();
            await app.host.send('provider-focus-complete', null);
            await app.clock!.runFor(32);
            await app.host.send('provider-focus-native', null);
            await app.clock!.runFor(600);
            expect(app.texts('id:provider-focus-state')[0]).toContain('alternate:true');
            // A native focus handoff is not an input revision; this is the newer user decision.
            await app.host.send('provider-focus-intent', null);
            await app.setLifecycle('active');
            await app.clock!.runFor(100);
            expect(app.texts('id:provider-focus-state')[0]).toContain('alternate:true');
            await app.keyboard.press('enter');
            expect(app.texts('id:provider-focus-state')[0]).toContain('presses:1');
            expect(app.shows('id:settings-provider-install')).toBe(false);
          } finally {
            app.dispose();
          }
        }
      }
    },
    60_000,
  );
  shared(
    'provider focus: delayed dismissal never captures a newer intent at its callback',
    async () => {
      for (const action of ['update', 'enable', 'remove'] as const) {
        const app = await openProviderFocus();
        try {
          await beginProviderFocus(app, action, false);
          app.clock!.pause();
          await app.back();
          await app.host.send('provider-focus-intent', null);
          await app.clock!.runFor(600);
          await app.setLifecycle('inactive');
          await app.setLifecycle('active');
          await app.clock!.runFor(100);
          expect(app.texts('id:provider-focus-state')[0]).toContain('alternate:true');
          await app.keyboard.press('enter');
          expect(app.texts('id:provider-focus-state')[0]).toContain('presses:1');
        } finally {
          app.dispose();
        }
      }
    },
    60_000,
  );
  shared(
    'provider focus: pending return retains its close identity across source and owner removal',
    async () => {
      for (
        const boundary of [
          'survives',
          'removed-source',
          'inactive-owner',
          'disposed-owner',
        ] as const
      ) {
        const app = await openProviderFocus();
        try {
          await beginProviderFocus(app, 'update');
          await app.setLifecycle('background');
          app.clock!.pause();
          await app.host.send('provider-focus-complete', null);
          await app.clock!.runFor(32);
          await app.host.send('provider-focus-native', null);
          await app.clock!.runFor(600);
          if (boundary === 'removed-source') await app.host.send('provider-focus-drop', null);
          if (boundary === 'inactive-owner') await app.host.send('provider-focus-active', false);
          if (boundary === 'disposed-owner') await app.host.send('provider-focus-mounted', false);
          await app.setLifecycle('active');
          await app.clock!.runFor(100);
          if (boundary === 'survives' || boundary === 'removed-source') {
            expect(app.texts('id:provider-focus-state')[0]).toContain('alternate:false');
            await app.keyboard.press('enter');
            await app.clock!.runFor(600);
            await app.waitFor('id:settings-provider-install');
            const copy = app.texts().join(' ');
            expect(copy.includes('更新焦点测试来源')).toBe(boundary === 'survives');
          } else {
            // Reactivation/remount is a new lifetime, never permission to replay the old close.
            if (boundary === 'inactive-owner') await app.host.send('provider-focus-active', true);
            if (boundary === 'disposed-owner') await app.host.send('provider-focus-mounted', true);
            await app.clock!.runFor(100);
            expect(app.texts('id:provider-focus-state')[0]).toContain('alternate:true');
          }
        } finally {
          app.dispose();
        }
      }
    },
    60_000,
  );

  shared('settings: invalid plugin signatures surface localized recovery copy', async () => {
    const network = (request: StubRequest): StubResponse => {
      const url = new URL(request.url);
      if (url.pathname === '/api/v1/providers') {
        return ok({ providers: [hongguoProvider] });
      }
      if (url.pathname === '/api/v1/providers/hongguo') {
        return ok({
          provider: hongguoProvider,
          builtin: true,
          installed: true,
          pending_consent: false,
          network_domains: [],
          permissions: [],
        });
      }
      if (url.pathname === '/api/v1/providers/change' && request.method === 'POST') {
        return {
          status: 409,
          body: {
            ok: false,
            code: 'PROVIDER_PLUGIN_SIGNATURE_INVALID',
            error: 'synthetic signature failure',
          },
        };
      }
      return fixture(request);
    };
    const app = await openSettings({ network: { '*': network, 'POST *': network } });
    try {
      await selectPanel(app, 'providers');
      await app.waitFor('id:settings-provider-hongguo');
      await app.press('id:settings-provider-add');
      await app.waitFor('id:settings-provider-install');
      for (const [id, value] of [
        ['manifest', '{"provider":{"provider_id":"xifan"}}'],
        ['signature', 'bad-signature'],
      ]) {
        if (target === 'tv') await app.press(`id:settings-provider-${id}-activate`);
        await app.type(`id:settings-provider-${id}`, value);
        if (target === 'tv') await app.keyboard.press('escape');
      }
      await app.press('id:settings-provider-install-confirm');
      await app.waitUntil(() =>
        app.texts().some((text) => text.includes('插件签名无效或签名密钥已变化'))
      );
      expect(app.shows('id:settings-provider-install')).toBe(true);
    } finally {
      app.dispose();
    }
  });

  shared('settings: provider last error stays local with retry', async () => {
    let infoCalls = 0;
    const xifan = {
      ...hongguoProvider,
      provider_id: 'xifan',
      display_name: '西饭短剧',
      trust: 'verified',
      publisher: 'Example Studio',
      version: '1.4.2',
      capabilities: {
        ...hongguoProvider.capabilities,
        browse: false,
        suggestions: false,
        seasons: false,
        rankings: false,
        calendar: false,
        account: false,
      },
      routes: [{ route_id: 'xifan.remote', kind: 'remote', priority: 1, enabled: true }],
    };
    const network = (request: StubRequest): StubResponse => {
      const url = new URL(request.url);
      if (url.pathname === '/api/v1/providers') {
        return ok({ providers: [hongguoProvider, xifan] });
      }
      if (url.pathname === '/api/v1/providers/xifan') {
        infoCalls++;
        return ok({
          provider: xifan,
          builtin: false,
          installed: true,
          pending_consent: false,
          fingerprint: 'f'.repeat(64),
          network_domains: ['api.example.com'],
          permissions: ['network:api.example.com', 'capability:search'],
          last_error: {
            code: 'PROVIDER_NETWORK_DENIED',
            message: 'sanitized failure',
            retryable: true,
          },
        });
      }
      return fixture(request);
    };
    const app = await openSettings({ network: { '*': network, 'POST *': network } });
    try {
      await selectPanel(app, 'providers');
      await app.waitFor('id:settings-provider-xifan');
      await app.waitUntil(() =>
        app.texts().some((text) => text.includes('最近错误（PROVIDER_NETWORK_DENIED）'))
      );
      expect(app.texts().some((text) => text.includes('sanitized failure'))).toBe(false);
      const before = infoCalls;
      await app.press('重试');
      await app.waitUntil(() => infoCalls > before);
      expect(app.enabled('id:settings-provider-add')).toBe(true);
    } finally {
      app.dispose();
    }
  });

  shared('TV provider settings remain reachable at 200% text', async () => {
    if (target !== 'tv') return;
    const network = (request: StubRequest): StubResponse => {
      const url = new URL(request.url);
      if (url.pathname === '/api/v1/providers') return ok({ providers: [hongguoProvider] });
      return fixture(request);
    };
    const app = await openSettings({
      fontScale: 2,
      network: { '*': network, 'POST *': network },
    });
    try {
      await selectPanel(app, 'providers');
      await app.waitFor('id:settings-provider-hongguo');
      const viewport = app.layout('id:settings-content');
      const add = app.layout('id:settings-provider-add');
      expect(viewport).toBeTruthy();
      expect(app.enabled('id:settings-provider-add')).toBe(true);
      expect(add).toBeTruthy();
      expect(add!.width).toBeGreaterThan(0);
      expect(add!.height).toBeGreaterThan(0);
      expect(add!.x).toBeGreaterThanOrEqual(viewport!.x);
      expect(add!.x + add!.width).toBeLessThanOrEqual(viewport!.x + viewport!.width);
    } finally {
      app.dispose();
    }
  });

  shared(
    'settings: content sources install disabled, confirm, disable and remove safely',
    async () => {
      let installed = false;
      let enabled = false;
      let pending = true;
      const changes: Record<string, unknown>[] = [];
      const pluginProvider = {
        provider_id: 'xifan',
        display_name: '西饭短剧',
        protocol_version: 1,
        enabled: false,
        trust: 'verified',
        publisher: 'Example Studio',
        version: '1.4.2',
        capabilities: {
          detail: true,
          episodes: true,
          playback_resolve: true,
          search: true,
          browse: false,
          suggestions: false,
          seasons: false,
          rankings: false,
          calendar: false,
          account: false,
          share_resolve: false,
        },
        routes: [{ route_id: 'xifan.remote', kind: 'remote', priority: 1, enabled: true }],
      };
      const pluginInfo = (installedValue = true) => ({
        provider: { ...pluginProvider, enabled },
        builtin: false,
        installed: installedValue,
        pending_consent: pending,
        fingerprint: 'f'.repeat(64),
        network_domains: ['api.example.com'],
        permissions: [
          'network:api.example.com',
          'capability:search',
          'capability:detail',
          'capability:episodes',
          'capability:playback_resolve',
        ],
      });
      const network = (request: StubRequest): StubResponse => {
        const url = new URL(request.url);
        if (url.pathname === '/api/v1/providers') {
          return ok({
            providers: [hongguoProvider, ...(installed ? [{ ...pluginProvider, enabled }] : [])],
          });
        }
        if (url.pathname === '/api/v1/providers/xifan') {
          return installed
            ? ok(pluginInfo())
            : { status: 404, body: { ok: false, error: 'content source is not installed' } };
        }
        if (url.pathname === '/api/v1/providers/change' && request.method === 'POST') {
          const change = JSON.parse(request.body || '{}') as Record<string, unknown>;
          changes.push(change);
          if (change.action === 'install') {
            installed = true;
            enabled = false;
            pending = true;
          } else if (change.action === 'enable') {
            enabled = true;
            pending = false;
          } else if (change.action === 'disable') {
            enabled = false;
          } else if (change.action === 'update') {
            enabled = false;
            pending = true;
          } else if (change.action === 'remove') {
            installed = false;
            enabled = false;
            pending = true;
            return ok({
              provider_id: 'xifan',
              removed: true,
              provider: pluginInfo(false),
            });
          }
          return ok({ provider_id: 'xifan', removed: false, provider: pluginInfo() });
        }
        return fixture(request);
      };
      const app = await openSettings({
        network: { '*': network, 'POST *': network },
      });
      try {
        await selectPanel(app, 'providers');
        await app.waitFor('id:settings-provider-hongguo');
        expect(app.texts().some((text) => text.includes('内置来源'))).toBe(true);
        expect(app.texts().some((text) => text.includes('一个内容源可以包含多条线路'))).toBe(false);

        await app.press('id:settings-provider-add');
        await app.waitFor('id:settings-provider-install');
        expect(app.texts().some((text) => text.includes('HLS'))).toBe(false);
        for (const [id, value] of [
          ['manifest', '{"provider":{"provider_id":"xifan"}}'],
          ['signature', 'signed-value'],
        ]) {
          if (target === 'tv') await app.press(`id:settings-provider-${id}-activate`);
          await app.type(`id:settings-provider-${id}`, value);
          if (target === 'tv') await app.keyboard.press('escape');
        }
        await app.press('id:settings-provider-install-confirm');
        await app.waitFor('id:settings-provider-install', { state: 'gone' });
        await app.waitFor('id:settings-provider-xifan');
        expect(changes[0]?.action).toBe('install');
        expect(app.texts().some((text) => text.includes('权限或签名已变化'))).toBe(true);

        await app.press('id:settings-provider-xifan-details');
        await app.waitFor('id:settings-provider-xifan-permissions');
        expect(app.texts().some((text) => text.includes('Example Studio'))).toBe(true);
        expect(app.texts().some((text) => text.includes('api.example.com'))).toBe(true);

        await app.press('id:settings-provider-xifan-toggle');
        await app.waitFor('id:settings-provider-enable-confirm');
        expect(app.texts().some((text) => text.includes('签名已验证'))).toBe(true);
        expect(app.texts().some((text) => text.includes('网络域名：api.example.com'))).toBe(true);
        expect(app.texts().some((text) => text.includes('播放候选'))).toBe(true);
        await app.press('id:settings-provider-enable-confirm-confirm');
        await app.waitUntil(() => app.texts().some((text) => text.includes('西饭短剧已启用')));
        expect(changes[1]).toMatchObject({
          action: 'enable',
          approve_permissions: true,
          provider_id: 'xifan',
        });

        await app.press('id:settings-provider-xifan-toggle');
        await app.waitUntil(() =>
          app.texts().some((text) => text.includes('西饭短剧已停用，记录已保留'))
        );
        expect(changes[2]).toMatchObject({ action: 'disable', provider_id: 'xifan' });

        await app.press('id:settings-provider-xifan-update');
        await app.waitFor('id:settings-provider-install');
        for (const [id, value] of [
          ['manifest', '{"provider":{"provider_id":"xifan","version":"1.5.0"}}'],
          ['signature', 'next-signed-value'],
        ]) {
          if (target === 'tv') await app.press(`id:settings-provider-${id}-activate`);
          await app.type(`id:settings-provider-${id}`, value);
          if (target === 'tv') await app.keyboard.press('escape');
        }
        await app.press('id:settings-provider-install-confirm');
        await app.waitFor('id:settings-provider-install', { state: 'gone' });
        await app.waitUntil(() =>
          app.texts().some((text) => text.includes('已更新，请确认后启用'))
        );
        expect(changes[3]).toMatchObject({
          action: 'update',
          approve_key_change: false,
          provider_id: 'xifan',
        });

        await app.press('id:settings-provider-xifan-remove');
        await app.waitFor('id:settings-provider-remove-confirm');
        await app.press('id:settings-provider-remove-confirm-confirm');
        await app.waitFor('id:settings-provider-xifan', { state: 'gone' });
        await app.waitUntil(() => app.texts().some((text) => text.includes('已移除')));
        expect(changes[4]).toMatchObject({ action: 'remove', provider_id: 'xifan' });
      } finally {
        app.dispose();
      }
    },
  );
}
