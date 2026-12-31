import { registerLibraryFavoritesTests } from './library-favorites';
import { registerFollowingTests } from './following';
import { registerReservationTests } from './reservations';
import { expect, type StubRequest, type StubResponse, test } from 'nsh/test';
import { open } from './open';
import { hostTests, type TestMode } from './host-tests';
import { registerFocusedRemovalTests, registerSearchFocusTests } from './focused-removal';
import { libraryDrama } from '../../core-client/src/index';
import { openAccount, openHistory } from './navigation';
import { registerBackgroundPlaybackTests } from './background-playback';
import { PLAYBACK_DIAGNOSTICS_STORAGE_KEY } from '../src/playback-diagnostics';

const drama = {
  series_id: '123',
  title: '重生之后',
  cover: '',
  intro: '重新开始的故事。',
  episode_count: 3,
  episodes: [
    { index: 1, video_id: '456', locked: false },
    { index: 2, video_id: '457', locked: false },
    { index: 3, video_id: '458', locked: true },
  ],
};
const ok = (data: unknown): StubResponse => ({ body: { ok: true, data } });
const libraryWrite = (request: StubRequest) =>
  request.method === 'POST'
  && ['/api/v1/library', '/api/v1/library/session', '/api/v1/library/operation'].includes(
    new URL(request.url).pathname,
  );
function fixture(request: StubRequest): StubResponse {
  const url = new URL(request.url);
  if (url.pathname === '/api/v1/providers') {
    return ok({
      providers: [
        {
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
        },
      ],
    });
  }
  if (url.pathname === '/api/v1/search/history') return ok({ items: [] });
  if (url.pathname === '/api/v1/search/suggestions') return ok({ items: [] });
  if (url.pathname === '/api/v1/search/discovery') return ok({ guesses: [], boards: [] });
  if (url.pathname === '/api/v1/library') return ok({ favorites: [], entries: [], owner_id: '' });
  if (url.pathname === '/api/v1/account') {
    return ok({ logged_in: false, sync: { state: 'local', pending: 0 }, qr_login_available: true });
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
      items: [drama],
      filters: [
        { type: 'category_dim_theme', options: [{ id: 'urban', label: '都市' }] },
        { type: 'sort', options: [{ id: 'online_time', label: '最新' }] },
      ],
      has_more: false,
      session_id: 'fixture',
      next_offset: 0,
    });
  }
  if (url.pathname === '/api/v1/series/detail') return ok(drama);
  if (
    url.pathname === '/api/v1/series/seasons'
    && request.method === 'GET'
    && [...url.searchParams.keys()].every((key) => ['series_id', 'provider_id'].includes(key))
    && (url.searchParams.get('provider_id') ?? 'hongguo') === 'hongguo'
    && [
      '123',
      '124',
      '125',
      ...Array.from({ length: 120 }, (_, i) => String(10000 + i)),
      ...Array.from({ length: 60 }, (_, i) => String(20000 + i)),
    ].includes(url.searchParams.get('series_id') ?? '')
  ) {
    return ok({ items: [] });
  }
  if (url.pathname === '/api/v1/play/info') {
    return ok({
      path: '/minireel-proxy/media/' + 'a'.repeat(64),
      vid: url.searchParams.get('vid'),
      video_codec: 'h264',
      quality: '720P',
      qualities: ['720P'],
    });
  }
  if (url.pathname === '/api/v1/play/release') return ok({ released: true });
  return { status: 404, body: { ok: false, error: 'Unknown fixture' } };
}

export function registerBrowsingTests(
  target: 'desktop' | 'tv' = 'desktop',
  entry = './App.tsx',
  preview = './Preview.tsx',
  mode: TestMode = 'all',
) {
  // The native entry owns the lifecycle, window and host-channel assertions; the shared run
  // reports them as skipped instead of failing on an API only the native host provides.
  const { native, shared } = hostTests(mode);
  if (target === 'desktop') registerBackgroundPlaybackTests(preview, mode);
  /**
   * The detail page's episode paging control by target: desktop keeps the compact range trigger,
   * TV lays the ranges on the row. A test that only waited for the trigger asserted a control the
   * TV page no longer draws, and would have passed while the page showed nothing paging at all.
   */
  const episodeRange = () => (target === 'tv' ? 'id:episode-range-0' : 'id:episode-range');
  if (target === 'tv') {
    shared('TV back returns from detail to the active browse source', async () => {
      const app = await open(entry, {
        width: 1920,
        height: 1080,
        platform: 'macos',
        network: { '*': fixture, 'POST *': fixture },
      });
      await app.press('id:nav-search');
      await app.type('id:search-input', '重生');
      await app.submit('id:search-input');
      await app.press('id:drama-123');
      await app.waitFor('开始观看');
      await app.back();
      await app.waitFor('id:search-input');
      app.dispose();
    });
  }
  registerLibraryFavoritesTests(target, entry, mode);
  registerFollowingTests(target, entry, mode);
  registerReservationTests(target, entry, mode);
  for (const [source, direct, title] of [
    ['id:home-hero-detail', false, '精选故事'],
    ['id:home-hero-watch', true, '精选故事'],
    ['id:home-continue-123', true, drama.title],
    [
      target === 'desktop' ? 'id:home-poster-125' : 'id:home-continue-123-detail',
      false,
      target === 'desktop' ? '推荐故事' : drama.title,
    ],
  ] as [string, boolean, string][]) {
    shared(`home source ${source} restores its exact action after returning`, async () => {
      const hero = { ...drama, series_id: '124', title: '精选故事' };
      const poster = { ...drama, series_id: '125', title: '推荐故事' };
      const network = (request: StubRequest) => {
        const url = new URL(request.url);
        if (url.pathname === '/api/v1/library') {
          return ok({
            owner_id: '',
            favorites: [],
            entries: [
              {
                drama: libraryDrama(drama),
                episode: 2,
                video_id: '457',
                position: 3,
                duration: 60,
                last_played_at: 1,
              },
            ],
          });
        }
        if (url.pathname === '/api/v1/category') {
          return ok({
            items: [hero, poster],
            filters: [],
            has_more: false,
            session_id: 'fixture',
            next_offset: 0,
          });
        }
        if (url.pathname === '/api/v1/series/detail') {
          return ok(
            [drama, hero, poster].find(
              (item) => item.series_id === url.searchParams.get('series_id'),
            ) ?? drama,
          );
        }
        return fixture(request);
      };
      const app = await open(entry, {
        width: target === 'tv' ? 1920 : 1440,
        height: target === 'tv' ? 1080 : 1000,
        platform: 'macos',
        clock: {},
        reducedMotion: true,
        network: { '*': network, 'POST *': network },
      });
      try {
        await app.waitFor(source);
        await app.press(source);
        if (direct) {
          await app.waitFor('id:player-video');
          await app.keyboard.press('escape');
          if (target === 'tv') await app.keyboard.press('escape');
          await app.waitFor(source);
        } else {
          await app.waitFor('id:detail-scroll');
          await app.press('id:detail-back');
          await app.waitFor(source);
        }
        await app.wait(100);
        await app.keyboard.press('enter');
        await app.waitFor(direct ? 'id:player-video' : 'id:detail-scroll');
        if (direct && source === 'id:home-continue-123') {
          await app.waitFor('红果 · 重生之后 · 第 2 集');
        }
        expect(
          app
            .texts()
            .some(
              (text) =>
                text === title
                || text.startsWith(`${title} · 第`)
                || text.startsWith(`红果 · ${title} · 第`),
            ),
        ).toBe(true);
        expect(app.shows('id:player-video')).toBe(direct);
      } finally {
        app.dispose();
      }
    });
  }

  shared('home continue falls back to detail when the saved episode is unavailable', async () => {
    const app = await open(entry, {
      width: target === 'tv' ? 1920 : 1440,
      height: target === 'tv' ? 1080 : 1000,
      platform: 'macos',
      reducedMotion: true,
      network: {
        'POST *': fixture,
        '*': (request) => {
          if (request.url.endsWith('/library')) {
            return ok({
              owner_id: '',
              favorites: [],
              entries: [
                {
                  drama: libraryDrama(drama),
                  episode: 2,
                  video_id: '9999',
                  position: 15,
                  last_played_at: 1,
                },
              ],
            });
          }
          return fixture(request);
        },
      },
    });
    try {
      await app.waitFor('id:home-continue-123');
      await app.press('id:home-continue-123');
      await app.waitFor('id:detail-scroll');
      await app.waitFor('原观看集已不可用，可选择其他已开放集数从头观看。');
      expect(app.shows('id:player-video')).toBe(false);
    } finally {
      app.dispose();
    }
  });
  native(
    'Escape cancels history confirmation before page navigation and preserves its source',
    async () => {
      const network = (request: StubRequest) => {
        if (new URL(request.url).pathname === '/api/v1/library') {
          return ok({
            owner_id: '',
            favorites: [],
            entries: [
              {
                drama: libraryDrama(drama),
                episode: 1,
                position: 3,
                duration: 60,
                last_played_at: 1,
              },
            ],
          });
        }
        return fixture(request);
      };
      const app = await open(entry, {
        width: 1440,
        height: 1000,
        platform: 'macos',
        clock: {},
        reducedMotion: true,
        network: { '*': network, 'POST *': network },
      });
      await openHistory(app, target);
      await app.waitFor('id:history-123');
      await app.waitUntil(() => app.enabled('id:history-manage'));
      await app.press('id:history-manage');
      await app.waitFor('id:history-remove-123');
      expect(app.enabled('id:history-remove-123')).toBe(true);
      for (const source of ['history-remove-123', 'history-clear']) {
        await app.press(`id:${source}`);
        await app.waitFor('id:history-confirm');
        await app.keyboard.press('escape');
        await app.waitFor('id:history-confirm', { state: 'gone' });
        expect(app.shows('id:history-page')).toBe(true);
        await app.wait(80);
        await app.keyboard.press('enter');
        await app.waitFor('id:history-confirm');
        await app.keyboard.press('escape');
        await app.waitFor('id:history-confirm', { state: 'gone' });
      }
      expect(app.requests().filter(libraryWrite)).toEqual([]);
      if (target === 'desktop') {
        await app.keyboard.press('escape');
        expect(app.shows('id:history-page')).toBe(false);
        expect(app.shows('id:home-scroll')).toBe(true);
      }
    },
  );

  shared('watch statistics reset and close return focus to their triggers', async () => {
    const today = new Date();
    const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${
      String(today.getDate()).padStart(2, '0')
    }`;
    const revision = 'a'.repeat(32);
    const empty = () => ({
      version: 1,
      since: day,
      reset_at_ms: 2,
      revision: 'b'.repeat(32),
      days: [],
    });
    const stats = (request: StubRequest): StubResponse => {
      const url = new URL(request.url);
      if (url.pathname === '/api/v1/account') {
        return ok({
          logged_in: false,
          owner_id: '',
          owner_epoch: 'guest-epoch',
          sync: { state: 'local', pending: 0 },
          qr_login_available: true,
        });
      }
      if (url.pathname === '/api/v1/watch-statistics') {
        return request.method === 'DELETE'
          ? ok(empty())
          : ok({
            version: 1,
            since: day,
            reset_at_ms: 1,
            revision,
            days: [
              {
                day,
                duration_ms: 60_000,
                content_types: [{ key: 'real', duration_ms: 60_000 }],
                genres: [],
              },
            ],
          });
      }
      return fixture(request);
    };
    const app = await open(entry, {
      width: 1440,
      height: 1000,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      network: { '*': stats, 'POST *': stats, 'DELETE *': stats },
    });
    await openHistory(app, target);
    await app.waitFor('id:history-page');
    await app.press('id:history-statistics');
    await app.waitFor('id:watch-statistics-panel');
    await app.waitFor('text:1 分钟');
    await app.waitFor('text:真人 · 1 分钟');
    await app.press('id:watch-statistics-reset');
    await app.waitFor('id:watch-statistics-reset-confirm');
    await app.press('id:watch-statistics-reset-confirm-cancel');
    await app.keyboard.press('enter');
    await app.waitFor('id:watch-statistics-reset-confirm');
    await app.press('id:watch-statistics-reset-confirm-cancel');
    await app.press('id:watch-statistics-reset');
    await app.waitFor('id:watch-statistics-reset-confirm');
    await app.press('id:watch-statistics-reset-confirm-confirm');
    await app.waitUntil(() =>
      app.texts().some((text) => text.includes('这个周期还没有观看统计。'))
    );
    await app.press('id:watch-statistics-close');
    await app.keyboard.press('enter');
    await app.waitFor('id:watch-statistics-panel');
    await app.press('id:watch-statistics-close');
    expect(app.requests().filter((request) => request.method === 'POST')).toEqual([]);
  });
  shared('statistics reset waits for active before restoring focus', async () => {
    const snapshot = {
      version: 1,
      since: '2026-12-24',
      reset_at_ms: 1,
      revision: 'a'.repeat(32),
      days: [],
    };
    const requests = async (request: StubRequest) => {
      const path = new URL(request.url).pathname;
      if (path === '/api/v1/account') {
        return ok({
          logged_in: false,
          owner_id: '',
          owner_epoch: 'guest-epoch',
          sync: { state: 'local', pending: 0 },
        });
      }
      if (path === '/api/v1/watch-statistics') {
        if (request.method === 'DELETE') await new Promise((resolve) => setTimeout(resolve, 300));
        return ok(snapshot);
      }
      return fixture(request);
    };
    const app = await open(entry, {
      width: 1440,
      height: 1000,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      network: { '*': requests, 'DELETE *': requests },
    });
    await openHistory(app, target);
    await app.press('id:history-statistics');
    await app.waitFor('id:watch-statistics-reset');
    await app.press('id:watch-statistics-reset');
    await app.press('id:watch-statistics-reset-confirm-confirm');
    await app.setLifecycle('inactive');
    await app.waitFor('id:watch-statistics-reset-confirm', { state: 'gone' });
    await app.setLifecycle('active');
    await app.wait(50);
    await app.keyboard.press('enter');
    await app.waitFor('id:watch-statistics-reset-confirm');
  });
  shared(
    'typed suggestions validate Unicode, debounce composition, cancel superseded/dismissed/inactive/disposed reads and retry',
    async () => {
      const app = await open(preview, {
        host: { params: { preview: 'suggestions-state' } },
        clock: {},
      });
      await app.press('验证输入');
      await app.waitFor('validation-passed');
      await app.press('开始组合');
      await app.press('聚焦建议');
      await app.wait(300);
      expect(app.texts().some((text) => text.includes('read-'))).toBe(false);
      await app.press('结束组合');
      await app.wait(160);
      expect(app.texts().some((text) => text.includes('read-'))).toBe(false);
      await app.wait(100);
      await app.waitUntil(() => app.texts().some((text) => text.includes('read-1-甲')));
      await app.press('输入乙');
      await app.waitUntil(() => app.texts().some((text) => text.includes('abort-1')));
      await app.press('完成旧建议');
      expect(app.shows('text:items:建议1')).toBe(false);
      await app.wait(260);
      await app.press('失败建议');
      await app.waitFor('suggestion-error');
      await app.press('重试建议');
      await app.wait(260);
      await app.press('完成当前建议');
      await app.waitFor('text:items:建议3');
      await app.press('关闭建议');
      await app.waitFor('text:open:false');
      await app.press('聚焦建议');
      await app.waitFor('text:open:true');
      await app.press('重试建议');
      await app.wait(260);
      await app.press('离开建议');
      await app.waitUntil(() => app.texts().some((text) => text.includes('abort-4')));
      await app.press('完成当前建议');
      await app.waitFor('text:open:false');
      expect(app.shows('text:items:建议4')).toBe(false);
      await app.press('返回建议');
      await app.press('聚焦建议');
      await app.wait(260);
      await app.press('移除建议');
      await app.waitUntil(() => app.texts().some((text) => text.includes('abort-5')));
      await app.press('完成当前建议');
      expect(app.shows('id:suggestions-owner')).toBe(false);
    },
  );
  native(
    'typed suggestion actions preserve exact actor/drama identity, return sources and full invalid keyword editing',
    async () => {
      const writes: string[] = [];
      const searchQueries: string[] = [];
      const typed = (request: StubRequest): StubResponse => {
        const url = new URL(request.url);
        if (request.method === 'POST') writes.push(request.body || '');
        if (url.pathname === '/api/v1/search') searchQueries.push(url.searchParams.get('q') || '');
        if (url.pathname === '/api/v1/search/suggestions') {
          return ok({
            items: [
              {
                kind: 'short_play_actor',
                key: 'not-an-id',
                name: '演员甲',
                actor_id: '9007199254740993',
              },
              { kind: 'short_play_name', key: 'wrong-series', name: '指定作品', drama },
              { kind: 'common_query', key: 'opaque', name: '词'.repeat(81) },
              { kind: 'short_play_actor', key: '123', name: '普通词' },
              { kind: 'short_play_name', key: 'other', name: '普通词' },
              { kind: 'common_query', key: 'third', name: '普通词' },
            ],
          });
        }
        if (url.pathname === '/api/v1/actors/works') {
          expect(url.searchParams.get('actor_id')).toBe('9007199254740993');
          return ok({
            actor: { id: '9007199254740993', name: '演员甲', description: '公开简介' },
            items: [drama, { ...drama, series_id: '124', title: '第二部作品' }],
          });
        }
        if (
          url.pathname === '/api/v1/series/detail' && url.searchParams.get('series_id') === '124'
        ) {
          return ok({ ...drama, series_id: '124', title: '第二部作品' });
        }
        return fixture(request);
      };
      const app = await open(entry, {
        width: 1180,
        height: 780,
        platform: 'macos',
        reducedMotion: true,
        clock: {},
        network: { '*': typed, 'POST *': typed },
      });
      await app.press('id:nav-search');
      await app.type('id:search-input', '演员');
      await app.waitFor('id:suggestion-actor:9007199254740993');
      await app.keyboard.press('down');
      await app.keyboard.press('enter');
      await app.waitFor('id:actor-works');
      await app.waitFor('id:drama-124');
      expect(app.shows('公开简介')).toBe(true);
      await app.press('id:drama-124');
      await app.waitFor(episodeRange());
      expect(app.shows('第二部作品')).toBe(true);
      await app.back();
      await app.waitFor('id:drama-124');
      await app.wait(100);
      await app.keyboard.press('enter');
      await app.waitFor(episodeRange());
      expect(app.shows('第二部作品')).toBe(true);
      await app.back();
      await app.waitFor('id:actor-works');
      await app.back();
      await app.waitFor('id:suggestion-actor:9007199254740993');
      await app.wait(100);
      await app.keyboard.press('down');
      await app.keyboard.press('enter');
      await app.waitFor(episodeRange());
      expect(app.shows('id:actor-works')).toBe(false);
      await app.back();
      await app.waitFor('id:suggestion-query:' + '词'.repeat(81));
      await app.press('id:suggestion-query:' + '词'.repeat(81));
      await app.waitFor('id:search-validation');
      expect(app.value('id:search-input')).toBe('词'.repeat(81));
      expect(searchQueries.length).toBe(0);
      expect(writes.length).toBe(0);
      await app.clear('id:search-input');
      await app.type('id:search-input', '已缩短');
      await app.submit('id:search-input');
      await app.waitFor('id:drama-123');
      expect(searchQueries).toEqual(['已缩短']);
      await app.clear('id:search-input');
      await app.type('id:search-input', '普通');
      await app.waitFor('id:suggestion-query:普通词');
      expect(app.count('id:suggestion-query:普通词')).toBe(1);
      await app.press('id:suggestion-query:普通词');
      await app.waitUntil(() => searchQueries.includes('普通词'));
      expect(searchQueries).toEqual(['已缩短', '普通词']);
      expect(writes.every((body) => JSON.parse(body).action === 'add')).toBe(true);
    },
  );
  // NSH 0.7.0 TV host keeps the suggestion popup open after Tab; the same
  // keyboard contract is covered by the desktop target until the host behavior settles.
  // The native entry owns this keyboard contract: the shared run skips it.
  shared(
    'visible inactive actor keeps its loaded identity without a refetch and background rereads on return',
    async () => {
      let actorReads = 0;
      const network = (request: StubRequest): StubResponse => {
        const url = new URL(request.url);
        if (url.pathname === '/api/v1/search/suggestions') {
          return ok({
            items: [{ kind: 'short_play_actor', key: 'opaque', name: '演员甲', actor_id: '42' }],
          });
        }
        if (url.pathname === '/api/v1/actors/works') {
          actorReads++;
          return ok({ actor: { id: '42', name: '演员甲' }, items: [] });
        }
        return fixture(request);
      };
      const app = await open(entry, {
        width: 1180,
        height: 780,
        platform: 'macos',
        clock: {},
        reducedMotion: true,
        network: { '*': network, 'POST *': network },
      });
      await app.press('id:nav-search');
      await app.type('id:search-input', '演员');
      await app.waitFor('id:suggestion-actor:42');
      await app.keyboard.press('down');
      await app.keyboard.press('enter');
      await app.waitFor('id:actor-works');
      expect(actorReads).toBe(1);
      await app.setLifecycle('inactive');
      await app.wait(120);
      await app.setLifecycle('active');
      await app.wait(120);
      expect(actorReads).toBe(1);
      expect(app.shows('id:actor-works')).toBe(true);
      await app.setLifecycle('background');
      await app.wait(120);
      await app.setLifecycle('active');
      await app.waitFor('id:actor-works');
      expect(actorReads).toBe(2);
    },
  );
  const suggestionNavigationTest = target === 'tv' || false ? test.skip : test;
  suggestionNavigationTest(
    'suggestion Escape, Tab, outside and first-row Up keep navigation and editing usable',
    async () => {
      const app = await open(entry, {
        width: 1180,
        height: 780,
        platform: 'macos',
        clock: {},
        network: {
          '*': (request) =>
            new URL(request.url).pathname === '/api/v1/search/suggestions'
              ? ok({ items: [{ kind: 'common_query', key: 'opaque', name: '建议查询' }] })
              : fixture(request),
        },
      });
      await app.press('id:nav-search');
      await app.type('id:search-input', '查');
      await app.waitFor('id:search-suggestions');
      await app.keyboard.press('down');
      await app.keyboard.press('up');
      await app.keyboard.press('x');
      expect(app.value('id:search-input')).toBe('查x');
      await app.keyboard.press('escape');
      expect(app.shows('id:search-suggestions')).toBe(false);
      // The rail keeps 找剧 as the destination's name; the page itself is 搜索, and its back entry
      // names 找剧 as where it came from. Address the rail entry by id so the crumb and the title
      // no longer have to share that word for this to pass.
      expect(app.shows('id:nav-discover')).toBe(true);
      await app.type('id:search-input', '新查');
      await app.waitFor('id:search-suggestions');
      await app.keyboard.press('tab');
      expect(app.shows('id:search-suggestions')).toBe(false);
      // Tab moved the caret off the field, so the commit is addressed to the field itself rather
      // than to whatever holds focus now.
      await app.submit('id:search-input');
      await app.waitFor('id:drama-123');
      await app.type('id:search-input', '再查');
      await app.waitFor('id:search-suggestions');
      await openHistory(app, target);
      expect(app.shows('id:search-suggestions')).toBe(false);
    },
  );
  native(
    'suggestion retry is reachable by Down/Enter, background cancels reads and actor states retry without writes',
    async () => {
      let suggestionReads = 0;
      let actorReads = 0;
      const writes: string[] = [];
      const network = (request: StubRequest): StubResponse => {
        const url = new URL(request.url);
        if (request.method === 'POST') writes.push(url.pathname);
        if (url.pathname === '/api/v1/search/suggestions') {
          suggestionReads++;
          if (suggestionReads === 1) return { status: 503, body: { ok: false, error: '合成失败' } };
          return {
            ...ok({
              items: [{ kind: 'short_play_actor', key: 'opaque', name: '演员乙', actor_id: '42' }],
            }),
            delay: suggestionReads === 2 ? 500 : 100,
          };
        }
        if (url.pathname === '/api/v1/actors/works') {
          actorReads++;
          if (actorReads === 1) {
            return { status: 503, body: { ok: false, error: '合成作品失败' }, delay: 200 };
          }
          return {
            ...ok({ actor: { id: '42', name: '演员乙' }, items: [] }),
            delay: actorReads === 3 ? 500 : 50,
          };
        }
        return fixture(request);
      };
      const app = await open(entry, {
        width: 1180,
        height: 780,
        platform: 'macos',
        clock: {},
        reducedMotion: true,
        network: { '*': network, 'POST *': network },
      });
      await app.press('id:nav-search');
      await app.type('id:search-input', '演员');
      await app.waitFor('建议未能加载');
      await app.keyboard.press('down');
      await app.keyboard.press('enter');
      await app.waitFor('正在加载建议…');
      // Loading renders before the host dispatches the intercepted HTTP request.
      await app.waitUntil(() => suggestionReads === 2);
      expect(suggestionReads).toBe(2);
      await app.setLifecycle('background');
      await app.wait(600);
      expect(app.shows('id:search-suggestions')).toBe(false);
      await app.setLifecycle('active');
      expect(app.shows('id:search-suggestions')).toBe(false);
      await app.type('id:search-input', '乙');
      await app.waitFor('id:suggestion-actor:42');
      await app.press('id:suggestion-actor:42');
      await app.waitFor('id:actor-loading');
      await app.waitFor('作品未能加载');
      await app.press('重试');
      await app.waitFor('id:actor-empty');
      expect(actorReads).toBe(2);
      await app.back();
      await app.waitFor('id:suggestion-actor:42');
      await app.press('id:suggestion-actor:42');
      await app.waitFor('id:actor-loading');
      await app.back();
      await app.wait(600);
      expect(app.shows('id:actor-works')).toBe(false);
      expect(app.shows('id:actor-empty')).toBe(false);
      expect(writes).toEqual([]);
    },
  );
  shared(
    'visible inactive keeps pending suggestions and shows them when the read completes',
    async () => {
      let reads = 0;
      const app = await open(entry, {
        width: 1180,
        height: 780,
        platform: 'macos',
        clock: {},
        network: {
          '*': (request) =>
            new URL(request.url).pathname === '/api/v1/search/suggestions'
              ? {
                ...ok({ items: [{ kind: 'common_query', key: 'opaque', name: '建议查询' }] }),
                delay: ++reads === 1 ? 500 : 50,
              }
              : fixture(request),
        },
      });
      await app.press('id:nav-search');
      await app.type('id:search-input', '查');
      await app.waitUntil(() => reads === 1);
      await app.setLifecycle('inactive');
      await app.wait(600);
      expect(app.shows('id:search-suggestions')).toBe(true);
      expect(app.texts().some((text) => text.includes('建议查询'))).toBe(true);
      await app.setLifecycle('active');
      expect(app.shows('id:search-suggestions')).toBe(true);
    },
  );
  shared(
    'newer pointer, keyboard or host focus intent cancels returns and subscriptions dispose',
    async () => {
      const app = await open(preview, { host: { params: { preview: 'return-focus' } }, clock: {} });
      await app.press('打开来源');
      await app.press('返回后用户移动');
      await app.wait(120);
      await app.waitFor('text:returns:0');
      await app.press('宿主输入焦点');
      await app.waitFor('text:host-focus:search-input');
      await app.press('宿主焦点意图');
      expect(app.shows('text:host-focus:search-input')).toBe(true);
      await app.press('打开来源');
      await app.press('返回后遥控移动');
      await app.wait(120);
      await app.waitFor('text:returns:0');
      await app.press('打开来源');
      await app.press('正常返回来源');
      await app.waitFor('text:returns:1');
      await app.press('移除焦点所有者');
      await app.waitFor('text:focus-subscriptions:0');
    },
  );
  shared(
    'card controls preserve one Tab stop, arrow/home/end movement, exact ref focus and disposal',
    async () => {
      const app = await open(preview, {
        host: { params: { preview: 'card-controls' } },
        platform: 'macos',
        width: 1180,
        height: 780,
        network: {},
      });
      await app.keyboard.press('tab');
      await app.keyboard.press('tab');
      await app.keyboard.press('right');
      await app.keyboard.press('enter');
      await app.waitFor('text:events:2');
      await app.keyboard.press('end');
      await app.keyboard.press('space');
      await app.waitFor('text:events:2,3');
      await app.keyboard.press('home');
      await app.keyboard.press('enter');
      await app.waitFor('text:events:2,3,1');
      await app.keyboard.press('left');
      await app.keyboard.press('tab');
      await app.keyboard.press('home');
      await app.keyboard.press('enter');
      await app.waitFor('text:events:2,3,1,after');
      await app.press('聚焦第二张');
      await app.keyboard.press('enter');
      await app.waitFor('text:events:2,3,1,after,2');
      await app.press('移除第二张');
      await app.press('聚焦第三张');
      await app.keyboard.press('right');
      await app.keyboard.press('enter');
      await app.waitFor('text:events:2,3,1,after,2,1');
      await app.press('移除卡片组');
      await app.keyboard.press('right');
      await app.keyboard.press('enter');
      await app.waitFor('text:events:2,3,1,after,2,1,after');
    },
  );
  shared(
    'source controls skip disabled commands and restore reordered or shortened filter identities',
    async () => {
      const app = await open(preview, {
        host: { params: { preview: 'source-controls' } },
        platform: 'macos',
        width: 1180,
        height: 780,
        network: {},
      });
      await app.press('聚焦命令C');
      await app.keyboard.press('left');
      await app.keyboard.press('enter');
      await app.waitFor('text:event:a');
      await app.press('聚焦命令C');
      await app.keyboard.press('enter');
      await app.waitFor('text:event:c');
      await app.keyboard.press('ctrl+d');
      await app.waitFor('text:event:disabled');
      await app.keyboard.press('enter');
      await app.waitFor('text:event:a');
      await app.press('id:source-topic-b');
      await app.press('重排题材');
      await app.press('恢复题材来源');
      await app.keyboard.press('left');
      await app.keyboard.press('enter');
      await app.waitFor('text:event:a');
      await app.keyboard.press('home');
      await app.keyboard.press('enter');
      await app.waitFor('text:event:c');
      await app.keyboard.press('end');
      await app.keyboard.press('enter');
      await app.waitFor('text:event:b');
      await app.press('收缩题材');
      await app.press('恢复题材来源');
      await app.keyboard.press('right');
      await app.keyboard.press('enter');
      await app.waitFor('text:event:a');
    },
  );
  registerFocusedRemovalTests(preview, undefined, mode);
  registerSearchFocusTests(preview, mode);
  shared(
    'discovery cancels inactive and disposed reads, ignores stale completion and retries honest empty/errors',
    async () => {
      const app = await open(preview, { host: { params: { preview: 'discovery-state' } } });
      expect(app.texts().some((text) => text.includes('read-'))).toBe(false);
      await app.press('进入发现');
      await app.waitFor('read-1');
      await app.press('离开发现');
      await app.waitUntil(() => app.texts().some((text) => text.includes('abort-1')));
      await app.press('完成旧发现');
      expect(app.shows('text:data:建议1')).toBe(false);
      await app.press('进入发现');
      await app.waitUntil(() => app.texts().some((text) => text.includes('read-2')));
      await app.press('完成最新发现');
      await app.waitFor('text:data:建议2');
      await app.press('刷新发现');
      await app.waitFor('text:state:refreshing');
      expect(app.shows('text:data:建议2')).toBe(true);
      await app.press('失败发现');
      await app.waitFor('discovery-error');
      expect(app.shows('text:data:建议2')).toBe(true);
      await app.press('刷新发现');
      await app.press('空发现');
      await app.waitFor('text:state:ready');
      await app.waitFor('text:data:');
      await app.waitFor('no-discovery-error');
      await app.press('刷新发现');
      await app.press('提交关键词');
      await app.waitUntil(() => app.texts().some((text) => text.includes('abort-5')));
      await app.press('完成最新发现');
      expect(app.shows('text:data:建议5')).toBe(false);
      await app.press('清除关键词');
      await app.waitUntil(() => app.texts().some((text) => text.includes('read-6')));
      await app.press('移除发现');
      await app.waitUntil(() => app.texts().some((text) => text.includes('abort-6')));
      await app.press('完成最新发现');
      expect(app.shows('id:discovery-owner')).toBe(false);
    },
  );

  shared(
    'public discovery retries failures, keeps keyword identities nonplayable and returns to exact cards',
    async () => {
      let attempt = 0;
      const keywords: string[] = [];
      const discoveryRequest = (request: StubRequest): StubResponse => {
        const url = new URL(request.url);
        if (url.pathname === '/api/v1/search/discovery') {
          expect(url.search).toBe('');
          expect(request.method).toBe('GET');
          if (++attempt === 1) {
            return { status: 503, body: { ok: false, error: '合成发现失败' }, delay: 80 };
          }
          return {
            ...ok({
              guesses: [
                { series_id: '', title: '都市逆袭', query: '都市逆袭', cover: '', intro: '' },
                { ...drama, title: '都市逆袭' },
                { ...drama, series_id: '125', title: '都市逆袭' },
              ],
              boards: [
                { id: 'short', items: [drama] },
                {
                  id: 'comic',
                  items: [
                    { ...drama, content_type: '1004' },
                    { ...drama, series_id: '124', content_type: '1' },
                  ],
                },
              ],
            }),
            delay: attempt >= 4 ? 200 : 0,
          };
        }
        if (url.pathname === '/api/v1/search/history') {
          if (request.method === 'POST') {
            const body = JSON.parse(request.body || '{}') as { action?: string; query?: string };
            if (body.query) keywords.unshift(body.query);
          }
          return ok({ items: keywords });
        }
        if (url.pathname === '/api/v1/search') {
          return ok({
            provider_id: 'hongguo',
            items: [{ ...drama, content_type: '1004' }],
            has_more: false,
            next_offset: 0,
            source: 'app',
          });
        }
        return fixture(request);
      };
      const app = await open(entry, {
        platform: 'macos',
        width: target === 'tv' ? 1920 : 1180,
        height: target === 'tv' ? 1080 : 780,
        clock: {},
        reducedMotion: true,
        network: { '*': discoveryRequest, 'POST *': discoveryRequest },
      });
      await app.press('id:nav-search');
      await app.waitFor('热门内容未能加载');
      await app.press('重试');
      await app.waitFor('id:drama-123');
      expect(app.count('id:drama-123')).toBe(1);
      expect(app.count('id:discovery-query-都市逆袭')).toBe(1);
      expect(app.shows('漫剧 · 3 集')).toBe(true);
      expect(app.shows('id:drama-')).toBe(false);
      await app.press('id:discovery-query-都市逆袭');
      await app.waitUntil(() => app.requests().some((r) => r.url.includes('/search?q=')));
      expect(app.value('id:search-input')).toBe('都市逆袭');
      await app.waitFor('id:clear-query');
      await app.waitFor('id:drama-123');
      expect(app.shows('漫剧 · 3 集')).toBe(false);
      await app.press('id:clear-query');
      await app.waitFor('id:recent-search-都市逆袭');
      await app.waitFor('id:drama-123');
      await app.press('id:drama-123');
      await app.waitFor(episodeRange());
      await app.back();
      await app.waitFor('id:drama-123');
      await app.clock!.runFor(70);
      await app.keyboard.press('enter');
      await app.waitFor(episodeRange());
      expect(
        app.requests().filter((r) => r.method === 'POST' && !r.url.includes('/search/history'))
          .length,
      ).toBe(0);
    },
  );
  shared('empty public discovery retains manual search and recent-search controls', async () => {
    const app = await open(entry, {
      width: target === 'tv' ? 1920 : 1180,
      height: target === 'tv' ? 1080 : 780,
      network: { '*': fixture },
    });
    await app.press('id:nav-search');
    await app.waitFor('暂时没有推荐内容');
    expect(app.shows('id:search-provider-all')).toBe(false);
    expect(app.shows('id:drama-123')).toBe(false);
    await app.type('id:search-input', '手动查询');
    await app.submit('id:search-input');
    await app.waitFor('id:drama-123');
    expect(app.shows('暂时没有推荐内容')).toBe(false);
  });

  shared(
    'recent keyword loads cannot overwrite a committed mutation and failed clear retries its exact intent',
    async () => {
      const app = await open(preview, { host: { params: { preview: 'recent-search' } } });
      await app.press('进入发现');
      await app.waitFor('read');
      await app.press('替换关键词宿主');
      await app.press('查询一');
      await app.waitUntil(() => app.texts().some((s) => s.includes('add-查询一')));
      await app.press('完成写入');
      await app.waitFor('text:items:查询一,原关键词');
      await app.press('完成读取');
      expect(app.shows('text:items:查询一,原关键词')).toBe(true);
      await app.press('清空关键词');
      await app.waitFor('text:pending:true');
      await app.press('失败写入');
      await app.waitUntil(() => app.texts().some((s) => s.includes('搜索记录未清空')));
      expect(app.shows('text:items:查询一,原关键词')).toBe(true);
      await app.press('重试关键词');
      await app.waitFor('text:pending:true');
      await app.press('完成写入');
      await app.waitFor('text:items:');
      await app.waitFor('text:pending:false');
      expect(app.texts().some((s) => s.includes('foreign'))).toBe(false);
    },
  );

  shared('a committed keyword remains visible when a later queued save fails', async () => {
    const app = await open(preview, { host: { params: { preview: 'recent-search' } } });
    await app.press('查询一');
    await app.waitUntil(() => app.texts().some((s) => s.includes('add-查询一')));
    await app.press('查询二');
    await app.press('完成写入');
    await app.waitFor('text:items:查询一,原关键词');
    await app.waitUntil(() => app.texts().some((s) => s.includes('add-查询二')));
    await app.press('失败写入');
    await app.waitFor('text:pending:false');
    expect(app.shows('text:items:查询一,原关键词')).toBe(true);
    await app.press('重试关键词');
    await app.press('完成写入');
    await app.waitFor('text:items:查询二,查询一,原关键词');
  });

  shared(
    'keyword writes preserve invocation order and shutdown drains committed work after removal',
    async () => {
      const app = await open(preview, { host: { params: { preview: 'recent-search' } } });
      await app.press('查询一');
      await app.waitUntil(() => app.texts().some((s) => s.includes('add-查询一')));
      await app.press('查询二');
      await app.press('清空关键词');
      expect(app.texts().some((s) => s.includes('add-查询二'))).toBe(false);
      await app.press('排空关键词');
      await app.press('移除关键词');
      await app.press('完成写入');
      await app.waitUntil(() => app.texts().some((s) => s.includes('add-查询二')));
      await app.press('完成写入');
      await app.waitUntil(() => app.texts().some((s) => s.endsWith('|clear')));
      await app.press('完成写入');
      await app.waitUntil(() => app.texts().some((s) => s.endsWith('|drained')));
      expect(app.shows('id:recent-owner')).toBe(false);
      expect(app.texts().some((s) => s.includes('foreign'))).toBe(false);
    },
  );

  native(
    'recent keywords execute search, clear-query retains them and failed clearing stays recoverable',
    async () => {
      let keywords = ['古装'];
      let clearAttempts = 0;
      const keywordRequest = (request: StubRequest): StubResponse => {
        const url = new URL(request.url);
        if (url.pathname === '/api/v1/search/history') {
          if (request.method === 'POST') {
            const action = JSON.parse(request.body || '{}');
            if (action.action === 'clear') {
              if (++clearAttempts === 1) {
                return { status: 503, body: { ok: false, error: '合成清空失败' } };
              }
              keywords = [];
            } else {
              keywords = [action.query, ...keywords.filter((s) => s !== action.query)].slice(0, 10);
            }
          }
          return ok({ items: keywords });
        }
        if (url.pathname === '/api/v1/search/discovery') {
          return ok({
            guesses: [{ series_id: '', title: '古装', query: '古装', cover: '', intro: '' }],
            boards: [],
          });
        }
        return fixture(request);
      };
      const app = await open(entry, {
        width: 1180,
        height: 780,
        network: {
          '*': keywordRequest,
          'POST *': keywordRequest,
        },
      });
      await app.press('id:nav-search');
      await app.waitFor('id:recent-search-古装');
      expect(app.shows('id:discovery-query-古装')).toBe(false);
      await app.press('id:recent-search-古装');
      await app.waitFor('id:drama-123');
      expect(app.value('id:search-input')).toBe('古装');
      await app.press('id:clear-query');
      await app.waitFor('id:recent-search-古装');
      expect(app.shows('id:drama-123')).toBe(false);
      await app.press('id:clear-recent-searches');
      // Clearing search history is destructive: the dialog names the scope before it commits.
      await app.waitFor('清空搜索记录？');
      // The trigger and the dialog's confirm share the verb; the dialog's own commit is second.
      await app.press('id:clear-recent-confirm-confirm');
      await app.waitFor('搜索记录未清空：服务暂时不可用，请稍后重试');
      expect(app.shows('id:recent-search-古装')).toBe(true);
      // A failed clear keeps the dialog open by design; leave it before the page's retry, which the
      // dialog's scrim covers until the dismissal commits.
      await app.press('id:clear-recent-confirm-cancel');
      await app.waitFor('id:clear-recent-confirm', { state: 'gone' });
      await app.press('重试清空');
      await app.waitFor('暂无搜索记录');
      expect(app.shows('id:clear-recent-searches')).toBe(false);
      await app.waitFor('id:discovery-query-古装');
      app.dispose();
    },
  );

  shared('clearing recent searches restores matching public discovery guesses', async () => {
    let keywords = ['古装'];
    const request = (request: StubRequest): StubResponse => {
      const url = new URL(request.url);
      if (url.pathname === '/api/v1/search/history') {
        if (request.method === 'POST') keywords = [];
        return ok({ items: keywords });
      }
      if (url.pathname === '/api/v1/search/discovery') {
        return ok({
          guesses: [{ series_id: '', title: '古装', query: '古装', cover: '', intro: '' }],
          boards: [{ id: 'short', items: [drama] }],
        });
      }
      return fixture(request);
    };
    const app = await open(entry, {
      width: target === 'tv' ? 1920 : 1180,
      height: target === 'tv' ? 1080 : 780,
      network: { '*': request, 'POST *': request },
    });
    await app.press('id:nav-search');
    await app.waitFor('id:recent-search-古装');
    expect(app.shows('id:discovery-query-古装')).toBe(false);
    await app.press('id:clear-recent-searches');
    await app.press('id:clear-recent-confirm-confirm');
    await app.waitFor('暂无搜索记录');
    await app.waitFor('id:discovery-query-古装');
    app.dispose();
  });

  shared(
    'search continuation retains results on failure, retries the same cursor and deduplicates appended identities',
    async () => {
      let pages = 0;
      const second = { ...drama, series_id: '124', title: '第二批故事' };
      const app = await open(entry, {
        width: 1180,
        height: 780,
        network: {
          'POST *': fixture,
          '*': (request) => {
            const url = new URL(request.url);
            if (url.pathname === '/api/v1/search') {
              if (!url.searchParams.has('cursor')) {
                return ok({
                  provider_id: 'hongguo',
                  items: [drama],
                  has_more: true,
                  next_offset: 6,
                  source: 'app',
                  cursor: 'synthetic-first',
                });
              }
              pages++;
              expect(url.searchParams.get('cursor')).toBe('synthetic-first');
              expect(url.searchParams.get('source')).toBe('app');
              expect(url.searchParams.get('q')).toBe('重生');
              if (pages === 1) return { status: 503, body: { ok: false, error: '合成分页失败' } };
              return ok({
                provider_id: 'hongguo',
                items: [drama, second, second],
                has_more: false,
                next_offset: 26,
                source: 'app',
              });
            }
            if (url.pathname === '/api/v1/series/detail') {
              return ok(url.searchParams.get('series_id') === '124' ? second : drama);
            }
            return fixture(request);
          },
        },
      });
      if (target === 'tv') await app.press('id:nav-search');
      await app.type('id:search-input', '重生');
      await app.submit('id:search-input');
      await app.waitFor('id:drama-123');
      await app.press('id:search-more');
      await app.waitFor('加载失败：服务暂时不可用，请稍后重试');
      expect(app.shows('id:drama-123')).toBe(true);
      // The failure is stated beside the action that retries the same cursor: the button itself
      // says 重试加载更多, and no second retry entry sits above it.
      await app.waitFor('重试加载更多');
      await app.press('id:search-more');
      await app.waitFor('id:drama-124');
      expect(pages).toBe(2);
      expect(app.count('id:drama-123')).toBe(1);
      expect(app.count('id:drama-124')).toBe(1);
      expect(app.shows('id:search-more')).toBe(false);
      await app.press('id:drama-124');
      await app.waitFor('开始观看');
      await app.back();
      await app.waitFor('id:drama-124');
      expect(app.count('id:drama-124')).toBe(1);
      expect(pages).toBe(2);
    },
  );

  shared('nonadvancing continuation fails visibly without consuming the current page', async () => {
    let pages = 0;
    const app = await open(entry, {
      width: 1180,
      height: 780,
      network: {
        'POST *': fixture,
        '*': (request) => {
          if (request.url.includes('/search?')) {
            const more = new URL(request.url).searchParams.has('cursor');
            if (more) pages++;
            return ok({
              provider_id: 'hongguo',
              items: [drama],
              has_more: true,
              next_offset: 6,
              source: 'app',
              cursor: 'synthetic-stuck',
            });
          }
          return fixture(request);
        },
      },
    });
    if (target === 'tv') await app.press('id:nav-search');
    await app.type('id:search-input', '重生');
    await app.submit('id:search-input');
    await app.waitFor('id:search-more');
    await app.press('id:search-more');
    await app.waitFor('加载失败：搜索分页数据无效，请重试');
    expect(app.shows('id:drama-123')).toBe(true);
    expect(pages).toBe(1);
    await app.waitFor('重试加载更多');
    await app.press('id:search-more');
    await app.waitFor('加载失败：搜索分页数据无效，请重试');
    expect(pages).toBe(2);
  });

  shared('duplicate-only continuation ends instead of leaving a dead action', async () => {
    let pages = 0;
    const app = await open(entry, {
      width: 1180,
      height: 780,
      network: {
        'POST *': fixture,
        '*': (request) => {
          if (request.url.includes('/search?')) {
            if (new URL(request.url).searchParams.has('cursor')) {
              pages++;
              return ok({
                provider_id: 'hongguo',
                items: [drama],
                has_more: true,
                next_offset: 26,
                source: 'app',
                cursor: 'synthetic-next-page',
              });
            }
            return ok({
              provider_id: 'hongguo',
              items: [drama],
              has_more: true,
              next_offset: 6,
              source: 'app',
              cursor: 'synthetic-first',
            });
          }
          return fixture(request);
        },
      },
    });
    if (target === 'tv') await app.press('id:nav-search');
    await app.type('id:search-input', '重生');
    await app.submit('id:search-input');
    await app.waitFor('id:search-more');
    await app.press('id:search-more');
    await app.waitFor('id:search-more', { state: 'gone' });
    expect(pages).toBe(1);
    expect(app.count('id:drama-123')).toBe(1);
    app.dispose();
  });

  shared(
    'query, refresh and disposal cancel owned continuation even when its transport ignores abort',
    async () => {
      for (const action of ['搜索新查询', '刷新查询', '移除查询']) {
        const app = await open(preview, { host: { params: { preview: 'search-state' } } });
        await app.press('搜索旧查询');
        await app.waitFor('100');
        await app.press('替换宿主');
        await app.press('追加两次');
        await app.waitFor('request-旧查询-first|request-旧查询-synthetic-next');
        await app.press(action);
        await app.waitUntil(() => app.texts().some((text) => text.includes('cancelled')));
        await app.press('完成旧页');
        if (action === '搜索新查询') await app.waitFor('200');
        if (action === '刷新查询') await app.waitFor('100');
        if (action === '移除查询') expect(app.shows('id:search-state')).toBe(false);
        expect(app.texts().includes('100,999')).toBe(false);
        expect(app.texts().some((text) => text.includes('foreign'))).toBe(false);
        app.dispose();
      }
    },
  );

  native(
    'recycled result identity and scroll position survive details and primary navigation',
    async () => {
      const items = Array.from({ length: 120 }, (_, i) => ({
        ...drama,
        series_id: String(10000 + i),
        title: `回收列表短剧 ${i + 1}`,
        cover: 'http://127.0.0.1:1/missing',
      }));
      const app = await open(entry, {
        width: 1180,
        height: 780,
        clock: {},
        network: {
          'POST *': fixture,
          '*': (request) => {
            if (request.url.includes('/search?')) {
              return ok({
                provider_id: 'hongguo',
                items,
                has_more: false,
                next_offset: 0,
                source: 'app',
              });
            }
            if (request.url.includes('/series/detail')) {
              return ok(
                items.find(
                  (item) => item.series_id === new URL(request.url).searchParams.get('series_id'),
                ),
              );
            }
            return fixture(request);
          },
        },
      });
      if (target === 'tv') await app.press('id:nav-search');
      await app.type('id:search-input', '长列表');
      await app.submit('id:search-input');
      await app.waitFor('id:drama-10000');
      // Scroll until the last item is on screen rather than a fixed distance: the desktop grid's
      // column count follows the shared page geometry, so a hard-coded offset stops short whenever
      // that geometry changes (it went from four columns to five, halving the row count).
      for (let attempt = 0; attempt < 8 && !app.shows('id:drama-10119'); attempt++) {
        await app.scroll('id:results', target === 'tv' ? 30000 : 4000);
        await app.wait(120);
      }
      await app.waitFor('id:drama-10119');
      await app.press('id:drama-10119');
      await app.waitFor('回收列表短剧 120');
      await app.waitFor('开始观看');
      expect(app.shows('id:drama-10119')).toBe(false);
      await app.back();
      expect(app.shows('id:drama-10119')).toBe(true);
      await app.press('id:nav-home');
      await app.press('id:nav-search');
      expect(app.shows('id:drama-10119')).toBe(true);
      expect(app.count('id:drama-10119')).toBe(1);
      expect(app.requests().filter((r) => r.url.includes('/search?')).length).toBe(1);
    },
    90_000,
  );

  native(
    'history recycling restores its source and reading position without progress writes',
    async () => {
      const entries = Array.from({ length: 60 }, (_, i) => ({
        drama: { ...drama, series_id: String(20000 + i), title: `历史短剧 ${i + 1}` },
        episode: 2,
        video_id: '457',
        position: 15,
        last_played_at: 1000 - i,
      }));
      const app = await open(entry, {
        width: 1180,
        height: 780,
        clock: {},
        network: {
          'POST *': fixture,
          '*': (request) => {
            if (request.url.endsWith('/library')) {
              return ok({
                entries: entries.map((entry) => ({ ...entry, drama: libraryDrama(entry.drama) })),
                favorites: [],
                owner_id: '',
              });
            }
            if (request.url.includes('/series/detail')) {
              return ok(
                entries.find(
                  (entry) =>
                    entry.drama.series_id === new URL(request.url).searchParams.get('series_id'),
                )?.drama,
              );
            }
            return fixture(request);
          },
        },
      });
      await openHistory(app, target);
      await app.waitFor('id:history-20000');
      await app.scroll('id:history-list', 18000);
      await app.waitFor('id:history-20059');
      await app.press('id:history-20059');
      await app.waitFor('继续第 2 集');
      await app.back();
      await app.waitFor('id:history-20059');
      await app.press('id:nav-home');
      await openHistory(app, target);
      await app.waitFor('id:history-20059');
      expect(app.count('id:history-20059')).toBe(1);
      expect(app.requests().filter((request) => request.method === 'POST').length).toBe(0);
    },
    90_000,
  );

  shared(
    'home and history share recent ordering; completed and locked records stay explicit',
    async () => {
      const older = { ...drama, series_id: '124', title: '较早的故事' };
      const app = await open(entry, {
        width: 1180,
        height: 780,
        network: {
          'POST *': fixture,
          '*': (request) => {
            if (request.url.endsWith('/library')) {
              return ok({
                owner_id: '',
                favorites: [],
                entries: [
                  {
                    drama: libraryDrama(older),
                    episode: 1,
                    video_id: '456',
                    position: 9,
                    last_played_at: 100,
                  },
                  {
                    drama: libraryDrama(drama),
                    episode: 3,
                    video_id: '458',
                    position: 60,
                    completed: true,
                    last_played_at: 200,
                  },
                ],
              });
            }
            return fixture(request);
          },
        },
      });
      await app.waitFor(target === 'tv' ? '选集与详情' : '继续第 3 集');
      await openHistory(app, target);
      await app.waitFor('第 1 集 · 看到 00:09');
      const texts = app.texts();
      expect(texts.indexOf('重生之后') >= 0).toBe(true);
      expect(texts.indexOf('重生之后') < texts.indexOf('较早的故事')).toBe(true);
      expect(app.shows('第 3 集 · 本集已看完')).toBe(true);
      expect(app.shows('第 1 集 · 看到 00:09')).toBe(true);
      expect(app.shows('第 3 集 · 看到 01:00')).toBe(false);
      // TV dropped the page heading, so the tab row is what names the view: the history tab is
      // selected and the home greeting is nowhere. Desktop keeps the `page` heading, and its tab
      // says the same thing.
      if (target === 'tv') expect(app.shows('id:library-tabs-history')).toBe(true);
      else expect(app.shows('role:header[观看记录]')).toBe(true);
      expect(app.shows('role:header[首页]')).toBe(false);
      await app.press('id:history-123');
      await app.waitFor('原观看集已不可用，可选择其他已开放集数从头观看。');
      await app.press('从第 1 集开始');
      await app.waitFor('红果 · 重生之后 · 第 1 集');
      expect(
        app
          .requests()
          .filter((r) => r.url.includes('/play/info'))
          .every((r) => r.url.includes('vid=456')),
      ).toBe(true);
      expect(app.requests().some((r) => r.method === 'POST')).toBe(false);
    },
  );

  shared('refresh failure keeps usable snapshots; empty query stays local', async () => {
    let failSearch = false;
    let failLibrary = false;
    const app = await open(entry, {
      width: 1180,
      height: 780,
      network: {
        'POST *': fixture,
        '*': (request) => {
          if (request.url.includes('/search?') && failSearch) {
            return { status: 502, body: { ok: false, error: '目录离线' } };
          }
          if (request.url.endsWith('/library')) {
            return failLibrary
              ? { status: 502, body: { ok: false, error: '记录离线' } }
              : ok({
                owner_id: '',
                favorites: [],
                entries: [
                  {
                    drama: libraryDrama(drama),
                    episode: 2,
                    video_id: '457',
                    position: 15,
                    last_played_at: 123,
                  },
                ],
              });
          }
          return fixture(request);
        },
      },
    });
    await app.waitFor(target === 'tv' ? '选集与详情' : '继续第 2 集');
    if (target === 'tv') await app.press('id:nav-search');
    await app.type('id:search-input', '   ');
    // Whitespace is not a commitment. There is no submit button to inspect any more, so the
    // assertion is the behaviour: the return key does not turn blanks into a request.
    await app.submit('id:search-input');
    expect(app.requests().some((r) => r.url.includes('/search?'))).toBe(false);
    await app.clear('id:search-input');
    await app.type('id:search-input', ' 重生 ');
    await app.submit('id:search-input');
    await app.waitFor('id:drama-123');
    expect(
      app
        .requests()
        .find((r) => r.url.includes('/search?'))
        ?.url.includes('q=%E9%87%8D%E7%94%9F'),
    ).toBe(true);
    failSearch = true;
    await app.submit('id:search-input');
    await app.waitFor('搜索失败：服务暂时不可用，请稍后重试');
    expect(app.shows('id:drama-123')).toBe(true);
    failLibrary = true;
    await openHistory(app, target);
    await app.waitFor('记录加载失败：服务暂时不可用，请稍后重试');
    expect(app.shows('第 2 集 · 看到 00:15')).toBe(true);
    expect(app.shows('还没有观看记录')).toBe(false);
    await app.press('id:nav-search');
    expect(app.value('id:search-input')).toBe(' 重生 ');
    expect(app.shows('id:drama-123')).toBe(true);
  });

  native(
    'late episode selects its segment; missing episode offers explicit restart and playback errors retry',
    async () => {
      const episodes = Array.from({ length: 75 }, (_, i) => ({
        index: i + 1,
        video_id: String(1000 + i),
        locked: i === 59,
      }));
      const full = { ...drama, episodes, episode_count: 75 };
      let unavailable = false;
      const app = await open(entry, {
        width: 1180,
        height: 780,
        network: {
          'POST *': fixture,
          '*': (request) => {
            if (request.url.endsWith('/library')) {
              return ok({
                favorites: [],
                entries: [
                  {
                    drama: libraryDrama(full),
                    episode: 59,
                    video_id: unavailable ? '9999' : '1058',
                    position: 15,
                    last_played_at: 123,
                  },
                ],
              });
            }
            if (request.url.includes('/series/detail')) return ok(full);
            if (request.url.includes('/play/info')) {
              return { status: 501, body: { ok: false, error: 'CORE_NOT_IMPLEMENTED' } };
            }
            return fixture(request);
          },
        },
      });
      await openHistory(app, target);
      await app.waitFor('重生之后 · 第 59 集 · 00:15');
      await app.press('id:history-123');
      await app.waitFor('继续第 59 集');
      expect(app.shows('id:episode-1058')).toBe(true);
      expect(app.enabled('第 60 集 · 未开放')).toBe(false);
      // TV reaches the first range in one press; desktop opens the range list and picks it.
      if (target === 'tv') {
        await app.press('id:episode-range-0');
      } else {
        await app.press('id:episode-range');
        await app.press('1–24 集');
      }
      expect(app.shows('id:episode-1000')).toBe(true);
      expect(app.shows('id:episode-1024')).toBe(false);
      await app.press('继续第 59 集');
      await app.waitFor('当前服务暂不支持播放，请稍后重试。');
      await app.press('重试');
      await app.waitFor('当前服务暂不支持播放，请稍后重试。');
      expect(app.requests().filter((r) => r.url.includes('/play/info')).length).toBe(2);
      // The failed stream never plays, so BACK leaves for the detail page on every target —
      // TV no longer spends a first press hiding controls over the error card.
      await app.back();
      expect(app.shows('id:episode-1000')).toBe(true);
      await app.back();
      unavailable = true;
      await openHistory(app, target);
      await app.waitFor('重生之后 · 第 59 集 · 00:15');
      await app.press('id:history-123');
      await app.waitFor('原观看集已不可用，可选择其他已开放集数从头观看。');
      expect(app.enabled('从第 1 集开始')).toBe(true);
      expect(app.requests().some((r) => r.method === 'POST')).toBe(false);
    },
  );

  native(
    'navigation is isolated across mounts, targets are explicit and query survives primary navigation',
    async () => {
      const first = await open(entry, {
        platform: 'android',
        width: 1180,
        height: 780,
        network: { '*': fixture, 'POST *': fixture },
      });
      expect(first.shows(`id:app-${target}`)).toBe(true);
      if (target === 'tv') await first.press('id:nav-search');
      await first.type('id:search-input', '重生');
      await first.submit('id:search-input');
      await first.waitFor('id:drama-123');
      await first.press('id:drama-123');
      await first.waitFor('开始观看');
      const next = await open(entry, {
        platform: 'macos',
        width: 1180,
        height: 780,
        network: { '*': fixture, 'POST *': fixture },
      });
      expect(next.shows('开始观看')).toBe(false);
      expect(next.shows(`id:app-${target}`)).toBe(true);
      if (target === 'tv') await next.press('id:nav-search');
      expect(next.value('id:search-input')).toBe('');
      await next.type('id:search-input', '另一个查询');
      await next.submit('id:search-input');
      await next.press('id:nav-home');
      await next.press('id:nav-search');
      expect(next.value('id:search-input')).toBe('另一个查询');
      expect(next.requests().filter((r) => r.url.includes('/search?')).length).toBe(1);
    },
  );

  shared('TV player playback diagnostics updates live and returns focus to its entry', async () => {
    if (target !== 'tv') return;
    const network = (request: StubRequest): StubResponse => {
      const url = new URL(request.url);
      if (url.pathname === '/api/v1/play/info') {
        return ok({
          path: '/minireel-proxy/media/' + 'a'.repeat(64),
          vid: url.searchParams.get('vid') ?? '456',
          video_codec: 'h264',
          quality: '720P',
          qualities: ['720P'],
          content_length_bytes: 7_500_000,
        });
      }
      return fixture(request);
    };
    const app = await open(entry, {
      width: 960,
      height: 540,
      platform: 'android',
      host: {},
      reducedMotion: true,
      network: { '*': network, 'POST *': network },
    });
    try {
      await app.waitFor('id:nav-search', { timeout: 20_000 });
      await app.press('id:nav-search');
      await app.type('id:search-input', '重生');
      await app.submit('id:search-input');
      await app.waitFor('id:drama-123');
      await app.press('id:drama-123');
      await app.waitUntil(() => app.enabled('开始观看'));
      await app.press('开始观看');
      await app.waitFor('id:player-video');
      const plays = () =>
        app.requests().filter((request) => request.url.includes('/play/info')).length;
      expect(plays()).toBe(1);
      await app.press('id:player-more');
      await app.waitFor('id:player-diagnostics-entry');
      await app.press('id:player-diagnostics-entry');
      await app.waitFor('id:player-diagnostics-panel');
      await app.waitFor('id:player-diagnostic-value-status >> text:播放中');
      await app.waitFor('id:player-diagnostic-value-provider >> text:红果');
      // Without an onLoad or presented-frame signal, none of these are guessed.
      await app.waitFor('id:player-diagnostic-value-first-frame >> text:—');
      // The compact HUD fits the whole readout at 960×540 without hiding any field.
      await app.waitFor('id:player-diagnostic-value-bitrate >> text:—');
      await app.waitFor('id:player-diagnostic-value-dropped >> text:—');

      await app.host.send('playback-telemetry', {
        kind: 'frame-counter',
        vid: '456',
        quality: '720P',
        dropped_frames: 2,
        total_frames: 100,
      });
      await app.waitFor('id:player-diagnostic-value-dropped >> text:2 / 100 帧（2%）');
      // A presented-frame signal before metadata load is ignored rather than reported as zero.
      await app.host.send('playback-telemetry', {
        kind: 'first-frame',
        vid: '456',
        quality: '720P',
      });
      await app.host.send('playback-telemetry', {
        kind: 'frame-counter',
        vid: 'old',
        quality: '720P',
        dropped_frames: 99,
      });
      await app.host.send('playback-telemetry', {
        kind: 'frame-counter',
        vid: '456',
        quality: '720P',
        dropped_frames: -1,
      });
      await app.wait(80);
      expect(app.shows('id:player-diagnostic-value-first-frame >> text:—')).toBe(true);
      expect(app.shows('id:player-diagnostic-value-dropped >> text:2 / 100 帧（2%）')).toBe(true);

      // Closing diagnostics returns focus to the entry; activating it again reopens the panel.
      await app.press('关闭播放诊断');
      await app.waitFor('id:player-diagnostics-panel', { state: 'gone' });
      await app.waitFor('id:player-diagnostics-entry');
      await app.waitFor('id:player-settings-panel-title');
      await app.wait(80);
      await app.keyboard.press('enter');
      await app.waitFor('id:player-diagnostics-panel');
      // Back closes only diagnostics, leaving playback settings open.
      await app.back();
      await app.waitFor('id:player-diagnostics-panel', { state: 'gone' });
      await app.waitFor('id:player-diagnostics-entry');
      await app.wait(80);
      await app.keyboard.press('enter');
      await app.waitFor('id:player-diagnostics-panel');
      // Escape closes diagnostics as well without changing the playback state.
      await app.keyboard.press('escape');
      await app.waitFor('id:player-diagnostics-panel', { state: 'gone' });
      await app.press('关闭播放设置');
      await app.waitFor('id:player-more');
      expect(app.shows('id:player-video')).toBe(true);
      expect(plays()).toBe(1);
    } finally {
      app.dispose();
    }
  });

  shared(
    'TV player playback diagnostics records a failed preparation and keeps retry',
    async () => {
      if (target !== 'tv') return;
      let preparations = 0;
      const network = (request: StubRequest): StubResponse => {
        const url = new URL(request.url);
        if (url.pathname === '/api/v1/play/info') {
          preparations++;
          if (preparations === 1) {
            return {
              status: 501,
              body: { ok: false, code: 'CORE_NOT_IMPLEMENTED', error: 'synthetic unavailable' },
            };
          }
          return ok({
            path: '/minireel-proxy/media/' + 'a'.repeat(64),
            vid: url.searchParams.get('vid') ?? '456',
            video_codec: 'h264',
            quality: '720P',
            qualities: ['720P'],
          });
        }
        return fixture(request);
      };
      const app = await open(entry, {
        width: 960,
        height: 540,
        platform: 'android',
        reducedMotion: true,
        network: { '*': network, 'POST *': network },
      });
      try {
        await app.waitFor('id:nav-search', { timeout: 20_000 });
        await app.press('id:nav-search');
        await app.type('id:search-input', '重生');
        await app.submit('id:search-input');
        await app.waitFor('id:drama-123');
        await app.press('id:drama-123');
        await app.waitUntil(() => app.enabled('开始观看'));
        await app.press('开始观看');
        await app.waitFor('当前服务暂不支持播放，请稍后重试。');
        await app.press('id:player-more');
        await app.waitFor('id:player-diagnostics-entry');
        await app.press('id:player-diagnostics-entry');
        await app.waitFor('id:player-diagnostics-panel');
        await app.waitFor('id:player-diagnostic-value-status >> text:失败');
        await app.scroll('id:player-diagnostics-panel', 900);
        await app.waitFor('id:player-diagnostic-value-error >> text:CORE_NOT_IMPLEMENTED');
        await app.waitUntil(() =>
          app.texts().some((text) => text.includes('媒资准备') && text.includes('此功能尚未开放'))
        );
        await app.waitUntil(() =>
          (app.storage()[PLAYBACK_DIAGNOSTICS_STORAGE_KEY] ?? '').includes('CORE_NOT_IMPLEMENTED')
        );
        await app.press('关闭播放诊断');
        await app.waitFor('id:player-diagnostics-panel', { state: 'gone' });
        await app.press('关闭播放设置');
        await app.waitFor('id:player-retry');
        await app.press('id:player-retry');
        await app.waitFor('id:player-video');
        expect(preparations).toBe(2);
      } finally {
        app.dispose();
      }
    },
  );

  shared(
    'desktop player playback diagnostics opens from the transport and restores focus',
    async () => {
      if (target !== 'desktop') return;
      const network = (request: StubRequest): StubResponse => {
        const url = new URL(request.url);
        if (url.pathname === '/api/v1/play/info') {
          return ok({
            path: '/minireel-proxy/media/' + 'a'.repeat(64),
            vid: url.searchParams.get('vid') ?? '456',
            video_codec: 'h264',
            quality: '720P',
            qualities: ['720P'],
            content_length_bytes: 7_500_000,
          });
        }
        return fixture(request);
      };
      const app = await open(entry, {
        width: 1180,
        height: 780,
        platform: 'macos',
        host: {},
        reducedMotion: true,
        network: { '*': network, 'POST *': network },
      });
      try {
        await app.waitFor('id:nav-search', { timeout: 20_000 });
        await app.type('id:search-input', '重生');
        await app.submit('id:search-input');
        await app.waitFor('id:drama-123');
        await app.press('id:drama-123');
        await app.waitUntil(() => app.enabled('开始观看'));
        await app.press('开始观看');
        await app.waitFor('id:player-video');
        const plays = () =>
          app.requests().filter((request) => request.url.includes('/play/info')).length;
        expect(plays()).toBe(1);
        await app.press('id:player-diagnostics-open');
        await app.waitFor('id:player-diagnostics-panel');
        await app.waitFor('id:player-diagnostic-value-status >> text:播放中');
        await app.waitFor('id:player-diagnostic-value-provider >> text:红果');
        await app.waitFor('id:player-diagnostic-value-first-frame >> text:—');
        await app.host.send('playback-telemetry', {
          kind: 'frame-counter',
          vid: '456',
          quality: '720P',
          dropped_frames: 0,
          total_frames: 50,
        });
        await app.waitFor('id:player-diagnostic-value-dropped >> text:0 / 50 帧（0%）');
        await app.press('关闭播放诊断');
        await app.waitFor('id:player-diagnostics-panel', { state: 'gone' });
        await app.waitFor('id:player-diagnostics-open');
        // The closing control returns focus to the transport entry, so Enter reopens it.
        await app.wait(80);
        await app.keyboard.press('enter');
        await app.waitFor('id:player-diagnostics-panel');
        // Back closes only diagnostics; playback and its controls stay active.
        await app.back();
        await app.waitFor('id:player-diagnostics-panel', { state: 'gone' });
        await app.waitFor('id:player-diagnostics-open');
        await app.wait(80);
        await app.keyboard.press('enter');
        await app.waitFor('id:player-diagnostics-panel');
        await app.keyboard.press('escape');
        await app.waitFor('id:player-diagnostics-panel', { state: 'gone' });
        expect(app.shows('id:player-video')).toBe(true);
        expect(app.shows('id:player-diagnostics-open')).toBe(true);
        expect(plays()).toBe(1);
      } finally {
        app.dispose();
      }
    },
  );
}

export function registerApplicationTests(
  target: 'desktop' | 'tv' = 'desktop',
  entry = './App.tsx',
  artifacts?: string,
  mode: TestMode = 'all',
) {
  const { native, shared } = hostTests(mode);
  if (target === 'desktop') {
    native(
      'public window fullscreen preserves playback and Escape restores its source',
      async () => {
        const app = await open(entry, {
          platform: 'macos',
          width: 1180,
          height: 780,
          network: { '*': fixture, 'POST *': fixture },
        });
        await app.type('id:search-input', '重生');
        await app.submit('id:search-input');
        await app.press('id:drama-123');
        await app.waitUntil(() => app.enabled('开始观看'));
        await app.press('开始观看');
        await app.waitFor('id:player-video');
        const window = app.window('main');
        const before = window.state()?.placement.mode;
        await app.press('全屏');
        expect(window.state()?.placement.mode).toBe('fullScreen');
        expect(app.count('id:player-video')).toBe(1);
        expect(app.requests().filter((request) => request.url.includes('/play/info')).length).toBe(
          1,
        );
        await app.keyboard.press('escape');
        expect(window.state()?.placement.mode).toBe(before);
        expect(app.count('id:player-video')).toBe(1);
        await app.keyboard.press('escape');
        await app.waitFor('开始观看');
        expect(app.count('id:player-video')).toBe(0);
      },
    );
  }
  if (target === 'tv') {
    native('host commands discard browse events and covered player input', async () => {
      const app = await open(entry, {
        width: 960,
        height: 540,
        host: {},
        network: { '*': fixture, 'POST *': fixture },
      });
      await app.host.send('player-command', 'next');
      await app.press('id:nav-search');
      await app.type('id:search-input', '重生');
      await app.submit('id:search-input');
      await app.press('id:drama-123');
      await app.waitUntil(() => app.enabled('开始观看'));
      await app.press('开始观看');
      await app.waitFor('红果 · 重生之后 · 第 1 集');
      await app.host.send('player-command', { command: 'next' });
      expect(app.shows('红果 · 重生之后 · 第 1 集')).toBe(true);
      await app.press('选集');
      await app.host.send('player-command', 'next');
      expect(app.shows('红果 · 重生之后 · 第 1 集')).toBe(true);
      await app.back();
      await app.host.send('player-command', 'next');
      await app.waitFor('红果 · 重生之后 · 第 2 集');
      await app.back();
      await app.back();
      await app.waitFor('开始观看');
      await app.host.send('player-command', 'next');
      expect(app.shows('开始观看')).toBe(true);
    });
  }
  native(
    'season status does not claim playback during failed preparation, retry or unloaded media',
    async () => {
      let preparations = 0;
      const network = (request: StubRequest): StubResponse => {
        const path = new URL(request.url).pathname;
        if (path === '/api/v1/series/seasons') {
          return ok({
            items: [
              {
                drama,
                playable: true,
                upcoming: false,
                first_video_id: '456',
                season_index: 1,
                label: '第1季',
              },
            ],
          });
        }
        if (path === '/api/v1/play/info') {
          preparations++;
          return preparations === 1
            ? {
              status: 501,
              body: { ok: false, code: 'CORE_NOT_IMPLEMENTED', error: 'Synthetic failure' },
              delay: 1500,
            }
            : { ...fixture(request), delay: 1500 };
        }
        return fixture(request);
      };
      const app = await open(entry, {
        width: 1180,
        height: 780,
        platform: 'macos',
        clock: {},
        reducedMotion: true,
        network: { '*': network, 'POST *': network },
      });
      const inspectSeason = async (phase: 'preparing' | 'failed' | 'retrying' | 'unloaded') => {
        if (target === 'tv') await app.press('选集');
        await app.waitFor(target === 'tv' ? 'id:season-123' : 'id:player-episodes-title');
        expect(app.texts().some((text) => text.includes('播放中'))).toBe(false);
        if (artifacts) {
          for (const theme of ['light', 'dark'] as const) {
            await app.setColorScheme(theme);
            await app.screenshot(`${artifacts}/season-status-${phase}-${theme}.png`);
          }
          await app.setColorScheme('light');
        }
        if (target === 'tv') await app.press('关闭选集');
      };
      if (target === 'tv') await app.press('id:nav-search');
      await app.type('id:search-input', '重生');
      await app.submit('id:search-input');
      await app.press('id:drama-123');
      await app.waitUntil(() => app.enabled('开始观看'));
      await app.press('开始观看');
      await app.waitFor('正在准备播放…');
      await inspectSeason('preparing');
      expect(app.count('id:player-video')).toBe(0);
      await app.waitFor('当前服务暂不支持播放，请稍后重试。');
      await inspectSeason('failed');
      await app.press('重试');
      await app.waitFor('正在准备播放…');
      await inspectSeason('retrying');
      expect(app.count('id:player-video')).toBe(0);
      await app.waitFor('id:player-video');
      // Resolution does not imply onLoad or playback; a real host may already report an error.
      await inspectSeason('unloaded');
      expect(preparations).toBe(2);
      expect(app.requests().some(libraryWrite)).toBe(false);
    },
  );

  shared(
    'background releases playback; returning prepares one paused owner without history writes',
    async () => {
      const app = await open(entry, {
        width: 1180,
        height: 780,
        platform: 'macos',
        network: { '*': fixture, 'POST *': fixture },
      });
      if (target === 'tv') await app.press('id:nav-search');
      await app.type('id:search-input', '重生');
      await app.submit('id:search-input');
      await app.press('id:drama-123');
      await app.waitFor('开始观看');
      await app.waitUntil(() => app.enabled('开始观看'));
      await app.press('开始观看');
      await app.waitFor('id:player-video');
      await app.setLifecycle('inactive');
      await app.wait(120);
      expect(app.count('id:player-video')).toBe(1);
      expect(app.requests().filter((request) => request.url.endsWith('/play/release')).length).toBe(
        0,
      );
      expect(app.requests().filter((request) => request.url.includes('/play/info')).length).toBe(1);
      await app.setLifecycle('background');
      expect(app.count('id:player-video')).toBe(0);
      await app.waitUntil(
        () =>
          app.requests().filter((request) => request.url.endsWith('/play/release')).length === 1,
      );
      await app.setLifecycle('active');
      await app.waitFor('id:player-video');
      expect(app.requests().filter((request) => request.url.includes('/play/info')).length).toBe(2);
      // Neither a resolved representation nor lifecycle recovery counts as watching.
      expect(app.requests().some(libraryWrite)).toBe(false);
      await app.back();
      if (target === 'tv') await app.back();
      await app.waitFor('开始观看');
      await app.waitUntil(
        () =>
          app.requests().filter((request) => request.url.endsWith('/play/release')).length === 2,
      );
    },
  );

  native(
    'search → details → playback → next episode → original search; no empty-query request',
    async () => {
      const app = await open(entry, {
        width: 1180,
        height: 780,
        platform: 'macos',
        network: { '*': fixture, 'POST *': fixture },
      });
      if (target === 'tv') await app.press('id:nav-search');
      // An empty query submits nothing, whatever the field looks like; the return key is the only
      // commit path left on desktop now that the bar has no submit button.
      await app.submit('id:search-input');
      expect(app.requests().some((r) => r.url.includes('/search?'))).toBe(false);
      if (target === 'tv' && !app.shows('id:search-input')) await app.press('id:nav-search');
      await app.type('id:search-input', '重生');
      await app.submit('id:search-input');
      await app.waitFor('重生之后');
      await app.press('重生之后');
      await app.waitFor('开始观看');
      expect(app.enabled('第 3 集 · 未开放')).toBe(false);
      await app.press('开始观看');
      await app.waitFor('红果 · 重生之后 · 第 1 集');
      await app.press('下一集');
      await app.waitFor('红果 · 重生之后 · 第 2 集');
      expect(app.enabled('下一集')).toBe(false);
      await app.back();
      if (target === 'tv') await app.back();
      await app.back();
      await app.waitFor('重生之后');
      expect(app.value('id:search-input')).toBe('重生');
      expect(app.requests().filter((r) => r.url.includes('/search?')).length).toBe(1);
      expect(app.requests().some(libraryWrite)).toBe(false);
    },
  );

  shared(
    'failed search can retry and a superseded response cannot replace the newest search',
    async () => {
      let first = true;
      const app = await open(entry, {
        width: 1180,
        height: 780,
        platform: 'web',
        network: {
          'POST *': fixture,
          '*': (request) => {
            if (request.url.includes('/search?')) {
              if (first) {
                first = false;
                return { status: 502, body: { ok: false, error: '暂时不可用' } };
              }
              if (request.url.includes('q=slow')) {
                return {
                  ...ok({
                    provider_id: 'hongguo',
                    items: [{ ...drama, title: '过时结果' }],
                    has_more: false,
                    next_offset: 0,
                    source: 'app',
                  }),
                  delay: 400,
                };
              }
            }
            return fixture(request);
          },
        },
      });
      if (target === 'tv' && !app.shows('id:search-input')) await app.press('id:nav-search');
      await app.type('id:search-input', '重生');
      await app.submit('id:search-input');
      await app.waitFor('搜索失败：服务暂时不可用，请稍后重试');
      await app.press('重试');
      await app.waitFor('重生之后');
      await app.clear('id:search-input');
      await app.type('id:search-input', 'slow');
      await app.submit('id:search-input');
      await app.clear('id:search-input');
      if (target === 'tv' && !app.shows('id:search-input')) await app.press('id:nav-search');
      await app.type('id:search-input', '重生');
      await app.submit('id:search-input');
      await app.waitFor('重生之后');
      await app.wait(500);
      expect(app.shows('过时结果')).toBe(false);
    },
  );

  native('saved history resumes its episode and account restoration reads the core', async () => {
    const app = await open(entry, {
      width: 1180,
      height: 780,
      platform: 'macos',
      colorScheme: 'dark',
      reducedMotion: true,
      network: {
        'POST *': fixture,
        '*': (request) => {
          if (request.url.endsWith('/library')) {
            return ok({
              favorites: [],
              entries: [
                {
                  drama: libraryDrama(drama),
                  episode: 2,
                  video_id: '457',
                  position: 15,
                  last_played_at: 123,
                },
              ],
            });
          }
          if (request.url.endsWith('/account')) {
            return ok({
              logged_in: true,
              sync: { state: 'local', pending: 0 },
              profile: { name: '测试账号' },
            });
          }
          return fixture(request);
        },
      },
    });
    await openAccount(app, target);
    await app.waitFor('id:account-summary >> text:测试账号');
    if (target === 'tv') await openHistory(app, target);
    else await app.press('id:account-history');
    await app.waitFor('重生之后 · 第 2 集 · 00:15');
    await app.press('id:history-123');
    await app.waitFor('继续第 2 集');
    await app.press('继续第 2 集');
    await app.waitFor('红果 · 重生之后 · 第 2 集');
  });

  shared(
    'source tabs keep multi-provider search in one grid with scoped paging',
    async () => {
      const hongguo = 'hongguo';
      const searchDrama = (provider: string, series: string, title: string) => ({
        provider_id: provider,
        series_id: series,
        title,
        cover: '',
        intro: '',
        episode_count: 4,
      });
      const provider = (providerId: string, displayName: string) => ({
        provider_id: providerId,
        display_name: displayName,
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
          browse: false,
          suggestions: false,
          seasons: false,
          rankings: false,
          calendar: false,
          account: false,
          share_resolve: false,
        },
        routes: [{ route_id: `${providerId}.web`, kind: 'web', priority: 1, enabled: true }],
      });
      let aggregate = 0;
      const continuations: string[] = [];
      const multi = (request: StubRequest): StubResponse => {
        const url = new URL(request.url);
        if (url.pathname === '/api/v1/providers') {
          return ok({ providers: [provider(hongguo, '红果'), provider('xifan', '西饭')] });
        }
        if (url.pathname === '/api/v1/search/aggregate') {
          aggregate++;
          return ok({
            state: 'ok',
            groups: [
              {
                provider_id: hongguo,
                display_name: '红果',
                route_id: 'hongguo.web',
                items: [searchDrama(hongguo, '7', '红果同名')],
                has_more: true,
                next_cursor: 'h-next',
                state: 'ok',
              },
              {
                provider_id: 'xifan',
                display_name: '西饭',
                route_id: 'xifan.web',
                items: [searchDrama('xifan', '7', '西饭同名')],
                has_more: true,
                next_cursor: 'x-next',
                state: 'ok',
              },
            ],
          });
        }
        if (url.pathname === '/api/v1/search/aggregate/continue') {
          const providerId = url.searchParams.get('provider_id') ?? '';
          const cursor = url.searchParams.get('cursor') ?? '';
          continuations.push(`${providerId}:${cursor}`);
          return ok({
            provider_id: providerId,
            display_name: providerId === hongguo ? '红果' : '西饭',
            route_id: `${providerId}.web`,
            items: [
              searchDrama(
                providerId,
                providerId === hongguo ? '8' : '9',
                providerId === hongguo ? '红果下一页' : '西饭下一页',
              ),
            ],
            has_more: false,
            state: 'ok',
          });
        }
        return fixture(request);
      };

      const app = await open(entry, {
        width: target === 'tv' ? 960 : 1180,
        height: target === 'tv' ? 540 : 780,
        reducedMotion: true,
        network: { '*': multi, 'POST *': multi },
      });
      await app.press('id:nav-search');
      await app.waitFor('id:search-provider-all', { timeout: 20_000 });
      await app.waitFor('id:search-provider-hongguo');
      await app.waitFor('id:search-provider-xifan');
      expect(app.shows('id:search-provider-trigger')).toBe(false);
      await app.type('id:search-input', '同名');
      if (target === 'tv') await app.press('id:search-submit');
      else await app.submit('id:search-input');
      await app.waitFor(`id:drama-${hongguo}-7`);
      await app.waitFor('id:drama-xifan-7');
      await app.waitFor(target === 'tv' ? 'id:results' : 'id:results-grid');
      expect(app.count('id:search-more')).toBe(1);
      expect(app.shows(`id:drama-${hongguo}-7-source-badge`)).toBe(true);
      expect(app.shows('id:drama-xifan-7-source-badge')).toBe(true);
      const card = app.layout('id:drama-xifan-7');
      expect(card).not.toBeNull();
      expect(card!.width).toBeGreaterThan(0);
      expect(card!.height).toBeGreaterThan(0);

      await app.press('id:search-provider-xifan');
      await app.waitFor(`id:drama-${hongguo}-7`, { state: 'gone' });
      expect(app.shows('id:drama-xifan-7')).toBe(true);
      expect(app.shows('id:drama-xifan-7-source-badge')).toBe(false);
      expect(aggregate).toBe(1);

      await app.press('id:search-provider-all');
      await app.waitFor(`id:drama-${hongguo}-7`);
      await app.press('id:search-more');
      await app.waitFor(`id:drama-${hongguo}-8`);
      await app.waitFor('id:drama-xifan-9');
      await app.waitFor('id:search-more', { state: 'gone' });
      expect(continuations.sort()).toEqual(['hongguo:h-next', 'xifan:x-next']);
      app.dispose();
    },
  );

  shared(
    'partial source failure stays inline above the grid and retries only that source',
    async () => {
      const hongguo = 'hongguo';
      const searchDrama = (provider: string, series: string, title: string) => ({
        provider_id: provider,
        series_id: series,
        title,
        cover: '',
        intro: '',
        episode_count: 4,
      });
      const provider = (providerId: string, displayName: string) => ({
        provider_id: providerId,
        display_name: displayName,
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
          browse: false,
          suggestions: false,
          seasons: false,
          rankings: false,
          calendar: false,
          account: false,
          share_resolve: false,
        },
        routes: [{ route_id: `${providerId}.web`, kind: 'web', priority: 1, enabled: true }],
      });
      const requests: string[] = [];
      const multi = (request: StubRequest): StubResponse => {
        const url = new URL(request.url);
        if (url.pathname === '/api/v1/providers') {
          return ok({ providers: [provider(hongguo, '红果'), provider('xifan', '西饭')] });
        }
        if (url.pathname === '/api/v1/search/aggregate') {
          const selection = url.searchParams.get('providers') ?? 'all';
          requests.push(selection);
          if (selection === 'xifan') {
            return ok({
              state: 'ok',
              groups: [
                {
                  provider_id: 'xifan',
                  display_name: '西饭',
                  route_id: 'xifan.web',
                  items: [searchDrama('xifan', '9', '西饭恢复')],
                  has_more: false,
                  state: 'ok',
                },
              ],
            });
          }
          return ok({
            state: 'partial',
            groups: [
              {
                provider_id: hongguo,
                display_name: '红果',
                route_id: 'hongguo.web',
                items: [searchDrama(hongguo, '7', '红果可见')],
                has_more: false,
                state: 'ok',
              },
              {
                provider_id: 'xifan',
                display_name: '西饭',
                route_id: 'xifan.web',
                items: [],
                has_more: false,
                state: 'failed',
                error: { code: 'UPSTREAM_TIMEOUT', message: '西饭超时', retryable: true },
              },
            ],
          });
        }
        return fixture(request);
      };

      const app = await open(entry, {
        width: target === 'tv' ? 960 : 1180,
        height: target === 'tv' ? 540 : 780,
        reducedMotion: true,
        network: { '*': multi, 'POST *': multi },
      });
      await app.press('id:nav-search');
      await app.waitFor('id:search-provider-all', { timeout: 20_000 });
      await app.type('id:search-input', '同名');
      if (target === 'tv') await app.press('id:search-submit');
      else await app.submit('id:search-input');
      await app.waitFor(`id:drama-${hongguo}-7`);
      await app.waitFor('id:search-source-error-xifan');
      expect(app.shows('id:drama-xifan-9')).toBe(false);
      await app.waitFor('text:西饭：搜索失败');
      await app.press('text:重试该来源');
      await app.waitFor('id:drama-xifan-9');
      await app.waitFor('id:search-source-error-xifan', { state: 'gone' });
      expect(requests).toEqual(['all', 'xifan']);
      expect(app.shows(`id:drama-${hongguo}-7`)).toBe(true);
      app.dispose();
    },
  );
}
