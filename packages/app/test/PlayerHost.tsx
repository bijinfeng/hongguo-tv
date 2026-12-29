import { expect, type StubRequest, type StubResponse, test } from 'nsh/test';
import { open } from './open';
import { TITLE_BAR_HEIGHT } from '../src/desktop/title-bar-metrics';
import { SETTINGS_STORAGE_KEY } from '../src/settings';

/** Production routes with deliberate preparation failure: layout proof, never decoding proof. */
export function registerPlayerHost(
  entry: string,
  artifacts: string,
  target: 'web' | 'macos' | 'android',
) {
  const quietModes = target === 'android'
    ? [
      { name: 'tv', reducedMotion: false },
      { name: 'tv', reducedMotion: true },
    ]
    : [
      { name: 'default', reducedMotion: false },
      { name: 'explicit-off', quietWatching: false, reducedMotion: true },
      { name: 'explicit-on', quietWatching: true, reducedMotion: false },
    ];
  for (const quietMode of quietModes) {
    const { reducedMotion } = quietMode;
    test(`player layout, segments and recovery (${quietMode.name}, reduced motion: ${reducedMotion})`, async () => {
      const episodes = Array.from({ length: 75 }, (_, i) => ({
        index: i + 1,
        video_id: String(1000 + i),
        locked: i === 59,
      }));
      const drama = {
        series_id: '123',
        title: '长夜之后',
        intro: '从头开始的故事。',
        episode_count: 75,
        cover: '',
        episodes,
      };
      const fixture = (request: StubRequest): StubResponse => {
        const url = new URL(request.url);
        const ok = (data: unknown) => ({ body: { ok: true, data } });
        if (url.pathname.endsWith('/library')) {
          return ok({ owner_id: '', favorites: [], entries: [] });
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
        if (url.pathname === '/api/v1/category') {
          return ok({
            items: [],
            filters: [],
            has_more: false,
            session_id: 'fixture',
            next_offset: 0,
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
        if (
          url.pathname === '/api/v1/series/seasons'
          && request.method === 'GET'
          && url.searchParams.get('series_id') === '123'
          && (url.searchParams.get('provider_id') ?? 'hongguo') === 'hongguo'
          && [...url.searchParams.keys()].every((key) =>
            key === 'series_id' || key === 'provider_id'
          )
        ) {
          return ok({ items: [] });
        }
        if (url.pathname.endsWith('/play/info')) {
          return { status: 503, body: { ok: false, error: '测试媒体未提供，请重试' } };
        }
        return { status: 404, body: { ok: false, error: 'Unknown fixture' } };
      };
      const app = await open(entry, {
        ...(target === 'android'
          ? {}
          : { width: reducedMotion ? 1180 : 1440, height: reducedMotion ? 780 : 1000 }),
        reducedMotion,
        colorScheme: 'light',
        ...(target !== 'android' && 'quietWatching' in quietMode
          ? {
            storage: {
              [SETTINGS_STORAGE_KEY]: JSON.stringify({
                quietWatching: quietMode.quietWatching,
              }),
            },
          }
          : {}),
        network: { '*': fixture, 'POST *': fixture },
      });
      if (target !== 'android') {
        await app.setViewport(reducedMotion ? 600 : 1440, reducedMotion ? 720 : 1000);
      }
      if (target === 'macos') {
        await app.waitUntil(() => app.window('main').state()?.focused === true, {
          timeout: 10000,
        });
      }
      if (target === 'android') await app.press('id:nav-search');
      await app.type('id:search-input', '长夜');
      await app.submit('id:search-input');
      await app.waitFor('id:drama-123');
      await app.press('id:drama-123');
      await app.waitFor('开始观看');
      await app.waitUntil(() => app.enabled('开始观看'));
      await app.press('开始观看');
      await app.waitFor('重试');
      const suffix = `${quietMode.name}${reducedMotion ? '-reduced-motion' : ''}`;
      if (target !== 'android') {
        const heading = app.layout('id:player-heading')!;
        const frame = app.layout('id:player-media-frame')!;
        const rail = app.layout('id:player-episode-rail')!;
        expect(heading.y + heading.height <= frame.y + 1).toBe(true);
        if (reducedMotion) {
          expect(Math.abs(frame.x - rail.x)).toBeLessThan(2);
          expect(Math.abs(frame.width - rail.width)).toBeLessThan(2);
          expect(Math.abs(rail.y - (frame.y + frame.height))).toBeLessThan(1);
        } else {
          expect(Math.abs(frame.y - rail.y)).toBeLessThan(2);
          expect(Math.abs(rail.x - (frame.x + frame.width))).toBeLessThan(1);
          expect(Math.abs(rail.height - frame.height)).toBeLessThan(2);
          expect(rail.clipped).toBe(false);
          expect(app.shows('id:player-episode-story')).toBe(true);
        }
        expect(app.shows('id:player-actions')).toBe(true);
        expect(app.shows('id:player-stage-title')).toBe(true);
        expect(app.shows('id:player-stage-episodes')).toBe(true);
        expect(app.layout('label:清晰度')?.clipped).toBe(false);
        expect(app.layout('id:player-volume')?.clipped).toBe(false);
        expect(app.shows('id:desktop-sidebar')).toBe(!quietMode.quietWatching);
        // The cinema bar keeps its drag strip only where a window has controls to keep; a browser
        // has neither, so the page starts at the top instead of under a blank band.
        if (target === 'web') {
          expect(heading.y).toBe(quietMode.quietWatching ? 0 : TITLE_BAR_HEIGHT);
        }
      }
      const lightPlayer = app.viewStyle('id:player')?.backgroundColor;
      expect(lightPlayer).toBeTruthy();
      const desktop = target !== 'android';
      const lightHeading = desktop
        ? app.spanStyle('id:player-heading-meta >> text:第 1 集 · 共 75 集').color
        : undefined;
      const wideRail = desktop && !reducedMotion;
      const lightRail = wideRail
        ? app.viewStyle('id:player-episode-rail')?.backgroundColor
        : undefined;
      const lightRailTitle = wideRail
        ? app.spanStyle('id:player-episodes-title >> text:选集').color
        : undefined;
      const lightStageTitle = desktop
        ? app.spanStyle('id:player-stage-title >> text:长夜之后').color
        : undefined;
      const lightStageEpisodes = desktop
        ? app.spanStyle('id:player-stage-episodes >> text:选集 · 全75集').color
        : undefined;
      if (wideRail) {
        expect(lightRail).toBeTruthy();
      }
      if (desktop) {
        expect(lightStageEpisodes).toBe(lightStageTitle);
      }
      await app.screenshot(`${artifacts}/player-light-${suffix}.png`);
      await app.setColorScheme('dark');
      expect(app.viewStyle('id:player')?.backgroundColor).not.toBe(lightPlayer);
      if (desktop) {
        expect(app.spanStyle('id:player-heading-meta >> text:第 1 集 · 共 75 集').color).not.toBe(
          lightHeading,
        );
        expect(app.spanStyle('id:player-stage-episodes >> text:选集 · 全75集').color).toBe(
          lightStageEpisodes,
        );
      }
      if (wideRail) {
        expect(app.viewStyle('id:player-episode-rail')?.backgroundColor).not.toBe(lightRail);
        expect(app.spanStyle('id:player-episodes-title >> text:选集').color).not.toBe(
          lightRailTitle,
        );
        const selectedRange = app.spanStyle('id:episode-range-0 >> text:1-30');
        const inactiveRange = app.spanStyle('id:episode-range-1 >> text:31-60');
        expect(selectedRange.fontWeight).toBeGreaterThan(inactiveRange.fontWeight);
        expect(selectedRange.color).not.toBe(inactiveRange.color);
        expect(app.viewStyle('id:episode-range-0')?.backgroundColor).toBeUndefined();
      }
      await app.screenshot(`${artifacts}/player-dark-${suffix}.png`);
      if (wideRail) {
        const frameTop = app.layout('id:player-media-frame')!.y;
        await app.scroll('id:player-media-scroll', 400);
        expect(app.layout('id:player-media-frame')!.y).toBe(frameTop);
        await app.waitFor('id:player-episode-rail-close');
        await app.press('id:player-episode-rail-close');
        await app.waitFor('id:player-episode-rail', { state: 'gone' });
        await app.screenshot(`${artifacts}/player-rail-closed-${suffix}.png`);
        await app.press('id:player-stage-episodes');
        await app.waitFor('id:player-episode-rail');
        await app.screenshot(`${artifacts}/player-rail-reopened-${suffix}.png`);
      }
      if (desktop && !wideRail) {
        await app.press('id:player-stage-episodes');
        await app.waitFor('label:关闭选集');
        const darkPanelTitle = app.spanStyle('id:player-episodes-panel-title >> text:选集').color;
        await app.screenshot(`${artifacts}/episode-panel-dark-${suffix}.png`);
        await app.setColorScheme('light');
        expect(app.spanStyle('id:player-episodes-panel-title >> text:选集').color).not.toBe(
          darkPanelTitle,
        );
        await app.screenshot(`${artifacts}/episode-panel-light-${suffix}.png`);
        await app.setColorScheme('dark');
        await app.press('label:关闭选集');
        await app.waitFor('label:关闭选集', { state: 'gone' });
      }
      expect(app.enabled('播放进度')).toBe(false);
      await app.press('id:player-retry');
      await app.waitUntil(
        () => app.requests().filter((request) => request.url.includes('/play/info')).length === 2,
      );
      await app.waitFor('重试');
      if (target === 'android') await app.press('选集');
      if (target !== 'android' && reducedMotion) await app.scroll('id:player-media-scroll', 620);
      await app.waitFor('id:player-episode-1000');
      if (wideRail) {
        await app.press('id:episode-range-next');
        await app.waitFor('id:player-episode-1030');
        await app.press('id:episode-range-0');
        await app.waitFor('id:player-episode-1000');
      }
      await app.press('id:episode-range-1');
      await app.waitFor('id:player-episode-1058');
      expect(app.enabled('第 60 集 · 未开放')).toBe(false);
      if (wideRail) {
        // Geometry bindings must not rebuild the episode owner and reset the selected range.
        await app.setViewport(1380, 960);
        await app.waitFor('id:player-episode-1058');
        await app.setViewport(1440, 1000);
        await app.waitFor('id:player-episode-1058');
      }
      if (target !== 'android' && !reducedMotion) {
        expect(app.layout('id:player-episode-1059')?.clipped).toBe(false);
      }
      await app.screenshot(`${artifacts}/episodes-dark-${suffix}.png`);
      await app.press('id:player-episode-1058');
      await app.waitFor('红果 · 长夜之后 · 第 59 集');
      await app.waitFor('重试');
      expect(app.enabled('下一集')).toBe(false);
      if (target === 'macos' && !reducedMotion) {
        await app.press('id:player-fullscreen');
        await app.waitFor('label:退出全屏');
        expect(app.shows('id:desktop-sidebar')).toBe(false);
        await app.waitFor('id:player-episode-rail', { state: 'gone' });
        await app.press('id:player-episode-panel');
        await app.waitFor('label:关闭选集');
        await app.waitFor('id:player-episode-1058');
        expect(app.accessibility('id:player-episode-1058')?.selected).toBe(true);
        await app.screenshot(`${artifacts}/fullscreen-episodes.png`);
        await app.keyboard.press('escape');
        await app.waitFor('label:关闭选集', { state: 'gone' });
        await app.press('id:player-fullscreen');
        await app.waitFor('id:player-episode-rail');
        expect(app.shows('id:desktop-sidebar')).toBe(!quietMode.quietWatching);
        await app.wait(850);
      }
      // Back leaves the player without losing detail context; the error card keeps only retry.
      await app.keyboard.press('escape');
      if (target === 'android') await app.keyboard.press('escape');
      await app.waitFor('开始观看');
      await app.keyboard.press('escape');
      await app.waitFor('id:drama-123');
      expect(app.value('id:search-input')).toBe('长夜');
      expect(
        app
          .requests()
          .some(
            (request) =>
              request.method === 'POST'
              && ['/api/v1/library', '/api/v1/library/session', '/api/v1/library/operation']
                .includes(
                  new URL(request.url).pathname,
                ),
          ),
      ).toBe(false);
    });
  }
}
