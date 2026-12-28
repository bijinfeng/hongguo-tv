import { expect, test } from 'nsh/test';
import { SETTINGS_STORAGE_KEY } from '../src/settings';
import { PLAYBACK_DIAGNOSTICS_STORAGE_KEY } from '../src/playback-diagnostics';
import { open } from './open';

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
      await app.press('role:button[系列剧]');
      await app.press('id:rankings-filter-done');
      await app.waitFor('id:rankings-filter-sheet', { state: 'gone' });
      await app.waitFor('id:rankings-filter-summary');
      expect(app.texts().some((text) => text.includes('系列剧'))).toBe(true);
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

      await app.press('id:mine-notifications');
      await app.waitFor('id:notifications-signed-out');
      if (artifacts) {
        await app.wait(300);
        await app.screenshot(`${artifacts}/notifications-signed-out.png`);
      }
      await app.press('id:notifications-back');
      await app.waitFor('id:mine-scroll');

      await app.press('id:mine-reservations');
      await app.waitFor('id:reservations-signed-out');
      if (artifacts) {
        await app.wait(300);
        await app.screenshot(`${artifacts}/reservations-signed-out.png`);
      }
      await app.press('id:reservations-back');
      await app.waitFor('id:mine-scroll');

      await app.press('id:mine-account');
      await app.waitFor('id:account-login-open', { timeout: 20_000 });
      if (artifacts) {
        await app.wait(300);
        await app.screenshot(`${artifacts}/account.png`);
      }
      await app.press('id:account-login-open');
      await app.waitFor('id:account-login-dialog');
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
      await app.keyboard.press('escape');
      await app.waitFor('id:account-login-dialog', { state: 'gone' });
      await app.press('id:settings-back');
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
      await app.scroll('id:settings-content', 1000);
      await app.waitFor('id:settings-about-links');
      await app.press('id:settings-about-links');
      await app.waitFor('id:settings-sub-back');
      await app.waitFor('id:settings-about');
      if (artifacts) {
        await app.wait(250);
        await app.screenshot(`${artifacts}/settings-about.png`);
      }
      await app.press('id:settings-sub-back');
      await app.waitFor('id:settings-content');
      await app.press('id:settings-back');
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
      await app.waitFor('id:account-login-open', { timeout: 20_000 });
      await app.press('id:account-login-open');
      await app.waitFor('id:account-login-dialog');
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
