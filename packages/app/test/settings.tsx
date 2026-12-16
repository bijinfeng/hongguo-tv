import { expect, open, type OpenOptions, type StubRequest, type StubResponse } from 'nsh/test';
import { hostTests, type TestMode } from './host-tests';

const ok = (data: unknown): StubResponse => ({ body: { ok: true, data } });

/** Synthetic responses only exercise the production App/store; functional acceptance stays external. */
function fixture(request: StubRequest): StubResponse {
  const url = new URL(request.url);
  if (url.pathname === '/api/v1/search/history') return ok({ items: [] });
  if (url.pathname === '/api/v1/search/suggestions') return ok({ items: [] });
  if (url.pathname === '/api/v1/search/discovery') return ok({ guesses: [], boards: [] });
  if (url.pathname === '/api/v1/library') return ok({ favorites: [], entries: [], owner_id: '' });
  if (url.pathname === '/api/v1/account')
    return ok({
      logged_in: false,
      sync: { state: 'local', pending: 0 },
      owner_id: '',
      owner_epoch: 'c'.repeat(32),
      qr_login_available: true,
      phone_login_available: true,
    });
  if (url.pathname === '/api/v1/category') return ok({ items: [] });
  if (url.pathname === '/api/v1/search') return ok({ items: [], has_more: false });
  if (url.pathname === '/api/v1/notifications') return ok({ items: [], unread: 0 });
  return ok({ items: [] });
}
const network = { '*': fixture, 'POST *': fixture };

const stored = (app: { storage(): Record<string, string> }) => {
  const raw = app.storage()['settings.v1'];
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : undefined;
};

export function registerSettingsTests(
  target: 'desktop' | 'tv' = 'desktop',
  entry = './App.tsx',
  mode: TestMode = 'all',
) {
  // `modules` stand-ins are headless-only; the storage-failure case stays in the native entry.
  const { native, shared } = hostTests(mode);
  const selectPanel = async (app: Awaited<ReturnType<typeof open>>, panel: string) => {
    await app.press(`id:${target === 'tv' ? 'settings-panel' : 'settings-tab'}-${panel}`);
  };
  const dimensions = {
    width: target === 'tv' ? 1920 : 1440,
    height: target === 'tv' ? 1080 : 1000,
  };
  const openSettings = async (
    options: {
      storage?: Record<string, string>;
      modules?: OpenOptions['modules'];
    } = {},
  ) => {
    const app = await open(entry, {
      ...dimensions,
      platform: target === 'tv' ? 'android' : 'macos',
      reducedMotion: true,
      network,
      ...options,
    });
    await app.waitFor('id:nav-settings');
    await app.press('id:nav-settings');
    await app.waitFor('id:settings-page');
    return app;
  };

  if (target === 'desktop')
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
        expect(app.texts().some((text) => /构建版本|开源许可/.test(text))).toBe(true);
        expect(app.texts().some((text) => /打赏|应用推荐/.test(text))).toBe(false);
      },
    );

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

  // Quiet watching belongs to the desktop window player, so the TV player never lists the row.
  if (target === 'desktop')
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

  native(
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
      // No "unrecognized" notice: only the absent field took its default, and it is off.
      expect(app.texts().some((text) => text.includes('无法识别'))).toBe(false);
    },
  );

  shared('settings: diagnostics reporting is absent without a host to receive it', async () => {
    // The headless fixture embeds no host handler, so the row must not promise it.
    const app = await openSettings();
    await selectPanel(app, 'playback');
    await app.waitUntil(() => app.enabled('id:settings-autoplay'));
    expect(app.shows('id:settings-diagnostics-row')).toBe(false);
    // Whatever the surface shows, the stored default is off.
    expect(stored(app)?.diagnosticsReporting ?? false).toBe(false);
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
    await app.waitFor('id:settings-page');
    app.dispose();
  });
}
