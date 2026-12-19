import { expect, type StubRequest, type StubResponse } from 'nsh/test';
import { open } from './open';
import { hostTests, type TestMode } from './host-tests';
import { availableLocales, setLocale } from 'nsh/i18n';
import { locale, localeSettings } from 'nsh';
import { chinaTimeLabel, historyProgress, playbackTime, unixStampLabel } from '../src/format';
import { actorName, dramaTitle } from '../src/content-labels';
import { resolveText, text } from '../src/i18n';
import { calendarDateLabel } from '../src/calendar';
import { SETTINGS_STORAGE_KEY } from '../src/settings';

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

/** Minimal deterministic responses; copy assertions belong to the catalogs and this suite. */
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
    return ok({ items: [], filters: [], has_more: false, session_id: 'loc', next_offset: 0 });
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
  return ok({ items: [] });
}
const network = { '*': fixture, 'POST *': fixture };

export function registerLocalizationTests(
  target: 'desktop' | 'tv' = 'desktop',
  entry = './App.tsx',
  mode: TestMode = 'all',
) {
  const { shared } = hostTests(mode);
  const dimensions = {
    width: target === 'tv' ? 1920 : 1440,
    height: target === 'tv' ? 1080 : 1000,
  };
  const openPage = async (options: { locale?: string; storage?: Record<string, string> } = {}) => {
    const app = await open(entry, {
      ...dimensions,
      platform: target === 'tv' ? 'android' : 'macos',
      reducedMotion: true,
      network,
      ...(options.locale ? { locale: options.locale } : {}),
      ...(options.storage ? { storage: options.storage } : {}),
    });
    await app.waitFor('id:nav-settings');
    return app;
  };
  const showSettings = async (app: Awaited<ReturnType<typeof openPage>>) => {
    await app.press('id:nav-settings');
    await app.waitFor('id:settings-page');
  };

  shared(
    'catalogs are complete and the app follows the system language for en-US and zh-CN',
    async () => {
      expect(availableLocales()).toEqual(['en', 'zh']);

      const en = await openPage({ locale: 'en-US' });
      await showSettings(en);
      expect(en.texts().some((text) => text.includes('Appearance'))).toBe(true);
      expect(en.texts().some((text) => text.includes('Language'))).toBe(true);
      expect(en.texts().some((text) => text.includes('外观'))).toBe(false);
      expect(en.shows('id:settings-language-row')).toBe(true);
      en.dispose();

      const zh = await openPage({ locale: 'zh-CN' });
      await showSettings(zh);
      expect(zh.texts().some((text) => text.includes('外观'))).toBe(true);
      expect(zh.texts().some((text) => text.includes('语言'))).toBe(true);
      expect(zh.texts().some((text) => text.includes('Appearance'))).toBe(false);
      zh.dispose();
    },
  );

  shared(
    'a stored language overrides the system preference and an unknown value falls back',
    async () => {
      const explicit = await openPage({
        locale: 'zh-CN',
        storage: { [SETTINGS_STORAGE_KEY]: JSON.stringify({ language: 'en' }) },
      });
      await showSettings(explicit);
      expect(explicit.texts().some((text) => text.includes('Appearance'))).toBe(true);
      explicit.dispose();

      const fallback = await openPage({
        locale: 'en-US',
        storage: { [SETTINGS_STORAGE_KEY]: JSON.stringify({ language: 'zz' }) },
      });
      await showSettings(fallback);
      expect(fallback.texts().some((text) => text.includes('Appearance'))).toBe(true);
      fallback.dispose();
    },
  );

  shared('language switching updates visible copy immediately and survives a remount', async () => {
    const first = await openPage({ locale: 'zh-CN' });
    await showSettings(first);
    expect(first.texts().some((text) => text.includes('外观'))).toBe(true);
    await first.waitUntil(() =>
      first.enabled(target === 'tv' ? 'id:settings-language-en' : 'id:settings-language')
    );
    if (target === 'tv') await first.press('id:settings-language-en');
    else {
      await first.press('id:settings-language');
      await first.press('English');
    }
    await first.waitUntil(
      () =>
        first.texts().some((text) => text.includes('Appearance'))
        && first.texts().some((text) => text.includes('Language')),
    );
    const saved = first.storage();
    first.dispose();

    const second = await openPage({ locale: 'zh-CN', storage: saved });
    await showSettings(second);
    expect(second.texts().some((text) => text.includes('Appearance'))).toBe(true);
    expect(second.texts().some((text) => text.includes('外观'))).toBe(false);
    second.dispose();
  });

  shared('locale-aware formatting follows the language while China time stays fixed', () => {
    const instant = new Date(1794614400 * 1000);
    try {
      setLocale('zh');
      const zhTime = chinaTimeLabel(instant);
      expect(zhTime).toContain('2026年11月14日');
      expect(zhTime).toBe(
        new Intl.DateTimeFormat(locale(), {
          timeZone: 'Asia/Shanghai',
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: localeSettings().hourCycle,
        }).format(instant),
      );
      expect(unixStampLabel(1794614400)).toBe(zhTime);
      expect(historyProgress({ episode: 2, position: 12 })).toBe('第 2 集 · 看到 00:12');
      expect(calendarDateLabel('20261114', '20261114')).toBe('今天 · 11月14日');

      setLocale('en');
      const enTime = chinaTimeLabel(instant);
      expect(enTime).toContain('Nov 14, 2026');
      expect(enTime).not.toBe(zhTime);
      expect(historyProgress({ episode: 2, position: 12 })).toBe('Episode 2 · Watched to 00:12');
      expect(calendarDateLabel('20261114', '20261114')).toBe('Today · Nov 14');
      expect(playbackTime(756.9)).toBe('12:36');
    } finally {
      setLocale(null);
    }
  });

  shared(
    'absent content titles and names use localized fallbacks while upstream text passes through',
    () => {
      try {
        setLocale('en');
        expect(dramaTitle('')).toBe('Untitled drama');
        expect(dramaTitle('  ')).toBe('Untitled drama');
        expect(dramaTitle('Legal Drama')).toBe('Legal Drama');
        expect(actorName('')).toBe('Unknown actor');
        expect(actorName('Actor A')).toBe('Actor A');

        setLocale('zh');
        expect(dramaTitle('')).toBe('未命名短剧');
        expect(actorName('')).toBe('未知演员');
      } finally {
        setLocale(null);
      }
    },
  );

  shared('stored text descriptors resolve in the active language with nested params', () => {
    try {
      const message = text('history.label.favorite', { title: text('detail.untitledDrama') });
      setLocale('zh');
      expect(resolveText(message)).toBe('未命名短剧 · 收藏');
      setLocale('en');
      expect(resolveText(message)).toBe('Untitled drama · Favorite');
    } finally {
      setLocale(null);
    }
  });
}
