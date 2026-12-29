import { expect } from 'nsh/test';
import { open } from './open';
import { hostTests, type TestMode } from './host-tests';
import { SETTINGS_STORAGE_KEY } from '../src/settings';

export function registerBackgroundPlaybackTests(preview: string, mode: TestMode) {
  const { shared } = hostTests(mode);
  const start = async (
    options: {
      target?: 'desktop' | 'tv' | 'mobile';
      sessionOnly?: boolean;
      supported?: boolean;
      enabled?: boolean;
      autoplayNext?: boolean;
      preparing?: boolean;
    } = {},
  ) => {
    const app = await open(preview, {
      width: 1440,
      height: 1000,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      host: { params: { preview: 'background-playback', ...options } },
      storage: {
        [SETTINGS_STORAGE_KEY]: JSON.stringify({
          backgroundPlayback: options.enabled !== false,
          autoplayNext: options.autoplayNext !== false,
        }),
      },
    });
    await app.waitFor('text:prepare:456');
    if (!options.preparing) {
      await app.waitFor('id:background-media');
      await app.press('id:background-load');
    }
    return app;
  };
  const calls = (app: Awaited<ReturnType<typeof open>>) =>
    app.texts().find((value) => value.startsWith('prepare:'));

  shared('playback lifecycle pause stops the session without a product input handler', async () => {
    const app = await start({ target: 'mobile', sessionOnly: true });
    expect(app.texts().includes('playing')).toBe(true);
    await app.press('id:background-progress');
    await app.press('id:background-progress');
    await app.press('id:background-update');
    await app.waitFor('text:update:ready');
    expect(app.texts().includes('paused')).toBe(true);
    expect(app.texts().some((value) => value.includes('"position":20'))).toBe(true);
    await app.press('id:background-end');
    await app.wait(200);
    expect(calls(app)).toBe('prepare:456');
  });

  shared('playback lifecycle pause cancels pending automatic media recovery', async () => {
    const app = await start({ target: 'mobile', sessionOnly: true });
    await app.press('id:background-recoverable-error');
    await app.press('id:background-update');
    await app.waitFor('text:update:ready');
    await app.wait(2000);
    expect(calls(app)).toBe('prepare:456');
    expect(app.texts().includes('paused')).toBe(true);
  });

  shared(
    'player buffering intent retains media in background without fabricated checkpoints',
    async () => {
      const app = await start();
      await app.press('id:background-buffer');
      await app.setLifecycle('background');
      await app.wait(6000);
      expect(calls(app)).toBe('prepare:456');
      expect(app.count('id:background-media')).toBe(1);
      expect(app.texts().includes('history:[]')).toBe(true);
      await app.press('id:background-buffered');
      await app.press('id:background-progress');
      await app.press('id:background-progress');
      await app.waitUntil(() => app.texts().some((value) => value.includes('"position":20')));
      await app.setLifecycle('active');
      expect(calls(app)).toBe('prepare:456');
    },
  );

  shared(
    'player background retention keeps its representation, progress and return without a new prepare',
    async () => {
      const app = await start();
      await app.setLifecycle('inactive');
      expect(calls(app)).toBe('prepare:456');
      await app.setLifecycle('background');
      expect(app.count('id:background-media')).toBe(1);
      await app.press('id:background-progress');
      await app.press('id:background-progress');
      await app.waitUntil(() => app.texts().some((value) => value.includes('"position":20')));
      await app.press('id:background-frozen');
      await app.wait(6000);
      expect(calls(app)).toBe('prepare:456');
      await app.setLifecycle('active');
      expect(calls(app)).toBe('prepare:456');
      await app.press('id:background-leave');
      await app.waitUntil(() => calls(app) === 'prepare:456,release');
    },
  );

  shared('player keeps desktop audio session separate from TV background pause', async () => {
    const desktop = await start();
    await desktop.waitFor('id:background-media');
    expect(desktop.texts().includes('playback')).toBe(true);
  });

  for (const options of [{ enabled: false }, { supported: false }, { target: 'tv' as const }]) {
    shared(`player background pause remains mandatory for ${JSON.stringify(options)}`, async () => {
      const app = await start(options);
      await app.setLifecycle('inactive');
      expect(app.count('id:background-media')).toBe(1);
      if (options.target === 'tv') expect(app.texts().includes('default')).toBe(true);
      await app.setLifecycle('background');
      expect(app.count('id:background-media')).toBe(0);
      await app.waitUntil(() => calls(app) === 'prepare:456,release');
      await app.setLifecycle('active');
      await app.waitFor('id:background-media');
      expect(calls(app)).toBe('prepare:456,release,prepare:456');
      expect(app.texts().includes('paused')).toBe(true);
    });
  }

  shared(
    'player preparing intent retains its lease and turning the preference off releases it',
    async () => {
      const app = await start({ preparing: true });
      await app.setLifecycle('background');
      await app.press('id:background-finish');
      await app.waitFor('id:background-media');
      expect(calls(app)).toBe('prepare:456');
      await app.press('id:background-disable');
      await app.waitUntil(() => calls(app) === 'prepare:456,release');
      expect(app.count('id:background-media')).toBe(0);
    },
  );

  shared(
    'player paused intent never starts when hidden even with background playback enabled',
    async () => {
      const app = await start();
      await app.press('暂停');
      await app.setLifecycle('background');
      await app.waitUntil(() => calls(app) === 'prepare:456,release');
      await app.setLifecycle('active');
      await app.waitFor('id:background-media');
      expect(app.texts().includes('paused')).toBe(true);
    },
  );

  for (const autoplayNext of [true, false]) {
    shared(
      `player background completion respects same-season autoplay ${autoplayNext} and never crosses seasons`,
      async () => {
        const app = await start({ autoplayNext });
        await app.setLifecycle('background');
        await app.press('id:background-end');
        if (autoplayNext) {
          await app.waitUntil(() => calls(app)?.includes('prepare:457') === true);
          await app.press('id:background-load');
          await app.press('id:background-end');
        }
        const before = calls(app);
        await app.wait(2000);
        expect(calls(app)).toBe(before);
        expect(app.texts().includes('paused')).toBe(true);
        await app.setLifecycle('active');
        expect(calls(app)).toBe(before);
      },
    );
  }

  shared(
    'player background media errors return as recoverable failure without an automatic hidden retry',
    async () => {
      const app = await start();
      await app.setLifecycle('background');
      await app.press('id:background-error');
      await app.wait(2000);
      expect(calls(app)).toBe('prepare:456');
      await app.setLifecycle('active');
      await app.waitFor('id:player-retry');
      expect(calls(app)).toBe('prepare:456');
      expect(app.texts().includes('paused')).toBe(true);
    },
  );
}
