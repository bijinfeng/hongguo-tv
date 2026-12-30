import { expect, test } from 'nsh/test';
import { SLOW_REVEAL_DELAY } from '../../ui/src/layout';
import { tvInsets } from '../src/tv/layout';
import { open } from './open';

const OPENING = '正在打开…';
const STARTUP_ERROR = '加载失败：记录暂时无法读写，请检查可用空间和访问权限后重试';

function startupHost(scenario: string, locale: 'en' | 'zh' = 'zh') {
  return {
    params: {
      preview: 'native-startup',
      scenario,
      locale,
      presentation: true,
    },
  };
}

export function registerTvStartupScreenTests(
  entry = './SuitePreview.tsx',
  artifacts?: string,
) {
  test('TV startup title card keeps its brand position across failure and retries with Enter', async () => {
    const app = await open(entry, {
      width: 960,
      height: 540,
      platform: 'macos',
      colorScheme: 'light',
      reducedMotion: true,
      clock: {},
      host: startupHost('delayed-failure'),
    });
    try {
      await app.waitFor('id:native-startup');
      await app.waitFor(OPENING);
      expect(app.shows('id:native-startup-retry')).toBe(false);
      expect(app.shows('id:native-startup-progress')).toBe(false);
      const logo = app.layout('id:native-startup-logo')!;
      expect(logo.width).toBe(64);
      expect(logo.height).toBe(64);
      const lockup = app.layout('label:红果短剧')!;
      expect(Math.abs(lockup.x + lockup.width / 2 - 480)).toBeLessThanOrEqual(1);
      expect(logo.x).toBe(lockup.x);
      const busy = app.accessibility('id:native-startup');
      expect(busy?.busy).toBe(true);
      expect(busy?.label ?? busy?.name).toBe(OPENING);
      if (artifacts) await app.screenshot(`${artifacts}/startup-tv-quiet-light.png`);
      // A quick open never shows the rail; a wait past the threshold reveals it.
      await app.wait(SLOW_REVEAL_DELAY - 150);
      expect(app.shows('id:native-startup-progress')).toBe(false);
      await app.wait(250);
      await app.waitFor('id:native-startup-progress');
      const rail = app.layout('id:native-startup-progress')!;
      expect(rail.width).toBe(240);
      expect(rail.height).toBe(2);
      if (artifacts) await app.screenshot(`${artifacts}/startup-tv-loading-light.png`);
      await app.host.send('startup-fail', null);
      await app.waitFor(STARTUP_ERROR);
      const failedLogo = app.layout('id:native-startup-logo')!;
      expect(failedLogo.x).toBe(logo.x);
      expect(failedLogo.y).toBe(logo.y);
      expect(failedLogo.width).toBe(logo.width);
      expect(failedLogo.height).toBe(logo.height);
      expect(app.shows('id:native-startup-progress')).toBe(false);
      expect(app.accessibility('id:native-startup-error')?.role).toBe('alert');
      const retry = app.layout('id:native-startup-retry')!;
      expect(retry.height).toBe(40);
      expect(retry.clipped).toBe(false);
      // The error hands remote focus to retry; Enter activates it without moving focus first.
      await app.wait(50);
      if (artifacts) await app.screenshot(`${artifacts}/startup-tv-error-light.png`);
      await app.keyboard.press('enter');
      await app.waitFor('id:app-tv');
      expect(app.shows('id:native-startup')).toBe(false);
      expect(app.requests().some((request) => request.url.includes('/api/v1'))).toBe(false);
    } finally {
      app.dispose();
    }
  });

  test('TV startup keeps the compact safe frame and large text reachable', async () => {
    const app = await open(entry, {
      width: 800,
      height: 450,
      platform: 'macos',
      colorScheme: 'dark',
      reducedMotion: true,
      fontScale: 1.3,
      clock: {},
      host: startupHost('delayed-failure'),
    });
    try {
      await app.waitFor(OPENING);
      expect(app.shows('id:native-startup-progress')).toBe(false);
      if (artifacts) await app.screenshot(`${artifacts}/startup-tv-quiet-dark.png`);
      await app.wait(SLOW_REVEAL_DELAY - 150);
      expect(app.shows('id:native-startup-progress')).toBe(false);
      await app.wait(250);
      await app.waitFor('id:native-startup-progress');
      if (artifacts) await app.screenshot(`${artifacts}/startup-tv-loading-dark.png`);
      await app.host.send('startup-fail', null);
      await app.waitFor(STARTUP_ERROR);
      const insets = tvInsets(false, { top: 0, right: 0, bottom: 0, left: 0 });
      const logo = app.layout('id:native-startup-logo')!;
      const error = app.layout('id:native-startup-error')!;
      const retry = app.layout('id:native-startup-retry')!;
      expect(logo.x).toBeGreaterThanOrEqual(insets.left);
      expect(logo.x + logo.width).toBeLessThanOrEqual(800 - insets.right);
      expect(logo.y).toBeGreaterThanOrEqual(insets.top);
      expect(error.clipped).toBe(false);
      expect(retry.clipped).toBe(false);
      expect(retry.y + retry.height).toBeLessThanOrEqual(450 - insets.bottom);
      expect(app.viewStyle('id:native-startup')?.backgroundColor).not.toBeUndefined();
      await app.wait(50);
      if (artifacts) await app.screenshot(`${artifacts}/startup-tv-error-dark.png`);
    } finally {
      app.dispose();
    }
  });

  test('TV startup reveals the progress rail with motion after a slow wait', async () => {
    const app = await open(entry, {
      width: 960,
      height: 540,
      platform: 'macos',
      colorScheme: 'light',
      reducedMotion: false,
      clock: {},
      host: startupHost('late'),
    });
    try {
      await app.waitFor(OPENING);
      await app.waitFor('id:native-startup-progress');
      await app.wait(250);
      const rail = app.layout('id:native-startup-progress')!;
      expect(rail.width).toBe(240);
      expect(rail.height).toBe(2);
      if (artifacts) await app.screenshot(`${artifacts}/startup-tv-loading-motion-light.png`);
    } finally {
      app.dispose();
    }
  });
}

export function registerMobileStartupScreenTests(
  entry = './SuitePreview.tsx',
  artifacts?: string,
) {
  test('mobile startup centers the editorial cover and keeps the brand fixed on failure', async () => {
    const app = await open(entry, {
      width: 390,
      height: 844,
      colorScheme: 'light',
      reducedMotion: true,
      clock: {},
      host: startupHost('delayed-failure'),
    });
    try {
      await app.waitFor('id:native-startup');
      await app.waitFor('id:native-startup-brand');
      await app.waitFor(OPENING);
      expect(app.shows('id:native-startup-retry')).toBe(false);
      expect(app.shows('id:native-startup-progress')).toBe(false);
      const brand = app.layout('id:native-startup-brand')!;
      expect(Math.abs(brand.x + brand.width / 2 - 195)).toBeLessThanOrEqual(1);
      const busy = app.accessibility('id:native-startup');
      expect(busy?.busy).toBe(true);
      expect(busy?.label ?? busy?.name).toBe(OPENING);
      if (artifacts) await app.screenshot(`${artifacts}/startup-mobile-quiet-light.png`);
      await app.wait(SLOW_REVEAL_DELAY - 150);
      expect(app.shows('id:native-startup-progress')).toBe(false);
      await app.wait(250);
      await app.waitFor('id:native-startup-progress');
      const rail = app.layout('id:native-startup-progress')!;
      expect(rail.x).toBe(24);
      expect(rail.width).toBe(342);
      expect(rail.height).toBe(2);
      expect(rail.y + rail.height).toBe(820);
      if (artifacts) await app.screenshot(`${artifacts}/startup-mobile-loading-light.png`);
      await app.host.send('startup-fail', null);
      await app.waitFor(STARTUP_ERROR);
      const failedBrand = app.layout('id:native-startup-brand')!;
      expect(failedBrand.x).toBe(brand.x);
      expect(failedBrand.y).toBe(brand.y);
      expect(failedBrand.width).toBe(brand.width);
      expect(failedBrand.height).toBe(brand.height);
      expect(app.shows('id:native-startup-progress')).toBe(false);
      expect(app.accessibility('id:native-startup-error')?.role).toBe('alert');
      const retry = app.layout('id:native-startup-retry')!;
      expect(retry.height).toBe(48);
      expect(retry.clipped).toBe(false);
      if (artifacts) await app.screenshot(`${artifacts}/startup-mobile-error-light.png`);
      await app.press('id:native-startup-retry');
      await app.waitFor('id:app-mobile');
      expect(app.requests().some((request) => request.url.includes('/api/v1'))).toBe(false);
    } finally {
      app.dispose();
    }
  });

  test('mobile startup follows the theme and keeps reduced-motion loading legible', async () => {
    const app = await open(entry, {
      width: 390,
      height: 844,
      colorScheme: 'dark',
      reducedMotion: true,
      clock: {},
      host: startupHost('late'),
    });
    try {
      await app.waitFor(OPENING);
      expect(app.shows('id:native-startup-progress')).toBe(false);
      const dark = app.viewStyle('id:native-startup')?.backgroundColor;
      expect(dark).not.toBeUndefined();
      if (artifacts) await app.screenshot(`${artifacts}/startup-mobile-quiet-dark.png`);
      await app.wait(SLOW_REVEAL_DELAY + 100);
      await app.waitFor('id:native-startup-progress');
      expect(app.layout('id:native-startup-progress')?.height).toBe(2);
      if (artifacts) await app.screenshot(`${artifacts}/startup-mobile-loading-dark.png`);
      await app.setColorScheme('light');
      await app.waitUntil(() => app.viewStyle('id:native-startup')?.backgroundColor !== dark);
      expect(app.shows('id:native-startup-retry')).toBe(false);
    } finally {
      app.dispose();
    }
  });

  test('mobile startup respects safe areas, large text and landscape scrolling', async () => {
    const portrait = await open(entry, {
      width: 360,
      height: 800,
      colorScheme: 'dark',
      reducedMotion: true,
      fontScale: 1.35,
      safeArea: { top: 47, right: 0, bottom: 34, left: 0 },
      clock: {},
      host: startupHost('failure'),
    });
    try {
      await portrait.waitFor(STARTUP_ERROR);
      expect(portrait.shows('id:native-startup-progress')).toBe(false);
      const brand = portrait.layout('id:native-startup-brand')!;
      const error = portrait.layout('id:native-startup-error')!;
      const retry = portrait.layout('id:native-startup-retry')!;
      expect(brand.y).toBeGreaterThanOrEqual(47);
      expect(error.clipped).toBe(false);
      expect(retry.height).toBe(48);
      expect(retry.clipped).toBe(false);
      if (artifacts) {
        await portrait.screenshot(`${artifacts}/startup-mobile-error-large-safe-dark.png`);
      }
    } finally {
      portrait.dispose();
    }
    const landscape = await open(entry, {
      width: 844,
      height: 390,
      colorScheme: 'dark',
      reducedMotion: true,
      fontScale: 1.35,
      safeArea: { top: 0, right: 44, bottom: 0, left: 44 },
      clock: {},
      host: startupHost('failure'),
    });
    try {
      await landscape.waitFor(STARTUP_ERROR);
      expect(landscape.shows('id:native-startup-progress')).toBe(false);
      const brand = landscape.layout('id:native-startup-brand')!;
      expect(brand.x).toBeGreaterThanOrEqual(44);
      expect(brand.x + brand.width).toBeLessThanOrEqual(800);
      await landscape.scroll('id:native-startup-scroll', 1000);
      await landscape.waitUntil(() =>
        landscape.layout('id:native-startup-retry')?.clipped === false
      );
      const retry = landscape.layout('id:native-startup-retry')!;
      expect(retry.y + retry.height).toBeLessThanOrEqual(390);
      if (artifacts) {
        await landscape.screenshot(`${artifacts}/startup-mobile-error-landscape-dark.png`);
      }
    } finally {
      landscape.dispose();
    }
  });

  test('mobile startup keeps the English error readable on a narrow screen', async () => {
    const app = await open(entry, {
      width: 320,
      height: 640,
      colorScheme: 'light',
      reducedMotion: true,
      fontScale: 1.35,
      clock: {},
      host: startupHost('failure', 'en'),
    });
    try {
      await app.waitFor(
        "Couldn't load: Saved data can't be read or written right now. Check available space and permissions, then try again.",
      );
      await app.scroll('id:native-startup-scroll', 1000);
      await app.waitUntil(() => app.layout('id:native-startup-retry')?.clipped === false);
      expect(app.layout('id:native-startup-retry')!.height).toBe(48);
    } finally {
      app.dispose();
    }
  });
}
