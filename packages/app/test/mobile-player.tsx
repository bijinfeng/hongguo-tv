import { expect, type StubRequest, type StubResponse, test } from 'nsh/test';
import { SETTINGS_STORAGE_KEY } from '../src/settings';
import { open } from './open';

/** Mobile touch player acceptance against production routes and a stubbed backend fixture. */
export function registerMobilePlayerTests(entry = './App.tsx', artifacts?: string) {
  test('mobile player touch layer, sheets and glass speed card', async () => {
    const episodes = [
      { index: 1, video_id: '456', locked: false },
      { index: 2, video_id: '457', locked: false },
      { index: 3, video_id: '458', locked: true },
    ];
    const drama = {
      series_id: '123',
      title: '长夜之后',
      intro: '从头开始的故事。',
      episode_count: 3,
      cover: '',
      tags: ['都市', '悬疑'],
      episodes,
    };
    const ok = (data: unknown): StubResponse => ({ body: { ok: true, data } });
    const fixture = (request: StubRequest): StubResponse => {
      const url = new URL(request.url);
      if (url.pathname.endsWith('/library')) {
        return ok({ owner_id: '', favorites: [], entries: [] });
      }
      if (url.pathname.endsWith('/library/session')) {
        return ok({ session_id: 'a'.repeat(32) });
      }
      if (url.pathname.endsWith('/library/operation')) {
        return ok({
          session_id: 'a'.repeat(32),
          operation_id: '1',
          outcome: { status: 'committed', library: { owner_id: '', favorites: [], entries: [] } },
        });
      }
      if (url.pathname.endsWith('/account')) {
        return ok({
          logged_in: false,
          sync: { state: 'local', pending: 0 },
          qr_login_available: false,
        });
      }
      if (
        url.pathname === '/api/v1/search/history' || url.pathname === '/api/v1/search/suggestions'
      ) {
        return ok({ items: [] });
      }
      if (url.pathname === '/api/v1/search/discovery') {
        return ok({ guesses: [], boards: [] });
      }
      if (url.pathname === '/api/v1/search') {
        return ok({
          provider_id: 'hongguo',
          items: [drama],
          has_more: false,
          next_offset: 0,
          source: 'app',
        });
      }
      if (url.pathname.endsWith('/series/detail')) return ok(drama);
      if (url.pathname === '/api/v1/providers') {
        return ok({
          providers: [{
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
          }],
        });
      }
      if (url.pathname === '/api/v1/series/seasons' && request.method === 'GET') {
        return ok({ items: [] });
      }
      if (url.pathname.endsWith('/play/info')) {
        return ok({
          path: '/minireel-proxy/media/' + 'a'.repeat(64),
          vid: url.searchParams.get('vid'),
          video_codec: 'h264',
          quality: '720P',
          qualities: ['720P', '480P'],
        });
      }
      if (url.pathname.endsWith('/play/release')) return ok({ released: true });
      if (url.pathname.startsWith('/api/v1/watch-statistics')) {
        return ok({
          version: 1,
          since: '2026-01-01',
          reset_at_ms: 1,
          revision: 'a'.repeat(32),
          days: [],
        });
      }
      if (url.pathname === '/api/v1/category') {
        return ok({
          items: [],
          filters: [],
          has_more: false,
          session_id: 'fixture',
          next_offset: 0,
        });
      }
      return { status: 404, body: { ok: false, error: 'Unknown fixture' } };
    };
    const app = await open(entry, {
      width: 390,
      height: 844,
      colorScheme: 'light',
      reducedMotion: false,
      network: { '*': fixture, 'POST *': fixture },
      storage: {
        [SETTINGS_STORAGE_KEY]: JSON.stringify({
          theme: 'system',
          mobileNavStyle: 'glass',
          language: 'zh',
        }),
      },
    });
    try {
      await app.waitFor('id:mobile-search');
      await app.press('id:mobile-search');
      await app.waitFor('id:search-input');
      await app.type('id:search-input', '长夜');
      await app.press('id:search-submit');
      await app.waitFor('id:drama-123');
      await app.press('id:drama-123');
      await app.waitFor('id:detail-watch');
      await app.waitUntil(() => app.enabled('id:detail-watch'));
      await app.press('id:detail-follow');
      await app.waitFor('id:account-login-page');
      expect(app.shows('id:account-summary')).toBe(false);
      await app.press('id:account-login-back');
      await app.waitFor('id:detail-watch');
      expect(app.enabled('id:detail-watch')).toBe(true);
      await app.press('id:detail-watch');
      await app.waitFor('id:player-phone-stage', { timeout: 20_000 });
      await app.waitFor('id:player-phone-top');
      await app.waitFor('id:player-phone-bottom');
      await app.waitFor('id:player-toggle');
      await app.waitFor('id:player-episodes');
      await app.waitFor('id:player-speed');
      await app.waitFor('id:player-aspect');
      await app.waitFor('id:player-lock');
      await app.waitFor('id:player-more');
      await app.waitFor('id:player-rotate');
      await app.waitFor('id:player-retry', { timeout: 10_000 });
      if (artifacts) await app.screenshot(`${artifacts}/player-portrait.png`);

      // Glass speed card with 0.5x-3.0x range and quick presets.
      await app.press('id:player-speed');
      await app.waitFor('id:player-speed-card');
      if (artifacts) await app.screenshot(`${artifacts}/player-speed-card.png`);
      await app.press('id:player-speed-1.5');
      await app.press('id:player-speed-close');
      await app.waitFor('id:player-speed-card', { state: 'gone' });

      // Selecting the current episode closes only this page's sheet, without preparing a new owner.
      await app.press('id:player-episodes');
      await app.waitFor('id:player-episodes-sheet');
      await app.waitFor('id:player-episode-456');
      await app.waitFor('id:player-episode-457');
      expect(app.enabled('id:player-episode-458')).toBe(false);
      if (artifacts) await app.screenshot(`${artifacts}/player-episodes-sheet.png`);
      const preparations = () =>
        app.requests().filter((request) => new URL(request.url).pathname === '/api/v1/play/info');
      const beforeSelection = preparations().length;
      await app.press('id:player-episode-456');
      await app.waitFor('id:player-episodes-sheet', { state: 'gone' });
      expect(preparations().length).toBe(beforeSelection);

      // More sheet: aspect ratio, autoplay switches.
      await app.press('id:player-more');
      await app.waitFor('id:player-more-sheet');
      await app.waitFor('id:player-aspect-options');
      if (artifacts) await app.screenshot(`${artifacts}/player-more-sheet.png`);
      await app.keyboard.press('escape');
      await app.waitFor('id:player-more-sheet', { state: 'gone' });

      // Lock hides chrome and the overlay unlocks.
      await new Promise((resolve) => setTimeout(resolve, 400));
      await app.press('id:player-lock');
      await app.waitFor('id:player-unlock');
      if (artifacts) await app.screenshot(`${artifacts}/player-locked.png`);
      await app.press('id:player-unlock');
      await app.waitFor('id:player-unlock', { state: 'gone' });

      // Aspect control cycles the picture fitting.
      await app.press('id:player-aspect');
      await app.waitFor('id:player-phone-bottom');

      // Single tap toggles the chrome; a second tap restores it.
      await app.drag('id:player-gesture', { x: 0, y: 0 });
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(app.viewStyle('id:player-phone-top')?.opacity).toBe(0);
      await app.drag('id:player-gesture', { x: 0, y: 0 });
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(app.viewStyle('id:player-phone-top')?.opacity).toBe(1);

      // Vertical swipe switches episodes.
      await app.drag('id:player-gesture', { y: -110 });
      await app.waitUntil(
        () => app.texts().some((text) => text.includes('第 2 集')),
        { timeout: 15_000 },
      );
      await app.waitFor('id:player-phone-stage', { timeout: 15_000 });
      await app.waitFor('id:player-retry', { timeout: 15_000 });

      // Landscape viewport uses the compact cinema layout.
      await app.setViewport(844, 390);
      await new Promise((resolve) => setTimeout(resolve, 400));
      expect(app.layout('id:player-phone-stage')?.height).toBe(390);
      if (artifacts) await app.screenshot(`${artifacts}/player-landscape.png`);
    } finally {
      app.dispose();
    }
  }, 120_000);
}
