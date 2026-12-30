import { expect, type StubRequest, type StubResponse, test } from 'nsh/test';
import { SETTINGS_STORAGE_KEY } from '../src/settings';
import { PLAYBACK_DIAGNOSTICS_STORAGE_KEY } from '../src/playback-diagnostics';
import { SETTINGS_GROUP_GAP } from '../src/mobile/settings/common';
import { open } from './open';
import { accountFixture, guest, library, signedIn } from './account';

/** Synthetic transport for route/cancellation edge cases; the entry remains the real Mobile App. */
function mobileLoginFixture(initiallySignedIn = false) {
  const behavior = { succeed: false };
  let starts = 0;
  const ok = (data: unknown): StubResponse => ({ body: { ok: true, data } });
  const fixture = accountFixture(({ command }, state) => {
    if (command.action === 'qr_start') {
      state.account = {
        ...state.account,
        login: {
          id: `mobile-attempt-${++starts}`,
          method: 'qr',
          state: 'pending',
          expires_at: Number.MAX_SAFE_INTEGER,
        },
      };
    } else if (command.action === 'qr_poll') {
      if (behavior.succeed) {
        state.account = signedIn();
        state.library = library(state.account.owner_id);
      }
    } else if (command.action === 'cancel') {
      expect(command.id).toBe(state.account.login?.id);
      state.account = { ...state.account, login: undefined };
    } else if (command.action === 'logout') {
      state.account = guest('d'.repeat(32));
      state.library = library();
    } else {
      return { error: 'Unexpected synthetic mobile account command' };
    }
    return ok(state);
  });
  if (initiallySignedIn) {
    fixture.state.account = signedIn();
    fixture.state.library = library(fixture.state.account.owner_id);
  }
  const network = (request: StubRequest): StubResponse => {
    const path = new URL(request.url).pathname;
    if (path === '/api/v1/providers') {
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
    if (path === '/api/v1/follow' || path === '/api/v1/reservations') {
      return ok({
        owner_id: fixture.state.account.owner_id,
        owner_epoch: fixture.state.account.owner_epoch,
        items: [],
      });
    }
    return fixture.network(request);
  };
  return { ...fixture, behavior, network };
}

/** Live secondary pages: filters, rankings, calendar, stats, login and playback settings. */
export function registerMobileSecondaryTests(entry = './App.tsx', artifacts?: string) {
  test('mobile secondary pages against the real Rust core', async () => {
    const app = await open(entry, {
      width: 390,
      height: 844,
      network: 'live',
      locale: 'zh-CN',
      storage: {
        [SETTINGS_STORAGE_KEY]: JSON.stringify({
          theme: 'light',
          mobileNavStyle: 'glass',
          language: 'zh',
        }),
      },
    });
    try {
      await app.waitFor('id:mobile-tab-discover', { timeout: 45_000 });
      await app.press('id:mobile-tab-discover');
      await app.waitFor('id:discover-scroll');
      await app.waitFor('id:category-results >> role:button >> nth=0', { timeout: 30_000 });
      await app.wait(2200);
      if (artifacts) await app.screenshot(`${artifacts}/discover.png`);
      await app.press('id:discover-filter');
      await app.waitFor('id:discover-filter-sheet');
      await app.press('id:filter-category_dim_theme-1');
      if (artifacts) {
        await app.wait(350);
        await app.screenshot(`${artifacts}/discover-filter-sheet.png`);
      }
      await app.press('id:discover-filter-done');
      await app.waitFor('id:discover-filter-sheet', { state: 'gone' });
      await app.waitFor('id:discover-filter-applied');
      await app.waitFor('id:category-results >> role:button >> nth=0', { timeout: 30_000 });
      if (artifacts) {
        await app.wait(1400);
        await app.screenshot(`${artifacts}/discover-filtered.png`);
      }

      await app.press('id:discover-rankings');
      await app.waitFor('id:rankings-page');
      await app.waitFor('id:rankings-podium', { timeout: 30_000 });
      if (artifacts) {
        await app.wait(900);
        await app.screenshot(`${artifacts}/rankings.png`);
      }
      await app.waitFor('id:rankings-filter');
      await app.press('id:rankings-filter');
      await app.waitFor('id:rankings-filter-sheet');
      if (artifacts) {
        await app.wait(350);
        await app.screenshot(`${artifacts}/rankings-filter-sheet.png`);
      }
      await app.press('id:ranking-filter-rank >> role:button >> nth=1');
      await app.press('id:rankings-filter-done');
      await app.waitFor('id:rankings-filter-sheet', { state: 'gone' });
      await app.waitFor('id:rankings-filter-summary');
      expect(app.texts().some((text) => text.includes('已选'))).toBe(true);
      await app.press('id:rankings-filter-clear');
      await app.waitFor('id:rankings-filter-summary', { state: 'gone' });
      await app.press('id:rankings-back');
      await app.waitFor('id:discover-scroll');

      await app.press('id:discover-calendar');
      await app.waitFor('id:release-calendar');
      await app.waitFor('id:calendar-results >> role:button >> nth=0', { timeout: 30_000 });
      if (artifacts) {
        await app.wait(900);
        await app.screenshot(`${artifacts}/calendar.png`);
      }
      await app.press('id:calendar-options');
      await app.waitFor('id:calendar-options-sheet');
      if (artifacts) {
        await app.wait(350);
        await app.screenshot(`${artifacts}/calendar-options.png`);
      }
      await app.press('id:calendar-mode-new');
      await app.press('id:calendar-options-done');
      await app.waitFor('id:calendar-options-sheet', { state: 'gone' });
      await app.waitFor('id:calendar-filter-summary');
      expect(app.texts().some((text) => text.includes('新剧'))).toBe(true);
      await app.press('id:calendar-filter-clear');
      await app.waitFor('id:calendar-filter-summary', { state: 'gone' });
      await app.press('id:calendar-back');
      await app.waitFor('id:discover-scroll');

      await app.press('id:mobile-tab-mine');
      await app.waitFor('id:mine-stats');
      await app.press('id:mine-stats');
      await app.waitFor('id:stats-scroll');
      await app.waitFor('id:stats-hero');
      if (artifacts) {
        await app.wait(500);
        await app.screenshot(`${artifacts}/stats.png`);
      }
      await app.press('id:stats-back');
      await app.waitFor('id:mine-scroll');

      expect(app.shows('id:mine-notifications')).toBe(false);

      await app.press('id:mobile-tab-library');
      await app.waitFor('id:history-page');
      await app.press('id:library-tab-reservations');
      await app.waitFor('id:library-reservations-signed-out');
      if (artifacts) {
        await app.wait(300);
        await app.screenshot(`${artifacts}/library-reservations-signed-out.png`);
      }
      await app.press('id:mobile-tab-mine');
      await app.waitFor('id:mine-scroll');

      await app.press('id:mine-account');
      await app.waitFor('id:account-login-page', { timeout: 20_000 });
      expect(app.accessibility('id:account-login-back')?.label).toBe('返回');
      expect(app.shows('role:dialog')).toBe(false);
      expect(app.shows('id:account-summary')).toBe(false);
      if (artifacts) {
        await app.wait(350);
        await app.screenshot(`${artifacts}/login-qr.png`);
      }
      await app.press('id:account-method-phone');
      await app.waitFor('id:account-phone');
      if (artifacts) {
        await app.wait(300);
        await app.screenshot(`${artifacts}/login-phone.png`);
      }
      await app.press('id:account-login-back');
      await app.waitFor('id:mine-scroll');
      await app.waitFor('id:mine-settings');

      await app.press('id:mine-settings');
      await app.waitFor('id:settings-content');
      await app.waitFor('id:settings-autoplay');
      if (artifacts) {
        await app.wait(300);
        await app.screenshot(`${artifacts}/settings.png`);
      }
      await app.press('id:settings-aspect-row');
      await app.waitFor('id:settings-playback-sheet');
      await app.waitFor('id:settings-aspect-preference');
      await app.waitFor('id:settings-quality');
      if (artifacts) {
        await app.wait(250);
        await app.screenshot(`${artifacts}/settings-playback.png`);
      }
      expect(app.shows('id:settings-autoplay')).toBe(true);
      await app.keyboard.press('escape');
      await app.waitFor('id:settings-playback-sheet', { state: 'gone' });
      await app.waitFor('id:settings-theme-dark');
      await app.press('id:settings-theme-dark');
      if (artifacts) {
        await app.wait(350);
        await app.screenshot(`${artifacts}/settings-dark.png`);
      }
      await app.press('id:settings-theme-light');
      await app.scroll('id:settings-content', 1000);
      await app.waitFor('id:settings-general-group');
      await app.press('id:settings-language');
      await app.waitFor('id:settings-language-sheet');
      if (artifacts) {
        await app.wait(250);
        await app.screenshot(`${artifacts}/settings-language-sheet.png`);
      }
      await app.press('id:settings-language-zh');
      await app.waitFor('id:settings-language-sheet', { state: 'gone' });
      await app.waitFor('id:settings-providers');
      await app.press('id:settings-providers');
      await app.waitFor('id:settings-sub-back');
      if (artifacts) {
        await app.wait(300);
        await app.screenshot(`${artifacts}/settings-providers.png`);
      }
      await app.press('id:settings-provider-add');
      await app.waitFor('id:settings-provider-install');
      if (artifacts) {
        await app.wait(250);
        await app.screenshot(`${artifacts}/settings-provider-install.png`);
      }
      await app.keyboard.press('escape');
      await app.waitFor('id:settings-provider-install', { state: 'gone' });
      // System back closes the settings subpage first instead of leaving settings entirely.
      await app.back();
      await app.waitFor('id:settings-content');
      expect(app.shows('id:settings-sub-back')).toBe(false);
      await app.scroll('id:settings-content', 1000);
      await app.waitFor('id:settings-local-data');
      await app.press('id:settings-local-data');
      await app.waitFor('id:settings-sub-back');
      await app.waitFor('id:settings-cache-row');
      if (artifacts) {
        await app.wait(250);
        await app.screenshot(`${artifacts}/settings-local-data.png`);
      }
      await app.press('id:settings-sub-back');
      await app.waitFor('id:settings-content');
      await app.scroll('id:settings-content', 1000);
      await app.waitFor('id:settings-diagnostics');
      await app.press('id:settings-diagnostics');
      await app.waitFor('id:settings-sub-back');
      await app.waitFor('id:settings-playback-diagnostics');
      if (artifacts) {
        await app.wait(250);
        await app.screenshot(`${artifacts}/settings-diagnostics.png`);
      }
      await app.press('id:settings-sub-back');
      await app.waitFor('id:settings-content');
      await app.press('id:settings-back');
      await app.waitFor('id:mine-scroll');
      await app.press('id:mine-about');
      await app.waitFor('id:settings-about');
      if (artifacts) {
        await app.wait(250);
        await app.screenshot(`${artifacts}/settings-about.png`);
      }
      await app.press('id:settings-sub-back');
      await app.waitFor('id:mine-scroll');

      await app.press('id:mobile-tab-library');
      await app.waitFor('id:history-page');
      await app.press('id:library-tab-following');
      await app.waitFor('id:library-following-signed-out');
      if (artifacts) {
        await app.wait(300);
        await app.screenshot(`${artifacts}/library-following-signed-out.png`);
      }

      await app.press('id:mobile-tab-home');
      await app.waitFor('id:home-scroll');
      await app.press('id:mobile-search');
      await app.waitFor('id:search-input');
      await app.waitFor('id:search-hot-list', { timeout: 30_000 });
      if (artifacts) {
        await app.wait(300);
        await app.screenshot(`${artifacts}/search-default.png`);
      }
    } finally {
      app.dispose();
    }
  }, 120_000);

  test('mobile diagnostics shows local playback summaries with mobile layout', async () => {
    const latest = {
      started_at: 1_735_000_000_000,
      recorded_at: 1_735_000_040_000,
      provider_id: 'hongguo',
      quality: '1080p',
      video_codec: 'h264',
      width: 1920,
      height: 1080,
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
    const app = await open(entry, {
      width: 390,
      height: 844,
      network: 'live',
      locale: 'zh-CN',
      storage: {
        [SETTINGS_STORAGE_KEY]: JSON.stringify({
          theme: 'light',
          mobileNavStyle: 'glass',
          language: 'zh',
        }),
        [PLAYBACK_DIAGNOSTICS_STORAGE_KEY]: JSON.stringify({
          version: 1,
          sessions: [latest, older],
        }),
      },
    });
    try {
      await app.waitFor('id:mobile-tab-mine', { timeout: 45_000 });
      await app.press('id:mobile-tab-mine');
      await app.waitFor('id:mine-settings');
      await app.press('id:mine-settings');
      await app.waitFor('id:settings-content');
      await app.scroll('id:settings-content', 1000);
      await app.waitFor('id:settings-diagnostics');
      await app.press('id:settings-diagnostics');
      await app.waitFor('id:settings-playback-diagnostic-bitrate', { timeout: 10_000 });
      await app.waitUntil(() => app.texts().some((text) => text.includes('500 毫秒')));
      expect(app.texts().some((text) => text.includes('1 Mbps'))).toBe(true);
      expect(app.texts().some((text) => text.includes('https://'))).toBe(false);
      expect(app.texts().some((text) => text.includes('sig=leak'))).toBe(false);
      if (artifacts) {
        await app.wait(250);
        await app.screenshot(`${artifacts}/settings-diagnostics-filled.png`);
      }
      await app.press('id:settings-playback-diagnostics-session-1');
      await app.waitUntil(() => app.texts().some((text) => text.includes('ERR_ACCESS_DENIED')));
      expect(app.texts().some((text) => text.includes('https://'))).toBe(false);
      expect(app.texts().some((text) => text.includes('sig=leak'))).toBe(false);
      if (artifacts) {
        await app.wait(250);
        await app.screenshot(`${artifacts}/settings-diagnostics-failed.png`);
      }
    } finally {
      app.dispose();
    }
  }, 120_000);

  test('mobile settings groups keep one section gap across pages and sheets', async () => {
    const fixture = mobileLoginFixture(true);
    const ok = (data: unknown): StubResponse => ({ body: { ok: true, data } });
    const network = (request: StubRequest): StubResponse => {
      if (new URL(request.url).pathname === '/api/v1/play/cache') {
        return ok({ used_bytes: 0, reclaimable_entries: 0 });
      }
      return fixture.network(request);
    };
    const app = await open(entry, {
      width: 390,
      height: 844,
      clock: {},
      reducedMotion: true,
      network: { '*': network, 'POST *': network },
      storage: {
        [SETTINGS_STORAGE_KEY]: JSON.stringify({
          theme: 'light',
          mobileNavStyle: 'glass',
          language: 'zh',
        }),
      },
    });
    const gapAfter = (firstId: string, secondId: string) => {
      const first = app.layout(`id:${firstId}`);
      const second = app.layout(`id:${secondId}`);
      expect(first && second).toBeTruthy();
      return second!.y - (first!.y + first!.height);
    };
    try {
      expect(SETTINGS_GROUP_GAP).toBe(20);
      await app.waitFor('id:mobile-tab-mine');
      await app.press('id:mobile-tab-mine');
      await app.waitFor('id:mine-settings');
      await app.press('id:mine-settings');
      await app.waitFor('id:settings-appearance-group');
      await app.waitFor('id:settings-playback-group');
      await app.waitFor('id:settings-general-group');
      expect(gapAfter('settings-appearance-group', 'settings-playback-group'))
        .toBe(SETTINGS_GROUP_GAP);
      expect(gapAfter('settings-playback-group', 'settings-general-group'))
        .toBe(SETTINGS_GROUP_GAP);

      await app.press('id:settings-aspect-row');
      await app.waitFor('id:settings-playback-aspect-group');
      await app.waitFor('id:settings-playback-options-group');
      expect(gapAfter('settings-playback-aspect-group', 'settings-playback-options-group'))
        .toBe(SETTINGS_GROUP_GAP);
      await app.keyboard.press('escape');
      await app.waitFor('id:settings-playback-sheet', { state: 'gone' });

      await app.press('id:settings-back');
      await app.waitFor('id:mine-scroll');
      await app.press('id:mine-account');
      await app.waitFor('id:account-summary');
      await app.waitFor('id:account-content');
      expect(gapAfter('account-summary', 'account-content')).toBe(SETTINGS_GROUP_GAP);
      await app.press('id:settings-back');
      await app.waitFor('id:mine-scroll');

      await app.press('id:mine-about');
      await app.waitFor('id:settings-about-app-group');
      await app.waitFor('id:settings-about-links-group');
      expect(gapAfter('settings-about-app-group', 'settings-about-links-group'))
        .toBe(SETTINGS_GROUP_GAP);
      await app.press('id:settings-sub-back');
      await app.waitFor('id:mine-scroll');

      await app.press('id:mine-settings');
      await app.waitFor('id:settings-content');
      await app.scroll('id:settings-content', 1000);
      await app.waitFor('id:settings-providers');
      await app.press('id:settings-providers');
      await app.waitFor('id:settings-provider-add');
      await app.waitFor('id:settings-provider-hongguo');
      expect(gapAfter('settings-provider-add', 'settings-provider-hongguo'))
        .toBe(SETTINGS_GROUP_GAP);
      await app.press('id:settings-sub-back');
      await app.waitFor('id:settings-content');
      await app.scroll('id:settings-content', 1000);
      await app.waitFor('id:settings-diagnostics');
      await app.press('id:settings-diagnostics');
      await app.waitFor('id:settings-subpage-header');
      await app.waitFor('id:settings-playback-diagnostics');
      // Web has no diagnostics host, so only the local playback group is visible; its top edge
      // still proves the subpage scroll uses the shared settings group gap.
      expect(gapAfter('settings-subpage-header', 'settings-playback-diagnostics'))
        .toBe(SETTINGS_GROUP_GAP);
      await app.press('id:settings-sub-back');
      await app.waitFor('id:settings-content');
      await app.scroll('id:settings-content', 1000);
      await app.waitFor('id:settings-local-data');
      await app.press('id:settings-local-data');
      await app.waitFor('id:settings-local-data-page');
      await app.waitFor('id:settings-cache-row');
    } finally {
      app.dispose();
    }
  }, 120_000);

  test('mobile login is a real page: cancelling stays, while header and system Back cancel an attempt only once', async () => {
    const fixture = mobileLoginFixture();
    const app = await open(entry, {
      width: 390,
      height: 844,
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
      storage: { [SETTINGS_STORAGE_KEY]: JSON.stringify({ theme: 'light', language: 'zh' }) },
    });
    try {
      await app.waitFor('id:mobile-tab-mine');
      await app.press('id:mobile-tab-mine');
      await app.waitFor('id:mine-account');
      await app.press('id:mine-account');
      await app.waitFor('id:account-login-page');
      expect(app.accessibility('id:account-login-back')?.label).toBe('返回');
      expect(app.shows('role:dialog')).toBe(false);
      expect(app.shows('id:account-summary')).toBe(false);
      await app.press('id:account-qr-start');
      await app.waitFor('请用红果短剧 App 扫码');
      await app.press('role:button[取消登录]');
      await app.waitUntil(() =>
        fixture.commands.some(({ command }) => command.action === 'cancel')
      );
      expect(app.count('id:account-login-page')).toBe(1);
      expect(fixture.commands.map(({ command }) => command.action)).toEqual(['qr_start', 'cancel']);

      await app.waitUntil(() => app.enabled('id:account-qr-start'));
      await app.press('id:account-qr-start');
      await app.waitFor('请用红果短剧 App 扫码');
      await app.press('id:account-login-back');
      await app.waitFor('id:mine-scroll');
      await app.waitFor('id:account-login-page', { state: 'gone' });
      await app.wait(2400);
      expect(app.shows('id:account-summary')).toBe(false);
      expect(fixture.commands.map(({ command }) => command.action)).toEqual([
        'qr_start',
        'cancel',
        'qr_start',
        'cancel',
      ]);
      expect(
        fixture.commands.filter(({ command }) => command.action === 'cancel').map(({ command }) =>
          command
        ),
      ).toEqual([
        { action: 'cancel', id: 'mobile-attempt-1' },
        { action: 'cancel', id: 'mobile-attempt-2' },
      ]);

      await app.press('id:mine-account');
      await app.waitFor('id:account-login-page');
      await app.press('id:account-qr-start');
      await app.waitFor('请用红果短剧 App 扫码');
      await app.back();
      await app.waitFor('id:mine-scroll');
      await app.waitFor('id:account-login-page', { state: 'gone' });
      const profileReads = () =>
        app.requests().filter((request) => new URL(request.url).pathname === '/api/v1/account')
          .length;
      const settledReads = profileReads();
      await app.wait(2400);
      expect(profileReads()).toBe(settledReads);
      expect(fixture.commands.map(({ command }) => command.action)).toEqual([
        'qr_start',
        'cancel',
        'qr_start',
        'cancel',
        'qr_start',
        'cancel',
      ]);
      expect(fixture.commands.filter(({ command }) => command.action === 'cancel').length).toBe(3);
    } finally {
      app.dispose();
    }
  });

  test('mobile login success returns to the selected library source without cancelling or leaving a pretend account page', async () => {
    const fixture = mobileLoginFixture();
    fixture.behavior.succeed = true;
    const app = await open(entry, {
      width: 390,
      height: 844,
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
      storage: { [SETTINGS_STORAGE_KEY]: JSON.stringify({ theme: 'light', language: 'zh' }) },
    });
    try {
      await app.waitFor('id:mobile-tab-library');
      await app.press('id:mobile-tab-library');
      await app.press('id:library-tab-following');
      await app.waitFor('id:library-following-signed-out');
      await app.press('id:library-following-login');
      await app.waitFor('id:account-login-page');
      expect(app.shows('role:dialog')).toBe(false);
      await app.press('id:account-qr-start');
      await app.waitFor('请用红果短剧 App 扫码');
      await app.wait(1800);
      await app.waitFor('id:account-login-page', { state: 'gone' });
      await app.waitFor('id:library-following-empty');
      expect(app.shows('id:library-following-signed-out')).toBe(false);
      expect(app.shows('id:mine-scroll')).toBe(false);
      expect(app.shows('id:account-summary')).toBe(false);
      expect(app.count('id:navigation-page-0')).toBe(1);
      expect(app.shows('id:navigation-page-1')).toBe(false);
      expect(fixture.commands.map(({ command }) => command.action)).toEqual([
        'qr_start',
        'qr_poll',
      ]);
      const profileReads = () =>
        app.requests().filter((request) => new URL(request.url).pathname === '/api/v1/account')
          .length;
      const settledReads = profileReads();
      await app.wait(2400);
      expect(profileReads()).toBe(settledReads);
      expect(fixture.commands.map(({ command }) => command.action)).toEqual([
        'qr_start',
        'qr_poll',
      ]);

      await app.press('id:mobile-tab-mine');
      await app.waitFor('id:mine-account');
      await app.press('id:mine-account');
      // MobileAccountPage owns account-summary; its header's testID only names the back prefix.
      await app.waitFor('id:account-summary');
      await app.waitFor('id:account-logout');
      expect(app.count('id:account-summary')).toBe(1);
      expect(app.count('id:navigation-page-1')).toBe(1);
      expect(app.shows('id:navigation-page-2')).toBe(false);
      expect(app.shows('id:account-login-page')).toBe(false);
      expect(app.shows('id:settings-page')).toBe(false);
      await app.press('id:settings-back');
      await app.waitFor('id:mine-scroll');
      expect(app.count('id:navigation-page-0')).toBe(1);
      expect(app.shows('id:navigation-page-1')).toBe(false);
      expect(app.shows('id:account-summary')).toBe(false);
      expect(fixture.commands.some(({ command }) => command.action === 'cancel')).toBe(false);
    } finally {
      app.dispose();
    }
  });

  test('mobile account retains its source across login Back and success, with no double pop or cancellation on completion', async () => {
    const fixture = mobileLoginFixture(true);
    const app = await open(entry, {
      width: 390,
      height: 844,
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
      storage: { [SETTINGS_STORAGE_KEY]: JSON.stringify({ theme: 'light', language: 'zh' }) },
    });
    try {
      await app.waitFor('id:mobile-tab-mine');
      await app.press('id:mobile-tab-mine');
      await app.press('id:mine-account');
      await app.waitFor('id:account-summary');
      expect(app.count('id:navigation-page-1')).toBe(1);
      expect(app.shows('id:navigation-page-2')).toBe(false);
      await app.waitUntil(() => app.enabled('id:account-logout'));
      await app.press('id:account-logout');
      await app.waitUntil(() => app.enabled('id:account-login-open'));
      await app.press('id:account-login-open');
      await app.waitFor('id:account-login-page');
      expect(app.count('id:navigation-page-2')).toBe(1);
      expect(app.shows('id:account-summary')).toBe(false);
      await app.press('id:account-qr-start');
      await app.waitFor('请用红果短剧 App 扫码');
      await app.press('id:account-login-back');
      await app.waitFor('id:account-summary');
      await app.waitFor('id:account-login-page', { state: 'gone' });
      expect(app.count('id:account-summary')).toBe(1);
      expect(app.count('id:navigation-page-1')).toBe(1);
      expect(app.shows('id:navigation-page-2')).toBe(false);
      await app.waitUntil(() => app.enabled('id:account-login-open'));
      expect(fixture.commands.map(({ command }) => command.action)).toEqual([
        'logout',
        'qr_start',
        'cancel',
      ]);

      fixture.behavior.succeed = true;
      await app.press('id:account-login-open');
      await app.waitFor('id:account-login-page');
      await app.press('id:account-qr-start');
      await app.waitFor('请用红果短剧 App 扫码');
      await app.wait(1800);
      await app.waitFor('id:account-login-page', { state: 'gone' });
      await app.waitFor('id:account-logout');
      expect(app.count('id:account-summary')).toBe(1);
      expect(app.count('id:navigation-page-1')).toBe(1);
      expect(app.shows('id:navigation-page-2')).toBe(false);
      expect(app.shows('role:dialog')).toBe(false);
      expect(fixture.commands.map(({ command }) => command.action)).toEqual([
        'logout',
        'qr_start',
        'cancel',
        'qr_start',
        'qr_poll',
      ]);
      await app.press('id:settings-back');
      await app.waitFor('id:mine-scroll');
      await app.wait(2400);
      expect(app.count('id:navigation-page-0')).toBe(1);
      expect(app.shows('id:navigation-page-1')).toBe(false);
      expect(app.shows('id:account-summary')).toBe(false);
      expect(app.shows('id:account-login-page')).toBe(false);
      expect(
        fixture.commands.filter(({ command }) => command.action === 'cancel').map(({ command }) =>
          command
        ),
      ).toEqual([
        { action: 'cancel', id: 'mobile-attempt-1' },
      ]);
    } finally {
      app.dispose();
    }
  });

  test('mobile enlarged text dark detail, library and stats stay readable', async () => {
    const app = await open(entry, {
      width: 360,
      height: 800,
      network: 'live',
      locale: 'zh-CN',
      colorScheme: 'dark',
      reducedMotion: true,
      fontScale: 1.35,
      storage: {
        [SETTINGS_STORAGE_KEY]: JSON.stringify({
          theme: 'dark',
          mobileNavStyle: 'glass',
          language: 'zh',
        }),
      },
    });
    try {
      await app.waitFor('id:home-hero-detail', { timeout: 45_000 });
      await app.press('id:home-hero-detail');
      await app.waitFor('id:detail-watch', { timeout: 45_000 });
      try {
        await app.waitFor('id:detail-episode-grid', { timeout: 6000 });
      } catch {
        // Upstream detail can be unavailable; the capture records the real state.
      }
      await app.wait(1400);
      expect(app.layout('id:detail-watch')?.clipped).toBe(false);
      expect(app.layout('id:detail-favorite-action')?.clipped).toBe(false);
      expect(app.layout('id:detail-follow')?.clipped).toBe(false);
      if (artifacts) await app.screenshot(`${artifacts}/detail-dark-enlarged.png`);
      await app.press('id:detail-back');
      await app.waitFor('id:home-scroll');
      await app.press('id:mobile-tab-library');
      await app.waitFor('id:history-page');
      await app.waitFor('id:library-empty');
      expect(app.shows('id:library-stats-summary')).toBe(false);
      if (artifacts) {
        await app.wait(300);
        await app.screenshot(`${artifacts}/library-dark-enlarged.png`);
      }
      await app.press('id:mobile-tab-mine');
      await app.waitFor('id:mine-scroll');
      await app.scroll('id:mine-scroll', 420);
      await app.press('id:mine-stats');
      await app.waitFor('id:stats-hero');
      expect(app.layout('id:stats-today')?.clipped).toBe(false);
      expect(app.layout('id:stats-streak')?.clipped).toBe(false);
      expect(app.layout('id:stats-total')?.clipped).toBe(false);
      if (artifacts) {
        await app.wait(400);
        await app.screenshot(`${artifacts}/stats-dark-enlarged.png`);
      }
      await app.press('id:stats-back');
      await app.waitFor('id:mine-scroll');
      await app.scroll('id:mine-scroll', 420);
      await app.press('id:mine-account');
      await app.waitFor('id:account-login-page', { timeout: 20_000 });
      expect(app.accessibility('id:account-login-back')?.label).toBe('返回');
      expect(app.shows('role:dialog')).toBe(false);
      if (artifacts) {
        await app.wait(350);
        await app.screenshot(`${artifacts}/login-qr-dark-enlarged.png`);
      }
      await app.press('id:account-method-phone');
      await app.waitFor('id:account-phone');
      expect(app.layout('id:account-phone')?.clipped).toBe(false);
      if (artifacts) {
        await app.wait(300);
        await app.screenshot(`${artifacts}/login-phone-dark-enlarged.png`);
      }
    } finally {
      app.dispose();
    }
  }, 120_000);
}
