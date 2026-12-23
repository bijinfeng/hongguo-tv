import { expect, test } from 'nsh/test';
import {
  clearPlaybackCache,
  configureClient,
  configureTransport,
  CoreError,
  mediaURL,
  play,
  readPlaybackCache,
  request,
} from '../../core-client/src/index';
import { createNativeTransport, type NativeCall } from '../../core-client/src/native';
import {
  isPlaybackCommand,
  playbackActivity,
  playbackLease,
  playbackSuccessor,
  progressSession,
  retainBackgroundPlayback,
} from '../src/playback';
import { prepareErrorCodes } from '../src/pages/player/media';
import { pictureEdgeMask, pictureSideBars } from '../src/pages/player/layout';
import { createPlaybackCacheState, formatPlaybackCacheBytes } from '../src/playback-cache';

export function registerPlaybackTests() {
  test('player background retention requires verified desktop capability and already active playback intent', () => {
    const intent = {
      target: 'desktop' as const,
      supported: true,
      enabled: true,
      pageActive: true,
      lifecycle: 'background',
      started: true,
      paused: false,
      completed: false,
      failed: false,
    };
    expect(retainBackgroundPlayback(intent)).toBe(true);
    for (const boundary of [
      { target: 'tv' as const },
      { supported: false },
      { enabled: false },
      { pageActive: false },
      { lifecycle: 'inactive' },
      { lifecycle: 'active' },
      { started: false },
      { paused: true },
      { completed: true },
      { failed: true },
      { window: { focused: true, placement: { mode: 'fullScreen' } } },
    ]) expect(retainBackgroundPlayback({ ...intent, ...boundary })).toBe(false);
  });
  test('unsupported HLS features keep their classified playback error', async () => {
    expect(prepareErrorCodes.has('PLAYBACK_UNSUPPORTED_MEDIA_KIND')).toBe(true);
  });

  test('a pillarboxed picture fades into the stage instead of ending at a seam', () => {
    // The 1101-wide desktop theatre: a 501×757 stage around a 9:16 episode leaves 37.6px bars.
    expect(pictureSideBars(501, 757, 9 / 16).toFixed(2)).toBe('37.59');
    expect(pictureEdgeMask(501, 757, 9 / 16)).toBe(
      'linear-gradient(to right, transparent 7.50%, black 13.89%, black 86.11%, transparent 92.50%)',
    );
    // A picture that fills the stage width keeps its own edges; an unmeasured source stays unfaded.
    expect(pictureSideBars(960, 540, 16 / 9)).toBe(0);
    expect(pictureEdgeMask(960, 540, 16 / 9)).toBeUndefined();
    expect(pictureEdgeMask(501, 757, undefined)).toBeUndefined();
  });

  test('native transport preserves errors and cancels an unaccepted late media result', async () => {
    let resolve: (reply: string) => void = () => {};
    const events: string[] = [];
    const adapter = createNativeTransport({
      origin: () => 'http://127.0.0.1:8765',
      start(path, body) {
        events.push(path, body ?? 'GET');
        return {
          result: () =>
            new Promise((done) => {
              resolve = done;
            }),
          accept: () => events.push('accept'),
          cancel: () => events.push('cancel'),
          dispose: () => events.push('dispose'),
        } satisfies NativeCall;
      },
      close: () => events.push('close'),
      dispose: () => events.push('session-dispose'),
    });
    configureTransport(adapter);
    const abort = new AbortController();
    const pending = request('/api/v1/play/info', abort.signal).catch((error) => error);
    abort.abort();
    resolve(
      JSON.stringify({
        status: 200,
        body: { ok: true, data: { path: '/minireel-proxy/media/' + 'a'.repeat(64) } },
      }),
    );
    const cancelled = await pending;
    expect(cancelled instanceof CoreError).toBe(true);
    if (!(cancelled instanceof CoreError)) throw new Error('Expected cancellation');
    expect(cancelled.code).toBe('CORE_CANCELLED');
    expect(events.includes('accept')).toBe(false);
    expect(events.at(-1)).toBe('dispose');

    const failed = request('/api/v1/account').catch((error) => error);
    resolve(
      JSON.stringify({
        status: 501,
        body: { ok: false, code: 'CORE_NOT_IMPLEMENTED', error: '此功能尚未开放' },
      }),
    );
    const error = await failed;
    if (!(error instanceof CoreError)) throw new Error('Expected unavailable error');
    expect(error.code).toBe('CORE_NOT_IMPLEMENTED');
    expect(error.status).toBe(501);
    const succeeded = request<{ entries: unknown[]; favorites: unknown[] }>(
      '/api/v1/library',
      undefined,
      {
        action: 'clear',
        kind: 'history',
      },
    );
    resolve(
      JSON.stringify({ status: 200, body: { ok: true, data: { favorites: [], entries: [] } } }),
    );
    expect(await succeeded).toEqual({ favorites: [], entries: [] });
    expect(events.includes('accept')).toBe(true);
    const accepted = events.filter((event) => event === 'accept').length;
    const malformed = request('/api/v1/status').catch((error) => error);
    resolve(JSON.stringify({ body: { ok: true } }));
    const invalid = await malformed;
    if (!(invalid instanceof CoreError)) throw new Error('Expected invalid response');
    expect(invalid.code).toBe('CORE_RESPONSE_INVALID');
    expect(events.filter((event) => event === 'accept').length).toBe(accepted);
    const before = events.length;
    await request('/api/v1/search', abort.signal).catch(() => {});
    expect(events.length).toBe(before);
    adapter.close();
    adapter.close();
    expect(events.filter((event) => event === 'close').length).toBe(1);
    const closed = await request('/api/v1/library').catch((error) => error);
    if (!(closed instanceof CoreError)) throw new Error('Expected closed error');
    expect(closed.code).toBe('CORE_CLOSED');
    configureClient('http://127.0.0.1:8765');
  });
  test('playback resolves its media origin from the transport that prepared it', async () => {
    let done: (reply: unknown) => void = () => {};
    const released: unknown[] = [];
    configureTransport({
      mediaOrigin: 'http://127.0.0.1:8765',
      request: (path, _, body) => {
        if (path === '/api/v1/play/release') {
          released.push(body);
          return Promise.resolve({ released: true });
        }
        return new Promise((resolve) => {
          done = resolve;
        });
      },
    });
    const pending = play(
      { series_id: '123', title: '', intro: '', cover: '' },
      { index: 1, video_id: '456', locked: false },
      new AbortController().signal,
    );
    configureClient('http://127.0.0.1:9999');
    done({ path: '/minireel-proxy/media/' + 'a'.repeat(64), vid: '456' });
    const media = await pending;
    expect(media.url.startsWith('http://127.0.0.1:8765/')).toBe(true);
    await media.release();
    expect(released).toEqual([{ path: '/minireel-proxy/media/' + 'a'.repeat(64) }]);
    configureTransport({
      mediaOrigin: 'http://127.0.0.1:8765',
      request: (path, _, body) => {
        if (path === '/api/v1/play/release') {
          released.push(body);
          return Promise.resolve({ released: true });
        }
        return Promise.resolve({ path: '/minireel-proxy/media/' + 'b'.repeat(64), vid: 'wrong' });
      },
    });
    const rejected = play(
      { series_id: '123', title: '', intro: '', cover: '' },
      { index: 1, video_id: '456', locked: false },
      new AbortController().signal,
    ).catch((error) => error);
    configureClient('http://127.0.0.1:9999');
    const error = await rejected;
    if (!(error instanceof CoreError)) throw new Error('Expected identity rejection');
    expect(error.code).toBe('PLAYBACK_IDENTITY_MISMATCH');
    expect(released.at(-1)).toEqual({ path: '/minireel-proxy/media/' + 'b'.repeat(64) });
    const count = released.length;
    configureTransport({
      mediaOrigin: 'http://127.0.0.1:8765',
      request: (path, _, body) => {
        if (path === '/api/v1/play/release') released.push(body);
        return Promise.resolve({ path: 'https://foreign.test/media', vid: '456' });
      },
    });
    const invalid = await play(
      { series_id: '123', title: '', intro: '', cover: '' },
      { index: 1, video_id: '456', locked: false },
      new AbortController().signal,
    ).catch((reason) => reason);
    expect(invalid instanceof Error).toBe(true);
    expect(released.length).toBe(count);
    configureClient('http://127.0.0.1:8765');
  });
  test('playback client validates optional representation length and releases malformed values', async () => {
    const released: unknown[] = [];
    let contentLength: unknown = undefined;
    const drama = { series_id: '123', title: '', intro: '', cover: '' };
    const episode = { index: 1, video_id: '456', locked: false };
    configureTransport({
      mediaOrigin: 'http://127.0.0.1:8765',
      request: (path, _, body) => {
        if (path === '/api/v1/play/release') {
          released.push(body);
          return Promise.resolve({ released: true });
        }
        return Promise.resolve({
          path: '/minireel-proxy/media/' + 'c'.repeat(64),
          vid: '456',
          ...(contentLength === undefined ? {} : { content_length_bytes: contentLength }),
        });
      },
    });
    const oldHost = await play(drama, episode, new AbortController().signal);
    expect(oldHost.content_length_bytes).toBe(undefined);
    contentLength = 0;
    expect((await play(drama, episode, new AbortController().signal)).content_length_bytes).toBe(0);
    contentLength = null;
    expect((await play(drama, episode, new AbortController().signal)).content_length_bytes).toBe(
      undefined,
    );
    for (const invalid of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, '123']) {
      contentLength = invalid;
      const error = await play(drama, episode, new AbortController().signal).catch(
        (reason) => reason,
      );
      expect(error instanceof CoreError && error.code).toBe('PLAYBACK_RESPONSE_INVALID');
    }
    expect(released.length).toBe(4);
    configureClient('http://127.0.0.1:8765');
  });
  test('cache client rejects forged snapshots and posts an empty cleanup object', async () => {
    const calls: { path: string; body: unknown; method?: string }[] = [];
    let response: unknown = { used_bytes: 42, reclaimable_entries: 1 };
    configureTransport({
      mediaOrigin: 'http://127.0.0.1:8765',
      request: (path, _, body, method) => {
        calls.push({ path, body, method });
        return Promise.resolve(
          path === '/api/v1/play/cache/clear'
            ? { removed_entries: 1, usage: response }
            : response,
        );
      },
    });
    expect(await readPlaybackCache()).toEqual({ used_bytes: 42, reclaimable_entries: 1 });
    expect(await clearPlaybackCache()).toEqual({
      removed_entries: 1,
      usage: { used_bytes: 42, reclaimable_entries: 1 },
    });
    expect(calls).toEqual([
      { path: '/api/v1/play/cache', body: undefined, method: undefined },
      { path: '/api/v1/play/cache/clear', body: {}, method: undefined },
    ]);
    for (const malformed of [
      null,
      [],
      {},
      { used_bytes: -1, reclaimable_entries: 0 },
      { used_bytes: 1.5, reclaimable_entries: 0 },
      { used_bytes: Number.MAX_SAFE_INTEGER + 1, reclaimable_entries: 0 },
      { used_bytes: 1, reclaimable_entries: 0, path: '/secret' },
    ]) {
      response = malformed;
      const readError = await readPlaybackCache().catch((error) => error);
      expect(readError instanceof CoreError && readError.code).toBe(
        'PLAYBACK_CACHE_RESPONSE_INVALID',
      );
      const clearError = await clearPlaybackCache().catch((error) => error);
      expect(clearError instanceof CoreError && clearError.code).toBe(
        'PLAYBACK_CACHE_RESPONSE_INVALID',
      );
    }
    configureClient('http://127.0.0.1:8765');
  });
  test('host playback commands reject unknown and structured payloads', () => {
    for (const command of [
      'reveal',
      'preview-back',
      'preview-forward',
      'confirm',
      'toggle',
      'play',
      'pause',
      'next',
      'seek-back',
      'seek-forward',
    ]) {
      expect(isPlaybackCommand(command)).toBe(true);
    }
    for (const command of [null, undefined, 1, {}, { command: 'play' }, 'PLAY', '', 'open-url']) {
      expect(isPlaybackCommand(command)).toBe(false);
    }
  });
  test('autoplay keeps same-season and cross-season boundaries independent', () => {
    const cases: [
      autoplayNext: boolean,
      autoplayNextSeason: boolean,
      hasNextEpisode: boolean,
      finalEpisode: boolean,
      expected: 'next-episode' | 'next-season' | 'stop',
    ][] = [
      [true, true, true, false, 'next-episode'],
      [true, false, true, false, 'next-episode'],
      [false, true, true, false, 'stop'],
      [false, false, true, false, 'stop'],
      [true, true, false, true, 'next-season'],
      [false, true, false, true, 'next-season'],
      [true, false, false, true, 'stop'],
      [false, false, false, true, 'stop'],
      [true, true, false, false, 'stop'],
      [false, true, false, false, 'stop'],
    ];
    for (
      const [autoplayNext, autoplayNextSeason, hasNextEpisode, finalEpisode, expected] of cases
    ) {
      expect(
        playbackSuccessor(
          { autoplayNext, autoplayNextSeason },
          hasNextEpisode,
          finalEpisode,
        ),
      ).toBe(expected);
    }
  });
  test('media paths retain same-origin boundaries and explicit legacy compatibility', () => {
    configureClient('http://127.0.0.1:8765');
    for (const token of ['a'.repeat(64), 'c'.repeat(64) + '.m3u8', 'b'.repeat(24) + '.mp4']) {
      const path = '/minireel-proxy/media/' + token;
      expect(mediaURL(path)).toBe('http://127.0.0.1:8765' + path);
    }
    for (const path of [
      'https://evil.test/video',
      '//evil.test/video',
      '/minireel-proxy/media/../history',
      '/minireel-proxy/media/' + 'a'.repeat(64) + '?url=secret',
      '/minireel-proxy/media/test.mp4',
    ]) {
      let rejected = false;
      try {
        mediaURL(path);
      } catch {
        rejected = true;
      }
      expect(rejected).toBe(true);
    }
  });
  test('playback activity requires fresh advancing samples after resets and invalid positions', () => {
    const activity = playbackActivity();
    expect([0, 0, 1, 0.5, 0.75].map(activity.update)).toEqual([false, false, true, false, true]);
    for (const invalid of [NaN, Infinity, -Infinity, -1]) {
      expect(activity.update(invalid)).toBe(false);
      expect(activity.update(60)).toBe(false);
      expect(activity.update(61)).toBe(true);
    }
    // A pause, seek or new representation cannot reuse the previous playback evidence.
    activity.reset();
    expect(activity.update(120)).toBe(false);
    expect(activity.update(120)).toBe(false);
    expect(activity.update(121)).toBe(true);
    activity.reset();
    activity.reset();
    expect(activity.update(0)).toBe(false);
    expect(activity.update(1)).toBe(true);
  });
  test('progress saves only played content and completion survives cleanup', () => {
    const writes: { position: number; completed: boolean }[] = [];
    const session = progressSession((position, _, completed) =>
      writes.push({ position, completed })
    );
    session.save();
    session.update(0, 60, true);
    session.save();
    expect(writes.length).toBe(0);
    session.update(15, 60, true);
    session.update(20, 60, true);
    session.save();
    expect(writes.length).toBe(2);
    session.end();
    session.update(3, 60, true);
    session.seed(4, 60);
    session.save();
    expect(writes.length).toBe(3);
    expect(writes[2].completed).toBe(true);
    expect(writes[2].position).toBe(20);
    session.restart();
    session.update(1, 60, true);
    session.save();
    expect(writes.at(-1)).toEqual({ position: 1, completed: false });
  });
  test('resume and paused seek alone never count as viewing', () => {
    const writes: number[] = [];
    const session = progressSession((position) => writes.push(position));
    session.seed(30, 60);
    session.update(30, 60, true);
    session.seed(45, 60);
    session.update(45, 60, false);
    session.save();
    expect(writes).toEqual([]);
    session.update(46, 60, true);
    session.save();
    expect(writes).toEqual([46]);
  });
  test('only the latest representation owns callbacks; late results and disposed resources release once', async () => {
    const releases: string[] = [];
    const accepted: { value: string; revision: number }[] = [];
    const errors: unknown[] = [];
    const lease = playbackLease<string>({
      pending() {},
      ready: (value, revision) => accepted.push({ value, revision }),
      failed: (error) => errors.push(error),
      release: (value) => releases.push(value),
    });
    let resolveOld!: (value: string) => void;
    let oldSignal!: AbortSignal;
    const old = lease.prepare((signal) => {
      oldSignal = signal;
      return new Promise((resolve) => {
        resolveOld = resolve;
      });
    });
    await lease.prepare(async () => 'new');
    expect(oldSignal.aborted).toBe(true);
    resolveOld('old');
    await old;
    expect(accepted.map((item) => item.value)).toEqual(['new']);
    expect(releases).toEqual(['old']);
    const revision = accepted[0].revision;
    expect(lease.current(revision)).toBe(true);
    lease.dispose();
    lease.dispose();
    expect(lease.current(revision)).toBe(false);
    expect(releases).toEqual(['old', 'new']);
    expect(errors).toEqual([]);
  });
  test('disposing preparation releases its late result and ignores its failure', async () => {
    const ready: string[] = [];
    const released: string[] = [];
    const errors: unknown[] = [];
    const lease = playbackLease<string>({
      pending() {},
      ready: (value) => ready.push(value),
      release: (value) => released.push(value),
      failed: (error) => errors.push(error),
    });
    let finish!: (value: string) => void;
    const pending = lease.prepare(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    lease.dispose();
    finish('late');
    await pending;
    await lease.prepare(async () => 'must not start');
    expect(ready).toEqual([]);
    expect(released).toEqual(['late']);
    expect(errors).toEqual([]);
  });
  test('cache state fences late reads, blocks duplicate cleanup and preserves the last real value', async () => {
    const deferred = <T,>() => {
      let resolve!: (value: T) => void;
      let reject!: (reason: unknown) => void;
      const promise = new Promise<T>((done, fail) => {
        resolve = done;
        reject = fail;
      });
      return { promise, resolve, reject };
    };
    const initial = { used_bytes: 4096, reclaimable_entries: 1 };
    const staleRead = deferred<typeof initial>();
    const pendingClear = deferred<{ removed_entries: number; usage: typeof initial }>();
    let reads = 0;
    let clears = 0;
    let clearAbort: AbortSignal | undefined;
    const readSignals: (AbortSignal | undefined)[] = [];
    const state = createPlaybackCacheState({
      read: (signal) => {
        reads++;
        readSignals.push(signal);
        return reads === 1 ? Promise.resolve(initial) : staleRead.promise;
      },
      clear: (signal) => {
        clears++;
        clearAbort = signal;
        return pendingClear.promise;
      },
    });
    await state.refresh();
    expect(state.usage()).toEqual(initial);
    expect(state.loading()).toBe(false);

    const oldRead = state.refresh();
    expect(state.loading()).toBe(true);
    const firstClear = state.clear();
    expect(state.clearing()).toBe(true);
    expect(state.loading()).toBe(false);
    expect(clearAbort?.aborted).toBe(false);
    expect(readSignals[1]?.aborted).toBe(true);
    await state.clear();
    expect(clears).toBe(1);
    pendingClear.resolve({
      removed_entries: 1,
      usage: { used_bytes: 0, reclaimable_entries: 0 },
    });
    staleRead.resolve(initial);
    await Promise.all([firstClear, oldRead]);
    expect(state.usage()).toEqual({ used_bytes: 0, reclaimable_entries: 0 });
    expect(state.clearing()).toBe(false);
    expect(state.notice().length).toBeGreaterThan(0);

    let failClear = true;
    const stored = { used_bytes: 8192, reclaimable_entries: 2 };
    const failing = createPlaybackCacheState({
      read: () => Promise.resolve(stored),
      clear: () => {
        if (failClear) {
          failClear = false;
          return Promise.reject(new Error('synthetic cleanup failure'));
        }
        return Promise.resolve({
          removed_entries: 2,
          usage: { used_bytes: 2048, reclaimable_entries: 0 },
        });
      },
    });
    await failing.refresh();
    await failing.clear();
    expect(failing.usage()).toEqual(stored);
    expect(failing.error().length).toBeGreaterThan(0);
    await failing.retry();
    expect(failing.usage()).toEqual({ used_bytes: 2048, reclaimable_entries: 0 });
    expect(failing.error()).toBe('');
    failing.dispose();

    const late = deferred<typeof initial>();
    const disposed = createPlaybackCacheState({
      read: () => late.promise,
      clear: () => Promise.resolve({ removed_entries: 0, usage: initial }),
    });
    const loading = disposed.refresh();
    disposed.dispose();
    late.resolve(initial);
    await loading;
    expect(disposed.usage()).toBe(undefined);
    expect(disposed.loading()).toBe(false);
    state.dispose();
  });
  test('cache byte formatting stays readable and never rounds live bytes to 0 MB', () => {
    expect([
      0,
      1,
      1023,
      1024,
      1536,
      5_000,
      1024 * 1024,
      5 * 1024 * 1024,
      512 * 1024 * 1024,
    ].map(formatPlaybackCacheBytes)).toEqual([
      '0 B',
      '1 B',
      '1023 B',
      '1 KB',
      '1.5 KB',
      '4.9 KB',
      '1 MB',
      '5 MB',
      '512 MB',
    ]);
  });
}
