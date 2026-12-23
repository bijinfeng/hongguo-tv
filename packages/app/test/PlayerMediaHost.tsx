import { expect, type StubRequest, type StubResponse, test } from 'nsh/test';
import { open } from './open';
import { SETTINGS_STORAGE_KEY } from '../src/settings';

function createMediaFixture() {
  const drama = {
    series_id: '123',
    title: '自制媒体验收',
    episode_count: 3,
    cover: '',
    intro: '',
    episodes: [
      { index: 1, video_id: '456', locked: false },
      { index: 2, video_id: '457', locked: false },
      { index: 3, video_id: '458', locked: true },
    ],
  };
  const writes: { position: number; completed: boolean; video_id: string }[] = [];
  let librarySession = 0;
  let nextLibraryOperation = 1;
  const receipts = new Map<string, { payload: string; response: StubResponse }>();
  const ok = (data: unknown): StubResponse => ({ body: { ok: true, data } });
  const rejected = (): StubResponse => ({
    status: 409,
    body: { ok: false, error: 'Unexpected media fixture library operation' },
  });
  const fixture = (request: StubRequest): StubResponse => {
    const url = new URL(request.url);
    if (url.pathname === '/api/v1/library' && request.method === 'GET') {
      return ok({ owner_id: '', favorites: [], entries: [] });
    }
    if (url.pathname === '/api/v1/library/session' && request.method === 'POST') {
      if (url.search || request.body !== JSON.stringify({ owner_id: '' })) return rejected();
      librarySession++;
      nextLibraryOperation = 1;
      receipts.clear();
      return ok({ session_id: librarySession.toString(16).padStart(32, '0') });
    }
    if (url.pathname === '/api/v1/library/operation' && request.method === 'POST') {
      const session = librarySession.toString(16).padStart(32, '0');
      const id = url.searchParams.get('operation_id') ?? '';
      if (
        !librarySession
        || url.searchParams.get('session_id') !== session
        || url.searchParams.getAll('session_id').length !== 1
        || url.searchParams.getAll('operation_id').length !== 1
        || [...url.searchParams.keys()].length !== 2
      ) {
        return rejected();
      }
      const payload = request.body ?? '';
      const prior = receipts.get(id);
      if (prior) return prior.payload === payload ? prior.response : rejected();
      if (id !== String(nextLibraryOperation)) return rejected();
      let change;
      try {
        change = JSON.parse(payload);
      } catch {
        return rejected();
      }
      if (
        change?.action !== 'progress'
        || change.drama?.series_id !== drama.series_id
        || change.drama.episodes !== undefined
        || !['456', '457'].includes(change.video_id)
        || (change.owner_id ?? '') !== ''
      ) {
        return rejected();
      }
      writes.push(change);
      nextLibraryOperation++;
      const response = ok({
        session_id: session,
        operation_id: id,
        outcome: { status: 'committed', library: { owner_id: '', favorites: [], entries: [] } },
      });
      receipts.set(id, { payload, response });
      return response;
    }
    if (url.pathname.startsWith('/api/v1/library')) return rejected();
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
    if (
      url.pathname === '/api/v1/series/seasons'
      && request.method === 'GET'
      && url.searchParams.get('series_id') === '123'
      && (url.searchParams.get('provider_id') ?? 'hongguo') === 'hongguo'
      && [...url.searchParams.keys()].every((key) => key === 'series_id' || key === 'provider_id')
    ) {
      return ok({ items: [] });
    }
    if (url.pathname.endsWith('/play/info')) {
      return ok({
        path: '/minireel-proxy/media/' + (url.searchParams.get('quality') ? 'b' : 'a').repeat(64),
        vid: url.searchParams.get('vid'),
        video_codec: 'h264',
        quality: '720P',
        qualities: ['720P', '480P'],
      });
    }
    if (url.pathname.endsWith('/play/release')) return ok({ released: true });
    return { status: 404, body: { ok: false, error: 'Unknown media fixture route' } };
  };
  return { fixture, writes };
}

/** Real decoder, synthetic footage, stubbed persistence. Never a live content acceptance test. */
export function registerPlayerMediaHost(
  entry: string,
  artifacts: string,
  target: 'web' | 'macos' | 'android',
) {
  test('actual media: pause, seek, options, completion and resource ownership', async () => {
    const { fixture, writes } = createMediaFixture();
    const app = await open(entry, {
      ...(target === 'android' ? {} : { width: 1440, height: 1000 }),
      colorScheme: 'light',
      storage: {
        [SETTINGS_STORAGE_KEY]: JSON.stringify({ language: 'zh' }),
      },
      network: { '*': fixture, 'POST *': fixture },
    });
    const displayedTime = () =>
      app.texts().find((text) => /^\d{2}:\d{2}\s*\/\s*\d{2}:\d{2}$/.test(text)) ?? '';
    if (target === 'android') await app.press('id:nav-search');
    await app.type('id:search-input', '自制');
    await app.submit('id:search-input');
    await app.press('id:drama-123');
    await app.waitFor('开始观看');
    await app.waitUntil(() => app.enabled('开始观看'));
    await app.press('开始观看');
    await app.waitUntil(() => app.enabled('播放进度'), { timeout: 15000 });
    await app.waitUntil(() => /^00:0[1-9]\/00:12$/.test(displayedTime()), { timeout: 15000 });
    if (target !== 'android') {
      await app.wait(3400);
      expect(app.shows('id:player-timeline')).toBe(false);
      await app.hover('id:player-media-frame');
      await app.waitUntil(() => app.shows('id:player-timeline'), { timeout: 3000 });
      await app.hover('id:player-timeline');
      await app.wait(3400);
      expect(app.shows('id:player-timeline')).toBe(true);
    }
    // Keep the TV controls visible during subsequent keyboard actions.
    if (target === 'android' && !app.shows('暂停')) await app.keyboard.press('enter');
    await app.press('暂停');
    const pausedAt = displayedTime();
    await app.wait(1200);
    expect(displayedTime()).toBe(pausedAt);
    if (target !== 'android') {
      const frame = app.layout('id:player-media-frame')!;
      const rail = app.layout('id:player-episode-rail')!;
      const first = app.layout('id:player-episode-456')!;
      const second = app.layout('id:player-episode-457')!;
      expect(Math.abs(frame.x - rail.x)).toBeLessThan(2);
      expect(Math.abs(frame.width - rail.width)).toBeLessThan(2);
      expect(rail.y).toBeGreaterThan(frame.y + frame.height);
      expect(Math.abs(first.y - second.y)).toBeLessThan(2);
      expect(app.shows('id:episode-range')).toBe(false);
      expect(app.accessibility('id:player-episode-456')?.selected).toBe(true);
      expect(app.enabled('id:player-episode-458')).toBe(false);
      const quality = app.layout('id:player-quality')!;
      const rate = app.layout('id:player-rate')!;
      const qualityLabel = app.layout('id:player-quality >> text:720P')!;
      const rateLabel = app.layout('id:player-rate >> text:倍速')!;
      const insets = (control: typeof quality, label: typeof qualityLabel) => ({
        start: label.x - control.x,
        end: control.x + control.width - (label.x + label.width),
      });
      const qualityInsets = insets(quality, qualityLabel);
      const rateInsets = insets(rate, rateLabel);
      expect(Math.abs(quality.y - rate.y)).toBeLessThan(1);
      expect(Math.abs(quality.height - rate.height)).toBeLessThan(1);
      expect(Math.abs(rate.height - app.layout('id:player-volume')!.height)).toBeLessThan(1);
      expect(Math.abs(qualityInsets.start - qualityInsets.end)).toBeLessThan(1);
      expect(Math.abs(rateInsets.start - rateInsets.end)).toBeLessThan(1);
    }
    await app.screenshot(`${artifacts}/paused-light.png`);
    expect(app.enabled('id:player-volume')).toBe(true);
    await app.hover('id:player-volume');
    await app.waitFor('id:player-volume-popup');
    const volumePopup = app.layout('id:player-volume-popup')!;
    const volumeSlider = app.layout('id:player-volume-slider')!;
    expect(volumePopup.clipped).toBe(false);
    expect(volumeSlider.clipped).toBe(false);
    expect(volumeSlider.height).toBeGreaterThan(volumeSlider.width);
    expect(app.accessibility('label:音量')?.value).toBe('80');
    await app.screenshot(`${artifacts}/volume-popup-light.png`);
    await app.press('id:player-volume');
    await app.waitFor('id:player-volume-popup', { state: 'gone' });
    await app.press('id:player-volume');
    await app.waitFor('id:player-volume-popup');
    await app.setColorScheme('dark');
    await app.screenshot(`${artifacts}/volume-popup-dark.png`);
    await app.drag('id:player-volume-popup >> label:音量', { x: 0, y: 160 });
    await app.waitUntil(
      () => app.accessibility('id:player-volume-popup >> label:音量')?.value === '0',
    );
    await app.waitUntil(
      () => JSON.parse(app.storage()[SETTINGS_STORAGE_KEY] ?? '{}').volume === 0,
    );
    await app.hover('id:player-media-frame');
    await app.waitFor('id:player-volume-popup', { state: 'gone' });
    await app.screenshot(`${artifacts}/paused-dark.png`);
    if (target === 'android') await app.press('更多');
    await app.press('播放速度');
    if (target !== 'android') await app.screenshot(`${artifacts}/speed-menu.png`);
    try {
      await app.press('1.5×');
    } catch (error) {
      if (!String(error).includes('has no native view') || !app.texts().includes('1.5×')) {
        throw error;
      }
    }
    if (target === 'android') expect(app.texts().includes('1.5×')).toBe(true);
    else {
      expect(app.texts().includes('倍速')).toBe(true);
      expect(app.accessibility('id:player-rate')?.value).toBe('1.5×');
    }
    expect(app.requests().filter((request) => request.url.includes('/play/info')).length).toBe(1);
    if (target === 'android') {
      await app.screenshot(`${artifacts}/settings-dark.png`);
      await app.setColorScheme('light');
      await app.screenshot(`${artifacts}/settings-light.png`);
      await app.setColorScheme('dark');
      await app.press('关闭播放设置');
    } else {
      await app.press('清晰度');
      await app.waitFor('720P');
      await app.waitFor('480P');
      await app.screenshot(`${artifacts}/quality-menu.png`);
      await app.keyboard.press('escape');
      await app.waitFor('480P', { state: 'gone' });
    }
    if (target === 'android') {
      await app.press('选集');
      await app.waitFor('关闭选集');
      await app.keyboard.press('escape');
      await app.waitFor('播放');
      await app.press('更多');
      await app.waitFor('播放设置');
      await app.keyboard.press('escape');
      await app.waitFor('播放');
      await app.press('前进 10 秒');
    } else {
      await app.hover('id:player-media-frame');
      await app.waitUntil(() => app.shows('id:player-timeline'), { timeout: 3000 });
      await app.hover('id:player-timeline');
      await app.keyboard.press('tab');
      // Seek through the semantic slider. Global shortcuts must not steal its arrows.
      // Initial click focuses the slider without relying on page-wide Tab order.
      await app.press('播放进度');
      await app.keyboard.press('home');
      await app.keyboard.press('right');
    }
    await app.wait(400);
    // macOS Video is not a queryable test node; the host trace verifies node identity.
    expect(app.enabled('播放进度')).toBe(true);
    expect(/^\d{2}:\d{2}\/00:12$/.test(displayedTime())).toBe(true);
    await app.press('下一集');
    await app.waitFor('红果 · 自制媒体验收 · 第 2 集');
    await app.waitUntil(() => app.enabled('播放进度'), { timeout: 15000 });
    expect(app.enabled('下一集')).toBe(false);
    await app.waitUntil(() => writes.some((write) => write.video_id === '457' && write.completed), {
      timeout: 20000,
    });
    await app.waitFor('本集已播完');
    const completed = writes.at(-1)!;
    expect(completed.completed).toBe(true);
    await app.wait(1200);
    expect(writes.at(-1)).toEqual(completed);
    await app.press('重新播放');
    await app.waitUntil(() => displayedTime().startsWith('00:01'), { timeout: 5000 });
    if (target === 'android' && !app.shows('暂停')) await app.keyboard.press('enter');
    await app.press('暂停');
    expect(writes.at(-1)?.completed).toBe(false);
    if (target === 'android') {
      await app.back();
      await app.wait(250);
      await app.back();
    } else await app.keyboard.press('escape');
    await app.waitFor('开始观看');
    await app.waitUntil(
      () => app.requests().filter((request) => request.url.endsWith('/play/release')).length === 2,
    );
    expect(writes.every((write) => ['456', '457'].includes(write.video_id))).toBe(true);
    console.log(
      'SYNTHETIC_MEDIA_VERIFIED',
      target,
      writes.length,
      'writes; completion, replay and two releases',
    );
  }, 60000);

  test('actual media: configured seek step drives desktop arrows and TV buttons', async () => {
    const { fixture } = createMediaFixture();
    const app = await open(entry, {
      ...(target === 'android' ? {} : { width: 1440, height: 1000 }),
      colorScheme: 'light',
      storage: {
        [SETTINGS_STORAGE_KEY]: JSON.stringify({ language: 'zh', seekStep: 5 }),
      },
      network: { '*': fixture, 'POST *': fixture },
    });
    const displayedTime = () =>
      app.texts().find((text) => /^\d{2}:\d{2}\s*\/\s*\d{2}:\d{2}$/.test(text)) ?? '';
    const seconds = () => {
      const match = /^(\d{2}):(\d{2})/.exec(displayedTime());
      return match ? Number(match[1]) * 60 + Number(match[2]) : Number.NaN;
    };
    const timeLabel = (value: number) =>
      `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
    if (target === 'android') await app.press('id:nav-search');
    await app.type('id:search-input', '自制');
    await app.submit('id:search-input');
    await app.press('id:drama-123');
    await app.waitFor('开始观看');
    await app.waitUntil(() => app.enabled('开始观看'));
    await app.press('开始观看');
    await app.waitUntil(() => app.enabled('播放进度'), { timeout: 15000 });
    await app.waitUntil(() => /^00:0[1-9]\s*\/\s*00:12$/.test(displayedTime()), {
      timeout: 15000,
    });
    if (target === 'android' && !app.shows('暂停')) await app.keyboard.press('enter');
    await app.press('暂停');
    const pausedAt = Math.floor(seconds());
    expect(pausedAt > 0 && pausedAt < 12).toBe(true);
    const forwarded = Math.min(12, pausedAt + 5);
    if (target === 'android') {
      await app.press('前进 5 秒');
      await app.waitUntil(() => displayedTime().startsWith(timeLabel(forwarded)));
      await app.press('后退 5 秒');
      await app.waitUntil(() => displayedTime().startsWith(timeLabel(Math.max(0, forwarded - 5))));
    } else {
      await app.hover('id:player-media-frame');
      await app.keyboard.press('right');
      await app.waitUntil(() => displayedTime().startsWith(timeLabel(forwarded)));
      await app.keyboard.press('left');
      await app.waitUntil(() => displayedTime().startsWith(timeLabel(Math.max(0, forwarded - 5))));
    }
    if (target === 'android') {
      await app.back();
      await app.wait(250);
      await app.back();
    } else await app.keyboard.press('escape');
    await app.waitFor('开始观看');
    await app.waitUntil(
      () => app.requests().filter((request) => request.url.endsWith('/play/release')).length === 1,
    );
    app.dispose();
  }, 30000);
}
