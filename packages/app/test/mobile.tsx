import { expect, test } from 'nsh/test';
import { SETTINGS_STORAGE_KEY } from '../src/settings';
import { open } from './open';
import { registerMobileNavigationTests } from './mobile-navigation';
import { registerMobileComponentTests } from './mobile-components';
import { registerMobilePlayerTests } from './mobile-player';
import { registerMobileSecondaryTests } from './mobile-secondary';
import { registerMobileLibraryTests } from './mobile-library';
import { registerMobileStartupScreenTests } from './startup-screen';

type Options = { locale?: 'zh-CN' | 'en-US' };

export function registerMobileTests(
  entry = './App.tsx',
  artifacts?: string,
  options: Options = {},
) {
  const locale = options.locale ?? 'zh-CN';
  const cleanStorage = (theme: 'system' | 'light' = 'system') => ({
    [SETTINGS_STORAGE_KEY]: JSON.stringify({
      theme,
      mobileNavStyle: 'glass',
      language: locale === 'en-US' ? 'en' : 'zh',
    }),
  });
  if (locale === 'zh-CN') {
    registerMobileNavigationTests();
    registerMobileComponentTests(artifacts);
    registerMobilePlayerTests(entry, artifacts);
    registerMobileSecondaryTests(entry, artifacts);
    registerMobileLibraryTests(entry, artifacts);
    registerMobileStartupScreenTests('./SuitePreview.tsx', artifacts);
  }
  for (const [width, height] of [[390, 844], [360, 800], [844, 390]] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      for (const reducedMotion of [false, true]) {
        for (const fontScale of [1, 1.35]) {
          const name = `${width}x${height}-${colorScheme}-${locale}-${
            reducedMotion ? 'reduced' : 'motion'
          }-${fontScale}`;
          test(`mobile home navigation appearance ${name}`, async () => {
            const app = await open(entry, {
              width,
              height,
              colorScheme,
              locale,
              reducedMotion,
              fontScale,
              network: 'live',
              storage: cleanStorage(),
            });
            try {
              await app.waitFor('id:app-mobile');
              await app.waitFor('id:home-hero-detail', { timeout: 45_000 });
              expect(app.shows('id:app-desktop')).toBe(false);
              expect(app.shows('id:app-tv')).toBe(false);
              if (width === 844 && height === 390) {
                expect(app.shows('id:mobile-navigation-rail')).toBe(true);
                expect(app.layout('id:home-hero-detail')?.clipped).toBe(false);
              }
              if (artifacts) {
                await new Promise((resolve) => setTimeout(resolve, 1800));
                await app.screenshot(`${artifacts}/home-${name}.png`);
              }
              await app.press('id:mobile-tab-discover');
              await app.waitFor('id:discover-scroll');
              expect(app.shows('id:discover-rankings')).toBe(true);
              expect(app.shows('id:discover-calendar')).toBe(true);
              if (artifacts) {
                await new Promise((resolve) => setTimeout(resolve, 1800));
                await app.screenshot(`${artifacts}/discover-${name}.png`);
              }
              await app.press('id:mobile-tab-library');
              await app.waitFor('id:history-page');
              if (artifacts) {
                await new Promise((resolve) => setTimeout(resolve, 400));
                await app.screenshot(`${artifacts}/library-${name}.png`);
              }
              await app.press('id:mobile-tab-mine');
              await app.waitFor('id:mine-settings');
              if (artifacts) {
                await new Promise((resolve) => setTimeout(resolve, 400));
                await app.screenshot(`${artifacts}/mine-${name}.png`);
              }
              await app.press('id:mobile-tab-home');
              await app.waitFor('id:home-hero-detail');
            } finally {
              app.dispose();
            }
          }, 120_000);
        }
      }
    }
  }

  test(`mobile follows the requested app language ${locale}`, async () => {
    const app = await open(entry, {
      width: 390,
      height: 844,
      network: 'live',
      locale,
      storage: cleanStorage('light'),
    });
    try {
      await app.waitFor('id:home-hero-detail', { timeout: 45_000 });
      const expectedSearch = locale === 'en-US' ? 'Search titles' : '搜索剧名或关键词';
      const unexpectedSearch = locale === 'en-US' ? '搜索剧名或关键词' : 'Search titles';
      await app.waitUntil(() => app.texts().some((text) => text.includes(expectedSearch)));
      expect(app.texts().some((text) => text.includes(unexpectedSearch))).toBe(false);
      await app.press('id:mobile-tab-library');
      await app.waitFor('id:history-page');
      const expectedLibrary = locale === 'en-US' ? 'Library' : '片单';
      expect(app.texts().some((text) => text.includes(expectedLibrary))).toBe(true);
    } finally {
      app.dispose();
    }
  }, 90_000);

  test(`mobile search detail return uses the real Rust core ${locale}`, async () => {
    const app = await open(entry, {
      width: 390,
      height: 844,
      network: 'live',
      locale,
      storage: cleanStorage('light'),
    });
    try {
      await app.waitFor('id:home-hero-detail', { timeout: 45_000 });
      await app.press('id:home-hero-detail');
      await app.waitFor('id:detail-watch', { timeout: 45_000 });
      expect(app.shows('id:mobile-navigation')).toBe(false);
      if (artifacts) {
        // Upstream detail can be unavailable; the capture records whichever real state arrives.
        let loaded = false;
        try {
          await app.waitFor('id:detail-episode-grid', { timeout: 6000 });
          loaded = true;
        } catch {
          // Keep the real failure state visible instead of failing the whole flow.
        }
        await new Promise((resolve) => setTimeout(resolve, 1600));
        await app.screenshot(`${artifacts}/detail-${locale}.png`);
        if (loaded) {
          await app.scroll('id:detail-scroll', 540);
          await new Promise((resolve) => setTimeout(resolve, 500));
          await app.screenshot(`${artifacts}/detail-scrolled-${locale}.png`);
          await app.scroll('id:detail-scroll', -2000);
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
      }
      await app.press('id:detail-back');
      await app.waitFor('id:mobile-search');
      await app.press('id:mobile-search');
      await app.waitFor('id:search-input');
      await app.type('id:search-input', '重生');
      await app.press('id:search-submit');
      await app.waitFor('id:results-grid >> role:button >> nth=0', { timeout: 45_000 });
      if (artifacts) {
        await new Promise((resolve) => setTimeout(resolve, 2600));
        await app.screenshot(`${artifacts}/search-${locale}.png`);
      }
      await app.press('id:results-grid >> role:button >> nth=0');
      await app.waitFor('id:detail-watch', { timeout: 45_000 });
      await app.press('id:detail-back');
      await app.waitFor('id:search-input');
      expect(app.value('id:search-input')).toBe('重生');
      await app.press('id:search-back');
      await app.waitFor('id:home-scroll');
    } finally {
      app.dispose();
    }
  }, 120_000);

  test(`mobile settings bottom bar style stays selected and is restorable ${locale}`, async () => {
    const app = await open(entry, {
      width: 390,
      height: 844,
      network: 'live',
      locale,
      storage: cleanStorage('light'),
    });
    try {
      await app.waitFor('id:mobile-tab-mine', { timeout: 45_000 });
      await app.press('id:mobile-tab-mine');
      await app.waitFor('id:mine-settings');
      await app.press('id:mine-settings');
      await app.waitFor('id:settings-nav-style');
      expect(app.accessibility('id:settings-nav-style-glass')?.pressed).toBe('true');
      await app.press('id:settings-nav-style-classic');
      expect(app.accessibility('id:settings-nav-style-classic')?.pressed).toBe('true');
      expect(app.accessibility('id:settings-nav-style-glass')?.pressed).toBe('false');
      await app.press('id:settings-back');
      await app.waitFor('id:mine-scroll');
      await app.press('id:mobile-tab-home');
      await app.waitFor('id:home-scroll');
      await app.press('id:mobile-tab-mine');
      await app.waitFor('id:mine-settings');
      await app.press('id:mine-settings');
      await app.waitFor('id:settings-nav-style');
      expect(app.accessibility('id:settings-nav-style-classic')?.pressed).toBe('true');
      await app.press('id:settings-nav-style-glass');
      expect(app.accessibility('id:settings-nav-style-glass')?.pressed).toBe('true');
    } finally {
      app.dispose();
    }
  }, 90_000);

  test(`mobile settings account and back keep the mobile composition ${locale}`, async () => {
    const app = await open(entry, {
      width: 360,
      height: 800,
      network: 'live',
      locale,
      reducedMotion: true,
      fontScale: 1.35,
      storage: cleanStorage('light'),
    });
    try {
      await app.waitFor('id:mobile-tab-mine');
      await app.press('id:mobile-tab-mine');
      await app.waitFor('id:mine-scroll');
      await app.scroll('id:mine-scroll', 420);
      await app.press('id:mine-settings');
      await app.waitFor('id:settings-content');
      await app.waitFor('id:settings-nav-style');
      expect(app.shows('id:settings-background-playback-row')).toBe(false);
      if (artifacts) await app.screenshot(`${artifacts}/settings-${locale}.png`);
      await app.press('id:settings-back');
      await app.waitFor('id:mine-account');
      await app.press('id:mine-account');
      await app.waitFor('id:account-login-page', { timeout: 20_000 });
      await app.press('id:account-login-back');
      await app.waitFor('id:mine-scroll');
      await app.waitFor('id:mine-scroll');
    } finally {
      app.dispose();
    }
  }, 90_000);
}
