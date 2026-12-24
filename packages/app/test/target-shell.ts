import { expect, type StubRequest, type StubResponse } from 'nsh/test';
import { open } from './open';
import { hostTests, type TestMode } from './host-tests';

/**
 * Target entry contracts. These deliberately assert ownership signals rather than pixel values:
 * the desktop shell exposes its window/search surface, while TV exposes the safe-frame navigation
 * and remote search action. Detailed token geometry remains in the existing layout contract.
 */
export function registerTargetShellTests(
  target: 'desktop' | 'tv',
  entry: string,
  mode: TestMode = 'all',
) {
  // The app's `target` prop selects the shell; the platform stays the target's own.
  const { native, shared } = hostTests(mode);
  const platform = target === 'tv' ? 'android' : 'macos';
  shared(`${target} mounts only its target shell and primary browse surface`, async () => {
    const app = await open(entry, {
      width: target === 'tv' ? 960 : 1440,
      height: target === 'tv' ? 540 : 900,
      platform,
      reducedMotion: true,
      clock: {},
      network: { '*': () => ({ body: { ok: true, data: { items: [], has_more: false } } }) },
    });
    try {
      await app.waitFor('id:home-scroll', { timeout: 20_000 });
      expect(app.shows(target === 'desktop' ? 'id:search-input' : 'id:tv-header')).toBe(true);
      expect(app.shows(target === 'desktop' ? 'id:search-input' : 'id:nav-search')).toBe(true);
      expect(app.shows('id:home-scroll')).toBe(true);
    } finally {
      app.dispose();
    }
  });

  if (target === 'tv') {
    shared(
      'TV navigation confirms destinations and keeps search focus in the target pane',
      async () => {
        const app = await open(entry, {
          width: 960,
          height: 540,
          platform: 'macos',
          reducedMotion: true,
          clock: {},
          network: { '*': () => ({ body: { ok: true, data: { items: [], has_more: false } } }) },
        });
        try {
          await app.waitFor('id:nav-search', { timeout: 20_000 });
          await app.press('id:nav-home');
          await app.keyboard.press('tab');
          await app.keyboard.press('right');
          expect(app.shows('id:home-scroll')).toBe(true);
          expect(app.shows('id:nav-home-current-underline')).toBe(true);
          expect(app.shows('id:nav-discover-current-underline')).toBe(false);
          await app.keyboard.press('enter');
          await app.waitFor('id:category-tv-filters');
          expect(app.shows('id:nav-discover-current-underline')).toBe(true);
          await app.keyboard.press('end');
          expect(app.shows('id:category-tv-filters')).toBe(true);
          expect(app.shows('id:nav-mine-current-underline')).toBe(false);
          await app.keyboard.press('enter');
          await app.waitFor('id:mine-scroll');
          await app.keyboard.press('home');
          expect(app.shows('id:mine-scroll')).toBe(true);
          expect(app.shows('id:nav-mine-current-underline')).toBe(true);
          await app.keyboard.press('space');
          await app.waitFor('id:home-scroll');
          await app.press('id:nav-search');
          await app.waitFor('id:search-input');
          expect(app.shows('id:search-editor-scroll')).toBe(true);
        } finally {
          app.dispose();
        }
      },
    );
    native(
      'TV host focus events own editing, dismissal and queued return cancellation',
      async () => {
        const drama = {
          series_id: '123',
          title: '来源剧',
          cover: '',
          intro: '焦点回归测试',
          episode_count: 1,
          episodes: [{ index: 1, video_id: '456', locked: false }],
        };
        const ok = (data: unknown): StubResponse => ({ body: { ok: true, data } });
        const network = (request: StubRequest): StubResponse => {
          const path = new URL(request.url).pathname;
          if (path === '/api/v1/account') {
            return ok({
              logged_in: false,
              sync: { state: 'local', pending: 0 },
              qr_login_available: true,
            });
          }
          if (path === '/api/v1/providers') {
            return ok({
              providers: [
                {
                  provider_id: 'hongguo',
                  display_name: '红果',
                  enabled: true,
                  capabilities: { search: true, suggestions: true },
                  routes: [{ route_id: 'hongguo.app', enabled: true }],
                },
              ],
            });
          }
          if (path === '/api/v1/library') return ok({ favorites: [], entries: [], owner_id: '' });
          if (path === '/api/v1/search/history') return ok({ items: [] });
          if (path === '/api/v1/search/discovery') return ok({ guesses: [], boards: [] });
          if (path === '/api/v1/search/suggestions') {
            return ok({
              items: [{ kind: 'short_play_name', key: '123', name: drama.title, drama }],
            });
          }
          if (path === '/api/v1/search') {
            return ok({
              provider_id: 'hongguo',
              items: [drama],
              has_more: false,
              next_offset: 0,
              source: 'app',
            });
          }
          if (path === '/api/v1/series/seasons') return ok({ items: [] });
          if (path === '/api/v1/actors/works') {
            return ok({ actor: { id: '42', name: '演员乙' }, items: [] });
          }
          return ok({ items: [], has_more: false });
        };
        const app = await open(entry, {
          width: 960,
          height: 540,
          platform: 'android',
          host: {},
          reducedMotion: true,
          clock: {},
          network: { '*': network, 'POST *': network },
        });
        try {
          await app.waitFor('id:nav-search', { timeout: 20_000 });
          await app.press('id:nav-search');
          await app.type('id:search-input', '剧');
          await app.waitFor('id:suggestion-drama:123');

          await app.host.send('focus-identity', 'search-input');
          expect(app.shows('id:search-suggestions')).toBe(true);
          await app.host.send('focus-identity', 'outside');
          await app.waitFor('id:search-suggestions', { state: 'gone' });

          // TV text entry is host-owned; re-entering the editor uses the remote's focus event,
          // not a pointer press the native field does not hear.
          await app.host.send('focus-identity', 'search-input');
          await app.waitFor('id:suggestion-drama:123');
          await app.press('id:suggestion-drama:123');
          await app.waitFor('开始观看');
          await app.back();
          await app.host.send('focus-intent', '');
          await app.wait(250);
          await app.waitFor('id:search-input');
          expect(app.shows('id:search-suggestions')).toBe(true);
          await app.host.send('focus-identity', 'outside');
          await app.waitFor('id:search-suggestions', { state: 'gone' });
        } finally {
          app.dispose();
        }
      },
    );
  } else {
    shared('Desktop entry keeps the page scroll separate from the window title bar', async () => {
      const app = await open(entry, {
        width: 1440,
        height: 900,
        platform,
        reducedMotion: true,
        clock: {},
        network: { '*': () => ({ body: { ok: true, data: { items: [], has_more: false } } }) },
      });
      try {
        await app.waitFor('id:home-scroll', { timeout: 20_000 });
        expect(app.shows('id:search-input')).toBe(true);
        expect(app.layout('id:home-scroll')).not.toBeNull();
      } finally {
        app.dispose();
      }
    });
  }
}
