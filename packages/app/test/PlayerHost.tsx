import { expect, open, test } from 'nsh/test';
import { TITLE_BAR_HEIGHT } from '../src/desktop/title-bar-metrics';
import { SETTINGS_STORAGE_KEY } from '../src/settings';

/** Production routes with deliberate preparation failure: layout proof, never decoding proof. */
export function registerPlayerHost(
  entry: string,
  artifacts: string,
  target: 'web' | 'macos' | 'android',
) {
  const quietModes =
    target === 'android'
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
        network: {
          '*': (request) => {
            const url = new URL(request.url);
            const ok = (data: unknown) => ({ body: { ok: true, data } });
            if (url.pathname.endsWith('/library'))
              return ok({ owner_id: '', favorites: [], entries: [] });
            if (url.pathname.endsWith('/account'))
              return ok({
                logged_in: false,
                sync: { state: 'local', pending: 0 },
                qr_login_available: false,
              });
            if (url.pathname.endsWith('/search')) return ok({ items: [drama], has_more: false });
            if (url.pathname.endsWith('/series/detail')) return ok(drama);
            if (
              url.pathname === '/api/v1/series/seasons' &&
              request.method === 'GET' &&
              url.search === '?series_id=123'
            )
              return ok({ items: [] });
            if (url.pathname.endsWith('/play/info'))
              return { status: 503, body: { ok: false, error: '测试媒体未提供，请重试' } };
            return { status: 404, body: { ok: false, error: 'Unknown fixture' } };
          },
        },
      });
      if (target !== 'android')
        await app.setViewport(reducedMotion ? 600 : 1440, reducedMotion ? 720 : 1000);
      if (target === 'macos')
        await app.waitUntil(() => app.window('main').state()?.focused === true, {
          timeout: 10000,
        });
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
          expect(rail.y).toBeGreaterThan(frame.y + frame.height);
        } else {
          expect(Math.abs(frame.y - rail.y)).toBeLessThan(2);
          expect(rail.x).toBeGreaterThan(frame.x + frame.width);
          expect(frame.height).toBeGreaterThan(rail.height);
          expect(rail.clipped).toBe(false);
          expect(app.shows('id:player-episode-story')).toBe(true);
        }
        expect(app.layout('label:清晰度')?.clipped).toBe(false);
        expect(app.shows('id:desktop-sidebar')).toBe(!quietMode.quietWatching);
        // The cinema bar keeps its drag strip only where a window has controls to keep; a browser
        // has neither, so the page starts at the top instead of under a blank band.
        if (target === 'web')
          expect(heading.y).toBe(quietMode.quietWatching ? 0 : TITLE_BAR_HEIGHT);
      }
      await app.screenshot(`${artifacts}/player-light-${suffix}.png`);
      await app.setColorScheme('dark');
      await app.screenshot(`${artifacts}/player-dark-${suffix}.png`);
      expect(app.enabled('播放进度')).toBe(false);
      await app.press('重试');
      await app.waitFor('重试');
      expect(app.requests().filter((request) => request.url.includes('/play/info')).length).toBe(2);
      if (target === 'android') await app.press('选集');
      if (target !== 'android' && reducedMotion) await app.scroll('id:player-media-scroll', 620);
      await app.waitFor('id:player-episode-1000');
      await app.press('id:episode-range');
      await app.press(target === 'android' ? '49–60 集' : '49–72 集');
      await app.waitFor('id:player-episode-1058');
      expect(app.enabled('第 60 集 · 未开放')).toBe(false);
      if (target !== 'android' && !reducedMotion)
        expect(app.layout('id:player-episode-1071')?.clipped).toBe(false);
      await app.screenshot(`${artifacts}/episodes-dark-${suffix}.png`);
      await app.press('id:player-episode-1058');
      await app.waitFor('长夜之后 · 第 59 集');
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
      // Back consumes TV controls first, then leaves the player without losing detail context.
      if (target === 'macos' && !reducedMotion) await app.press('id:player-error-back');
      else await app.keyboard.press('escape');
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
              request.method === 'POST' &&
              ['/api/v1/library', '/api/v1/library/session', '/api/v1/library/operation'].includes(
                new URL(request.url).pathname,
              ),
          ),
      ).toBe(false);
    });
  }
}
