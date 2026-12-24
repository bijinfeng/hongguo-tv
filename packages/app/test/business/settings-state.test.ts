import { locale } from 'nsh';
import { setLocale } from 'nsh/i18n';
import { expect, test } from 'nsh/test';
import type { LanguagePreference } from '../../src/i18n';
import {
  createSettings,
  type Preferences,
  SETTINGS_STORAGE_KEY,
  type ThemeMode,
} from '../../src/settings';
import { deferred, settle, withLocale } from './support';

async function acceptedRetry(reset: boolean) {
  let stored = JSON.stringify({ backgroundPlayback: reset, defaultRate: '2' });
  const pending = deferred();
  const failures = new Set([1]);
  const writes: Preferences[] = [];
  const state = createSettings({
    storage: {
      getItem: async () => stored,
      setItem: async (_key, raw) => {
        writes.push(JSON.parse(raw));
        const attempt = writes.length;
        if (attempt === 2) await pending.promise;
        if (failures.has(attempt)) throw new Error('disk failure');
        stored = raw;
      },
    },
  });
  await settle();
  if (reset) state.reset();
  else state.setBackgroundPlayback(true);
  await state.flush();
  expect(state.backgroundPlayback()).toBe(reset);
  state.retry();
  await settle();
  expect(writes.length).toBe(2);
  return { state, pending, failures, writes, stored: (): Preferences => JSON.parse(stored) };
}

export function registerSettingsStateTests() {
  for (const reset of [false, true]) {
    test(`settings accepted retry keeps ${reset ? 'reset' : 'toggle'} through an unrelated queued save`, async () => {
      const run = await acceptedRetry(reset);
      run.state.setDefaultRate('1.5');
      run.pending.resolve();
      await run.state.flush();
      expect(run.writes.map((values) => values.backgroundPlayback)).toEqual([
        !reset,
        !reset,
        !reset,
      ]);
      expect(run.state.backgroundPlayback()).toBe(!reset);
      expect(run.stored()).toMatchObject({ backgroundPlayback: !reset, defaultRate: '1.5' });
      expect(run.state.error()).toBe('');
    });

    test(`settings accepted retry allows a newer ${reset ? 'reset' : 'toggle'} field choice`, async () => {
      const run = await acceptedRetry(reset);
      run.state.setBackgroundPlayback(reset);
      run.state.setDefaultRate('1.5');
      run.pending.resolve();
      await run.state.flush();
      run.state.retry();
      await run.state.flush();
      expect(run.state.backgroundPlayback()).toBe(reset);
      expect(run.stored()).toMatchObject({ backgroundPlayback: reset, defaultRate: '1.5' });
      expect(run.state.error()).toBe('');
    });
  }

  test('settings accepted retry yields to a new reset without losing the later rate', async () => {
    const run = await acceptedRetry(false);
    run.state.reset();
    run.state.setDefaultRate('1.5');
    run.pending.resolve();
    await run.state.flush();
    run.state.retry();
    await run.state.flush();
    expect(run.stored()).toMatchObject({ backgroundPlayback: false, defaultRate: '1.5' });
    expect(run.state.error()).toBe('');
  });

  test('settings accepted retry survives its old write failing before a newer unrelated success', async () => {
    const run = await acceptedRetry(false);
    run.state.setDefaultRate('1.5');
    run.pending.reject(new Error('older retry failed'));
    await run.state.flush();
    expect(run.state.backgroundPlayback()).toBe(true);
    expect(run.stored()).toMatchObject({ backgroundPlayback: true, defaultRate: '1.5' });
    expect(run.state.error()).toBe('');
  });

  for (const olderFails of [false, true]) {
    test(`settings accepted retry recovers a newer failed save after the older retry ${olderFails ? 'fails' : 'succeeds'}`, async () => {
      const run = await acceptedRetry(false);
      run.failures.add(3);
      run.state.setDefaultRate('1.5');
      if (olderFails) run.pending.reject(new Error('older retry failed'));
      else run.pending.resolve();
      await run.state.flush();
      expect(run.state.backgroundPlayback()).toBe(!olderFails);
      expect(run.state.error().length > 0).toBe(true);
      run.state.retry();
      await run.state.flush();
      expect(run.state.backgroundPlayback()).toBe(true);
      expect(run.stored()).toMatchObject({ backgroundPlayback: true, defaultRate: '1.5' });
      expect(run.state.error()).toBe('');
    });
  }

  for (const reset of [false, true]) {
    test(`settings retry boundary keeps failed ${reset ? 'reset' : 'toggle'} out of unrelated saves`, async () => {
      let stored = JSON.stringify({ backgroundPlayback: reset, defaultRate: reset ? '2' : '1' });
      let fail = true;
      const state = createSettings({
        storage: {
          getItem: async () => stored,
          setItem: async (_key, raw) => {
            if (fail) throw new Error('disk failure');
            stored = raw;
          },
        },
      });
      await settle();
      if (reset) state.reset();
      else state.setBackgroundPlayback(true);
      await state.flush();
      expect(state.backgroundPlayback()).toBe(reset);
      fail = false;
      state.setDefaultRate('1.5');
      await state.flush();
      expect(state.backgroundPlayback()).toBe(reset);
      expect(JSON.parse(stored)).toMatchObject({ backgroundPlayback: reset, defaultRate: '1.5' });
      expect(state.error().length > 0).toBe(true);
      state.retry();
      await state.flush();
      expect(state.backgroundPlayback()).toBe(!reset);
      expect(JSON.parse(stored)).toMatchObject({ backgroundPlayback: !reset, defaultRate: '1.5' });
      expect(state.error()).toBe('');
    });

    test(`settings retry boundary forgets failed ${reset ? 'reset' : 'toggle'} after an explicit new choice`, async () => {
      let stored = JSON.stringify({ backgroundPlayback: reset });
      let fail = true;
      const state = createSettings({
        storage: {
          getItem: async () => stored,
          setItem: async (_key, raw) => {
            if (fail) throw new Error('disk failure');
            stored = raw;
          },
        },
      });
      await settle();
      if (reset) state.reset();
      else state.setBackgroundPlayback(true);
      await state.flush();
      state.setBackgroundPlayback(reset);
      fail = false;
      await state.flush();
      state.retry();
      await state.flush();
      expect(state.backgroundPlayback()).toBe(reset);
      expect(JSON.parse(stored).backgroundPlayback).toBe(reset);
      expect(state.error()).toBe('');
    });
  }

  test('settings retry boundary keeps the last confirmed snapshot when a newer queued save fails', async () => {
    let stored = JSON.stringify({ backgroundPlayback: false });
    const pending = deferred();
    let attempts = 0;
    const state = createSettings({
      storage: {
        getItem: async () => stored,
        setItem: async (_key, raw) => {
          const attempt = ++attempts;
          if (attempt === 1) await pending.promise;
          if (attempt === 2) throw new Error('later failure');
          stored = raw;
        },
      },
    });
    await settle();
    state.setBackgroundPlayback(true);
    await settle();
    state.setDefaultRate('2');
    pending.resolve();
    await state.flush();
    expect(state.backgroundPlayback()).toBe(true);
    expect(JSON.parse(stored).backgroundPlayback).toBe(true);
    expect(state.error().length > 0).toBe(true);
    state.setDefaultRate('1.5');
    await state.flush();
    state.retry();
    await state.flush();
    expect(JSON.parse(stored)).toMatchObject({ backgroundPlayback: true, defaultRate: '1.5' });
    expect(state.error()).toBe('');
  });

  test('settings retry boundary ignores an old failure while a newer selection succeeds', async () => {
    let stored = JSON.stringify({ backgroundPlayback: false });
    const pending = deferred();
    let attempts = 0;
    const state = createSettings({
      storage: {
        getItem: async () => stored,
        setItem: async (_key, raw) => {
          if (++attempts === 1) await pending.promise;
          stored = raw;
        },
      },
    });
    await settle();
    state.setBackgroundPlayback(true);
    await settle();
    state.setBackgroundPlayback(false);
    state.setDefaultRate('2');
    pending.reject(new Error('older failure'));
    await state.flush();
    state.retry();
    await state.flush();
    expect(state.backgroundPlayback()).toBe(false);
    expect(JSON.parse(stored)).toMatchObject({ backgroundPlayback: false, defaultRate: '2' });
    expect(state.error()).toBe('');
  });

  test('settings compound failures restore confirmed background and retry the full intent', async () => {
    let stored = JSON.stringify({ backgroundPlayback: false, defaultRate: '1' });
    let fail = true;
    const state = createSettings({
      storage: {
        getItem: async () => stored,
        setItem: async (_key, raw) => {
          if (fail) throw new Error('disk failure');
          stored = raw;
        },
      },
    });
    await settle();
    state.setBackgroundPlayback(true);
    state.setDefaultRate('2');
    await state.flush();
    expect(state.backgroundPlayback()).toBe(false);
    expect(state.defaultRate()).toBe('2');
    expect(state.failedKey()).toBe('defaultRate');
    fail = false;
    state.retry();
    await state.flush();
    expect(state.backgroundPlayback()).toBe(true);
    expect(JSON.parse(stored).backgroundPlayback).toBe(true);
    expect(JSON.parse(stored).defaultRate).toBe('2');
    expect(state.error()).toBe('');
  });

  test('settings failed reset restores confirmed background and retries defaults', async () => {
    let stored = JSON.stringify({ backgroundPlayback: true, defaultRate: '2' });
    let fail = true;
    const state = createSettings({
      storage: {
        getItem: async () => stored,
        setItem: async (_key, raw) => {
          if (fail) throw new Error('disk failure');
          stored = raw;
        },
      },
    });
    await settle();
    state.reset();
    await state.flush();
    expect(state.backgroundPlayback()).toBe(true);
    expect(state.isDefault()).toBe(false);
    expect(state.error().length > 0).toBe(true);
    fail = false;
    state.retry();
    await state.flush();
    expect(state.backgroundPlayback()).toBe(false);
    expect(state.isDefault()).toBe(true);
    expect(JSON.parse(stored).backgroundPlayback).toBe(false);
  });

  test('settings a later choice and successful save supersede a failed reset intent', async () => {
    let stored = JSON.stringify({ backgroundPlayback: true, defaultRate: '2' });
    let fail = true;
    const state = createSettings({
      storage: {
        getItem: async () => stored,
        setItem: async (_key, raw) => {
          if (fail) throw new Error('disk failure');
          stored = raw;
        },
      },
    });
    await settle();
    state.reset();
    await state.flush();
    fail = false;
    state.setBackgroundPlayback(false);
    state.setDefaultRate('1.5');
    await state.flush();
    expect(state.backgroundPlayback()).toBe(false);
    expect(state.defaultRate()).toBe('1.5');
    expect(JSON.parse(stored)).toMatchObject({ backgroundPlayback: false, defaultRate: '1.5' });
    expect(state.error()).toBe('');

    const pending = deferred();
    let attempts = 0;
    stored = JSON.stringify({ backgroundPlayback: false, defaultRate: '1' });
    const racing = createSettings({
      storage: {
        getItem: async () => stored,
        setItem: async (_key, raw) => {
          if (++attempts === 1) {
            await pending.promise;
            throw new Error('older reset failed');
          }
          stored = raw;
        },
      },
    });
    await settle();
    racing.setBackgroundPlayback(true);
    await settle();
    racing.setBackgroundPlayback(false);
    pending.resolve();
    await racing.flush();
    expect(racing.backgroundPlayback()).toBe(false);
    expect(racing.error()).toBe('');
  });

  test('background playback settings default off for old and mistyped data without losing other preferences', async () => {
    for (const value of [undefined, 'true', 1, null]) {
      const state = createSettings({
        storage: {
          getItem: async () => JSON.stringify({ backgroundPlayback: value, defaultRate: '1.5' }),
          setItem: async () => {
            throw new Error('A read must not save');
          },
        },
      });
      await settle();
      expect(state.backgroundPlayback()).toBe(false);
      expect(state.defaultRate()).toBe('1.5');
    }
  });

  test('background playback settings persist reload and reset with the other defaults', async () => {
    let stored: string | null = null;
    const storage = {
      getItem: async () => stored,
      setItem: async (_key: string, value: string) => {
        stored = value;
      },
    };
    const state = createSettings({ storage });
    await settle();
    expect(state.isDefault()).toBe(true);
    state.setBackgroundPlayback(true);
    expect(state.backgroundPlayback()).toBe(true);
    await state.flush();
    expect(state.isDefault()).toBe(false);
    const restored = createSettings({ storage });
    await settle();
    expect(restored.backgroundPlayback()).toBe(true);
    restored.reset();
    await restored.flush();
    expect(restored.backgroundPlayback()).toBe(false);
    expect(restored.isDefault()).toBe(true);
    expect(JSON.parse(stored!).backgroundPlayback).toBe(false);
  });

  test('background playback save failure rolls back the control and retry preserves the exact intended value', async () => {
    let fail = true;
    const writes: boolean[] = [];
    const state = createSettings({
      storage: {
        getItem: async () => null,
        setItem: async (_key, raw) => {
          writes.push(JSON.parse(raw).backgroundPlayback);
          if (fail) throw new Error('synthetic disk failure');
        },
      },
    });
    await settle();
    state.setBackgroundPlayback(true);
    await state.flush();
    expect(state.backgroundPlayback()).toBe(false);
    expect(state.failedKey()).toBe('backgroundPlayback');
    expect(state.error().length > 0).toBe(true);
    fail = false;
    state.retry();
    await state.flush();
    expect(writes).toEqual([true, true]);
    expect(state.backgroundPlayback()).toBe(true);
    expect(state.failedKey()).toBeUndefined();
    expect(state.error()).toBe('');
  });

  test('an older background playback save failure cannot roll back a newer choice', async () => {
    const pending = deferred();
    let attempts = 0;
    const state = createSettings({
      storage: {
        getItem: async () => null,
        setItem: async () => {
          if (++attempts === 1) await pending.promise;
        },
      },
    });
    await settle();
    state.setBackgroundPlayback(true);
    await settle();
    state.setBackgroundPlayback(false);
    pending.reject(new Error('older write failed'));
    await state.flush();
    expect(state.backgroundPlayback()).toBe(false);
    expect(state.failedKey()).toBeUndefined();
    expect(attempts).toBe(2);
  });
  test('settings expose read accessors while named actions still persist and apply appearance', async () => {
    const writes: { key: string; value: Record<string, unknown> }[] = [];
    const appearances: ThemeMode[] = [];
    const locales: LanguagePreference[] = [];
    const state = createSettings({
      storage: {
        getItem: async () => null,
        setItem: async (key, value) => {
          writes.push({ key, value: JSON.parse(value) });
        },
      },
      applyColorScheme: (scheme) => appearances.push(scheme),
      applyLocale: (value) => locales.push(value),
    });
    await settle();
    for (
      const name of [
        'theme',
        'language',
        'autoplayNext',
        'autoplayNextSeason',
        'rememberPosition',
        'defaultQuality',
        'defaultRate',
        'seekStep',
        'rememberVolume',
        'volume',
        'loaded',
        'error',
        'failedKey',
      ] as const
    ) {
      expect(typeof state[name]).toBe('function');
      expect((state[name] as unknown as { set?: unknown }).set).toBeUndefined();
      expect((state[name] as unknown as { update?: unknown }).update).toBeUndefined();
    }
    expect(state.language()).toBe('system');
    expect(state.defaultQuality()).toBe('auto');
    expect(state.autoplayNextSeason()).toBe(true);
    expect(state.seekStep()).toBe(10);
    expect(state.rememberVolume()).toBe(true);
    expect(state.volume()).toBe(0.8);
    expect(state.error()).toBe('');
    expect(locales).toEqual(['system']);
    state.setTheme('dark');
    state.setDefaultQuality('720P');
    state.setDefaultRate('1.5');
    state.setAutoplayNextSeason(false);
    state.setSeekStep(30);
    state.setRememberVolume(false);
    state.setVolume(0.35);
    await state.flush();
    expect(state.theme()).toBe('dark');
    expect(state.defaultQuality()).toBe('720P');
    expect(state.defaultRate()).toBe('1.5');
    expect(state.autoplayNextSeason()).toBe(false);
    expect(state.seekStep()).toBe(30);
    expect(state.rememberVolume()).toBe(false);
    expect(state.volume()).toBe(0.35);
    expect(writes.at(-1)?.key).toBe(SETTINGS_STORAGE_KEY);
    expect(writes.at(-1)?.value.defaultQuality).toBe('720P');
    expect(writes.at(-1)?.value.defaultRate).toBe('1.5');
    expect(writes.at(-1)?.value.autoplayNextSeason).toBe(false);
    expect(writes.at(-1)?.value.seekStep).toBe(30);
    expect(writes.at(-1)?.value.volume).toBe(0.35);
    expect(writes.at(-1)?.value.language).toBe('system');
    expect(appearances).toEqual(['system', 'dark']);
  });

  test('playback shortcuts persist, reject collisions, and restore defaults', async () => {
    const writes: Record<string, unknown>[] = [];
    const state = createSettings({
      storage: {
        getItem: async () => null,
        setItem: async (_key, value) => {
          writes.push(JSON.parse(value));
        },
      },
    });
    await settle();
    expect(state.isDefault()).toBe(true);
    state.setPlaybackShortcut('toggle', 'up');
    await state.flush();
    expect(state.playbackShortcuts().toggle).toBe('up');
    expect(writes.at(-1)?.playbackShortcuts).toEqual({
      toggle: 'up',
      seekBack: 'left',
      seekForward: 'right',
      reveal: 'tab',
    });
    state.setPlaybackShortcut('seekBack', 'up');
    await state.flush();
    expect(state.playbackShortcuts().seekBack).toBe('left');
    state.resetPlaybackShortcuts();
    await state.flush();
    expect(state.isDefault()).toBe(true);
  });

  test('unavailable device storage reports failure instead of pretending to persist in memory', () =>
    withLocale('zh', async () => {
      const calls: string[] = [];
      const appearances: ThemeMode[] = [];
      const locales: LanguagePreference[] = [];
      const state = createSettings({
        storage: {
          getItem: async () => {
            calls.push('read');
            throw new Error('storage unavailable');
          },
          setItem: async () => {
            calls.push('write');
            throw new Error('storage unavailable');
          },
        },
        applyColorScheme: (scheme) => {
          calls.push(scheme);
          appearances.push(scheme);
        },
        applyLocale: (value) => locales.push(value),
      });
      await settle();
      expect(state.loaded()).toBe(true);
      expect(state.error()).toBe('设置未能读取，正在使用默认设置');
      state.setAutoplayNext(false);
      await state.flush();
      expect(state.error()).toBe('设置未能读取，本次改动未保存；请先重试读取。');
      expect(calls).toEqual(['read', 'system']);
      expect(locales).toEqual(['system']);
    }));

  test('language defaults to system and applies locale on load', async () => {
    const locales: LanguagePreference[] = [];
    const appearances: ThemeMode[] = [];
    const state = createSettings({
      storage: {
        getItem: async () => null,
        setItem: async () => undefined,
      },
      applyColorScheme: (scheme) => appearances.push(scheme),
      applyLocale: (value) => locales.push(value),
    });
    await settle();
    expect(state.language()).toBe('system');
    expect(locales).toEqual(['system']);
    expect(appearances).toEqual(['system']);
    expect(state.isDefault()).toBe(true);
  });

  test('a language choice persists and applies locale when changed', async () => {
    const locales: LanguagePreference[] = [];
    const writes: { key: string; value: Record<string, unknown> }[] = [];
    const state = createSettings({
      storage: {
        getItem: async () => null,
        setItem: async (key, value) => {
          writes.push({ key, value: JSON.parse(value) });
        },
      },
      applyLocale: (value) => locales.push(value),
    });
    await settle();
    state.setLanguage('en');
    await state.flush();
    expect(state.language()).toBe('en');
    expect(writes.at(-1)?.key).toBe(SETTINGS_STORAGE_KEY);
    expect(writes.at(-1)?.value.language).toBe('en');
    expect(locales).toEqual(['system', 'en']);
    expect(state.isDefault()).toBe(false);
  });

  test('a stored language loads and applies on startup', async () => {
    const locales: LanguagePreference[] = [];
    const state = createSettings({
      storage: {
        getItem: async () => JSON.stringify({ language: 'zh' }),
        setItem: async () => undefined,
      },
      applyLocale: (value) => locales.push(value),
    });
    await settle();
    expect(state.language()).toBe('zh');
    expect(locales).toEqual(['zh']);
  });

  test('an unknown or missing stored language falls back to system and keeps other preferences', async () => {
    const unknownLocales: LanguagePreference[] = [];
    const unknown = createSettings({
      storage: {
        getItem: async () =>
          JSON.stringify({
            theme: 'light',
            language: 'fr',
            defaultRate: '1.5',
            seekStep: 15,
          }),
        setItem: async () => undefined,
      },
      applyLocale: (value) => unknownLocales.push(value),
    });
    await settle();
    expect(unknown.language()).toBe('system');
    expect(unknown.theme()).toBe('light');
    expect(unknown.defaultRate()).toBe('1.5');
    expect(unknown.seekStep()).toBe(15);
    expect(unknownLocales).toEqual(['system']);

    const missingLocales: LanguagePreference[] = [];
    const missing = createSettings({
      storage: {
        getItem: async () => JSON.stringify({ autoplayNext: false }),
        setItem: async () => undefined,
      },
      applyLocale: (value) => missingLocales.push(value),
    });
    await settle();
    expect(missing.language()).toBe('system');
    expect(missing.autoplayNext()).toBe(false);
    expect(missing.autoplayNextSeason()).toBe(true);
    expect(missing.seekStep()).toBe(10);
    expect(missingLocales).toEqual(['system']);
  });

  test('unknown quality and out-of-range volume fall back or clamp without discarding other fields', async () => {
    const writes: { key: string; value: Record<string, unknown> }[] = [];
    const state = createSettings({
      storage: {
        getItem: async () =>
          JSON.stringify({
            defaultQuality: '4K',
            defaultRate: '1.25',
            autoplayNextSeason: 'no',
            seekStep: 12,
            rememberVolume: false,
            volume: 2,
          }),
        setItem: async (key, value) => {
          writes.push({ key, value: JSON.parse(value) });
        },
      },
    });
    await settle();
    expect(state.defaultQuality()).toBe('auto');
    expect(state.defaultRate()).toBe('1.25');
    expect(state.autoplayNextSeason()).toBe(true);
    expect(state.seekStep()).toBe(10);
    expect(state.rememberVolume()).toBe(false);
    expect(state.volume()).toBe(1);
    state.setVolume(Number.NaN);
    state.setVolume(-1);
    await state.flush();
    expect(writes.at(-1)?.value.volume).toBe(0);
    expect(writes.at(-1)?.value.defaultRate).toBe('1.25');
    expect(writes.at(-1)?.value.seekStep).toBe(10);
  });

  test('reset restores the system language and applies locale', async () => {
    const locales: LanguagePreference[] = [];
    const writes: { key: string; value: Record<string, unknown> }[] = [];
    const state = createSettings({
      storage: {
        getItem: async () =>
          JSON.stringify({
            language: 'en',
            theme: 'dark',
            autoplayNextSeason: false,
            seekStep: 30,
          }),
        setItem: async (key, value) => {
          writes.push({ key, value: JSON.parse(value) });
        },
      },
      applyLocale: (value) => locales.push(value),
    });
    await settle();
    expect(state.language()).toBe('en');
    state.reset();
    await state.flush();
    expect(state.language()).toBe('system');
    expect(state.theme()).toBe('system');
    expect(state.autoplayNextSeason()).toBe(true);
    expect(state.seekStep()).toBe(10);
    expect(writes.at(-1)?.value.language).toBe('system');
    expect(writes.at(-1)?.value.autoplayNextSeason).toBe(true);
    expect(writes.at(-1)?.value.seekStep).toBe(10);
    expect(locales).toEqual(['en', 'system']);
    expect(state.isDefault()).toBe(true);
  });

  test('the default locale adapter applies explicit language choices through setLocale', async () => {
    const initial = locale();
    try {
      const state = createSettings({
        storage: {
          getItem: async () => null,
          setItem: async () => undefined,
        },
      });
      await settle();
      expect(locale()).toBe(initial);
      state.setLanguage('en');
      await state.flush();
      expect(locale()).toBe('en');
      state.setLanguage('zh');
      await state.flush();
      expect(locale()).toBe('zh');
    } finally {
      setLocale(initial);
    }
  });
}
