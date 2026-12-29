import { expect, type StubRequest, type StubResponse, test } from 'nsh/test';
import { SETTINGS_STORAGE_KEY } from '../src/settings';
import { open } from './open';

/** Populated device library: history rows, favorites grid and the floating manage bar. */
export function registerMobileLibraryTests(entry = './App.tsx', artifacts?: string) {
  test('mobile library rows, favorites grid and manage bar', async () => {
    const drama = (series_id: string, title: string, episode_count: number) => ({
      series_id,
      title,
      intro: '',
      episode_count,
      cover: '',
    });
    const entries = [
      {
        drama: drama('101', '许你星河', 80),
        video_id: '1001',
        episode: 3,
        position: 92,
        duration: 130,
        completed: false,
        last_played_at: 1766700000000,
      },
      {
        drama: drama('102', '不熟又怎样', 60),
        video_id: '1002',
        episode: 8,
        position: 46,
        duration: 130,
        completed: false,
        last_played_at: 1766700000000,
      },
    ];
    const favorites = [
      { drama: drama('101', '许你星河', 80), favorite_at: 1 },
      { drama: drama('102', '不熟又怎样', 60), favorite_at: 2 },
      { drama: drama('103', '她的靠山回来了', 86), favorite_at: 3 },
      { drama: drama('104', '北城有佳人', 64), favorite_at: 4 },
    ];
    const ok = (data: unknown): StubResponse => ({ body: { ok: true, data } });
    const fixture = (request: StubRequest): StubResponse => {
      const url = new URL(request.url);
      if (url.pathname.endsWith('/library')) {
        return ok({ owner_id: '', entries, favorites });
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
      network: { '*': fixture, 'POST *': fixture },
      storage: {
        [SETTINGS_STORAGE_KEY]: JSON.stringify({
          theme: 'light',
          mobileNavStyle: 'glass',
          language: 'zh',
        }),
      },
    });
    try {
      await app.waitFor('id:mobile-tab-library', { timeout: 20_000 });
      await app.press('id:mobile-tab-library');
      await app.waitFor('id:history-page');
      await app.waitFor('id:history-101');
      await app.waitFor('id:resume-101');
      if (artifacts) {
        await app.wait(500);
        await app.screenshot(`${artifacts}/library-history.png`);
      }
      await app.press('id:library-tab-favorites');
      await app.waitFor('id:favorites-grid');
      await app.waitFor('id:history-101');
      if (artifacts) {
        await app.wait(400);
        await app.screenshot(`${artifacts}/library-favorites.png`);
      }
      await app.press('id:library-tab-history');
      await app.waitFor('id:history-list');
      await app.press('id:history-manage');
      await app.waitFor('id:library-manage-bar');
      await app.waitFor('id:history-select-all');
      await app.press('id:history-select-all');
      await app.waitFor('id:history-selected-count');
      expect(app.texts().some((text) => text.includes('2'))).toBe(true);
      if (artifacts) {
        await app.wait(300);
        await app.screenshot(`${artifacts}/library-manage.png`);
      }
      await app.press('id:history-manage');
      await app.waitFor('id:library-manage-bar', { state: 'gone' });
      await app.press('id:mobile-tab-home');
      await app.waitFor('id:home-continue-rail');
      await app.waitFor('id:home-continue-101');
      await app.waitFor('id:home-continue-102');
      const first = app.layout('id:home-continue-101')!;
      const second = app.layout('id:home-continue-102')!;
      expect(Math.round(first.width)).toBe(268);
      expect(second.x).toBeGreaterThan(first.x + first.width - 1);
      expect(first.clipped).toBe(false);
      if (artifacts) {
        await app.wait(400);
        await app.screenshot(`${artifacts}/home-continue.png`);
      }

      const landscape = await open(entry, {
        width: 844,
        height: 390,
        network: { '*': fixture, 'POST *': fixture },
        storage: {
          [SETTINGS_STORAGE_KEY]: JSON.stringify({
            theme: 'light',
            mobileNavStyle: 'glass',
            language: 'zh',
          }),
        },
      });
      try {
        await landscape.waitFor('id:mobile-navigation-rail', { timeout: 20_000 });
        await landscape.waitFor('id:home-continue-101', { timeout: 20_000 });
        const railBox = landscape.layout('id:mobile-navigation-rail')!;
        const firstContinue = landscape.layout('id:home-continue-101')!;
        expect(railBox.x + railBox.width).toBeLessThanOrEqual(firstContinue.x);
        expect(firstContinue.clipped).toBe(false);
        if (artifacts) {
          await landscape.wait(350);
          await landscape.screenshot(`${artifacts}/home-landscape-continue.png`);
        }
        await landscape.press('id:mobile-tab-library');
        await landscape.waitFor('id:history-101', { timeout: 20_000 });
        expect(landscape.layout('id:history-101')?.clipped).toBe(false);
      } finally {
        landscape.dispose();
      }
    } finally {
      app.dispose();
    }
  }, 90_000);

  test('mobile library manages following and reservations', async () => {
    const owner = '9007199254740993';
    const epoch = 'c'.repeat(32);
    const drama = (series_id: string, title: string) => ({
      series_id,
      title,
      intro: '',
      episode_count: 12,
      cover: '',
    });
    const account = {
      logged_in: true,
      owner_id: owner,
      owner_epoch: epoch,
      profile: { uid: owner, name: '合成账号' },
      sync: { state: 'idle', pending: 0 },
      qr_login_available: true,
      phone_login_available: true,
    };
    let followItems = [
      { series_id: '201', drama: drama('201', '追更作品甲') },
      { series_id: '202', drama: drama('202', '追更作品乙') },
    ];
    let reservationItems = [
      {
        reservation_id: '701',
        online: false,
        title: '预约作品甲',
        cover: '',
        cover_fallback: '',
        intro: '',
        publish_text: '上线时间待定',
        tags: [],
      },
      {
        reservation_id: '702',
        online: false,
        title: '预约作品乙',
        cover: '',
        cover_fallback: '',
        intro: '',
        publish_text: '上线时间待定',
        tags: [],
      },
      {
        reservation_id: '703',
        series_id: '703',
        online: true,
        title: '已上线作品',
        cover: '',
        cover_fallback: '',
        intro: '',
        publish_text: '已上线',
        tags: [],
        drama: drama('703', '已上线作品'),
      },
    ];
    const writes = { follow: 0, reservations: 0 };
    const ok = (data: unknown): StubResponse => ({ body: { ok: true, data } });
    const followSnapshot = () => ({ owner_id: owner, owner_epoch: epoch, items: followItems });
    const reservationSnapshot = () => ({
      owner_id: owner,
      owner_epoch: epoch,
      items: reservationItems,
    });
    const fixture = (request: StubRequest): StubResponse => {
      const url = new URL(request.url);
      if (url.pathname === '/api/v1/account') return ok(account);
      if (url.pathname === '/api/v1/account/state') {
        return ok({ account, library: { owner_id: owner, entries: [], favorites: [] } });
      }
      if (url.pathname.endsWith('/library')) {
        return ok({ owner_id: owner, entries: [], favorites: [] });
      }
      if (url.pathname === '/api/v1/follow') {
        if (request.method !== 'POST') return ok(followSnapshot());
        const input = JSON.parse(request.body || '{}');
        writes.follow++;
        followItems = input.enabled
          ? [...followItems.filter((item) => item.series_id !== input.series_id), {
            series_id: input.series_id,
            drama: drama(input.series_id, `追更作品${input.series_id}`),
          }]
          : followItems.filter((item) => item.series_id !== input.series_id);
        return ok({
          ...input,
          acknowledged: true,
          confirmed: true,
          snapshot: followSnapshot(),
        });
      }
      if (url.pathname === '/api/v1/reservations') {
        if (request.method !== 'POST') return ok(reservationSnapshot());
        const input = JSON.parse(request.body || '{}');
        writes.reservations++;
        reservationItems = input.enabled
          ? reservationItems
          : reservationItems.filter((item) => item.reservation_id !== input.target?.id);
        return ok({
          ...input,
          acknowledged: true,
          confirmed: true,
          snapshot: reservationSnapshot(),
        });
      }
      if (
        url.pathname === '/api/v1/search/history' || url.pathname === '/api/v1/search/suggestions'
      ) {
        return ok({ items: [] });
      }
      if (url.pathname === '/api/v1/search/discovery') return ok({ guesses: [], boards: [] });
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
      network: { '*': fixture, 'POST *': fixture },
      storage: {
        [SETTINGS_STORAGE_KEY]: JSON.stringify({
          theme: 'light',
          mobileNavStyle: 'glass',
          language: 'zh',
        }),
      },
    });
    try {
      await app.waitFor('id:mobile-tab-library', { timeout: 20_000 });
      await app.press('id:mobile-tab-library');
      await app.waitFor('id:history-page');
      await app.press('id:library-tab-following');
      await app.waitFor('id:following-row-201', { timeout: 20_000 });
      expect(app.shows('id:following-cancel-201')).toBe(true);
      if (artifacts) {
        await app.wait(350);
        await app.screenshot(`${artifacts}/library-following.png`);
      }
      await app.press('id:history-manage');
      await app.waitFor('id:library-manage-bar');
      await app.waitFor('id:following-select-201');
      if (artifacts) {
        await app.wait(350);
        await app.screenshot(`${artifacts}/library-following-manage.png`);
      }
      await app.press('id:following-row-201');
      await app.waitFor('id:history-selected-count');
      expect(app.texts().some((text) => text.includes('1'))).toBe(true);
      await app.press('id:history-select-all');
      await app.press('id:history-delete-selected');
      await app.waitFor('id:library-batch-confirm');
      await app.press('id:library-batch-confirm-confirm');
      await app.waitFor('id:following-row-201', { state: 'gone' });
      await app.waitFor('id:library-following-empty');
      await app.waitFor('id:library-manage-bar', { state: 'gone' });
      expect(writes.follow).toBe(2);
      await app.press('id:library-tab-reservations');
      await app.waitFor('id:library-reservation-item-701', { timeout: 20_000 });
      await app.press('id:history-manage');
      await app.waitFor('id:library-manage-bar');
      await app.waitFor('id:reservation-select-item-701');
      if (artifacts) {
        await app.wait(350);
        await app.screenshot(`${artifacts}/library-reservations-manage.png`);
      }
      await app.press('id:history-select-all');
      await app.press('id:history-delete-selected');
      await app.waitFor('id:library-batch-confirm');
      await app.press('id:library-batch-confirm-confirm');
      await app.waitFor('id:library-reservation-item-701', { state: 'gone' });
      await app.waitFor('id:library-reservations-empty');
      await app.waitFor('id:library-manage-bar', { state: 'gone' });
      expect(writes.reservations).toBe(2);
      await app.press('id:library-reservation-mode-online');
      await app.waitFor('id:library-reservation-item-703', { timeout: 20_000 });
      expect(app.shows('id:history-manage')).toBe(false);
      if (artifacts) {
        await app.wait(350);
        await app.screenshot(`${artifacts}/library-reservations-online.png`);
      }

      await app.press('id:mobile-tab-mine');
      await app.waitFor('id:mine-account');
      await app.press('id:mine-account');
      await app.waitFor('id:account-sync-row', { timeout: 20_000 });
      await app.waitFor('id:account-logout');
      await app.waitFor('id:account-sync-state');
      expect(app.shows('id:account-history')).toBe(false);
      expect(app.shows('id:account-favorites')).toBe(false);
      expect(app.shows('id:account-following')).toBe(false);
      expect(app.shows('id:account-reservations')).toBe(false);
      expect(app.shows('id:account-notifications')).toBe(false);
      if (artifacts) {
        await app.wait(300);
        await app.waitFor('id:account-content');
        await app.screenshot(`${artifacts}/account-signed-in.png`);
      }
    } finally {
      app.dispose();
    }
  }, 90_000);
}
