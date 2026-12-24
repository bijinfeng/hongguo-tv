import { expect, test } from 'nsh/test';
import {
  averageBitrateBps,
  createPlaybackDiagnostics,
  formatPlaybackBitrate,
  formatPlaybackDiagnosticDuration,
  formatPlaybackDiagnosticFrames,
  formatPlaybackDiagnosticSize,
  parseStoredPlaybackDiagnostics,
  PLAYBACK_DIAGNOSTICS_LIMIT,
  PLAYBACK_DIAGNOSTICS_STORAGE_KEY,
  PLAYBACK_DIAGNOSTICS_VERSION,
  playbackDiagnosticRows,
  playbackDiagnosticStatusKey,
  sanitizePlaybackDiagnosticMessage,
} from '../../src/playback-diagnostics';
import { createSettings, SETTINGS_STORAGE_KEY } from '../../src/settings';
import { settle, withLocale } from './support';

function memoryStorage(initial?: Record<string, string>) {
  const map = new Map(Object.entries(initial ?? {}));
  let failWrite = false;
  const writes: string[] = [];
  return {
    map,
    writes,
    fail(value: boolean) {
      failWrite = value;
    },
    storage: {
      async getItem(key: string) {
        return map.get(key) ?? null;
      },
      async setItem(key: string, value: string) {
        if (failWrite) throw new Error('disk full');
        map.set(key, value);
        writes.push(value);
      },
    },
  };
}

function storedSession(recordedAt: number, overrides: Record<string, unknown> = {}) {
  return {
    started_at: recordedAt - 1000,
    recorded_at: recordedAt,
    provider_id: 'hongguo',
    quality: '720P',
    video_codec: 'h264',
    width: 1280,
    height: 720,
    duration_ms: 60_000,
    prepare_ms: 100,
    load_ms: 50,
    first_frame_ms: 200,
    content_length_bytes: 7_500_000,
    dropped_frames: 1,
    total_frames: 100,
    status: 'ended',
    ...overrides,
  };
}

const rowValue = (
  rows: ReturnType<typeof playbackDiagnosticRows>,
  key: string,
) => rows.find((row) => row.key === key)?.value;

export function registerPlaybackDiagnosticsTests() {
  test('playback diagnostics: full session records host facts and derives average bitrate', async () => {
    await withLocale('zh', async () => {
      const disk = memoryStorage();
      let monotonic = 1000;
      let wall = 1_735_000_000_000;
      const diagnostics = createPlaybackDiagnostics({
        storage: disk.storage,
        monotonic: () => monotonic,
        wall: () => wall,
      });
      await diagnostics.ready();
      const session = diagnostics.begin({ providerId: 'hongguo' });
      monotonic += 120;
      session.bind({
        vid: 'v1',
        quality: '720P',
        video_codec: 'h264',
        content_length_bytes: 10_000_000,
      });
      monotonic += 80;
      session.loaded({ duration: 120, width: 1280, height: 720 });
      monotonic += 300;
      session.firstFrame({ vid: 'v1', quality: '720P' });
      session.frameCounter({ vid: 'v1', quality: '720P' }, 0, 1000);
      wall += 5000;
      session.end();
      await diagnostics.flush();

      const summary = diagnostics.history()[0];
      expect(summary.prepare_ms).toBe(120);
      expect(summary.load_ms).toBe(80);
      expect(summary.first_frame_ms).toBe(500);
      expect(summary.duration_ms).toBe(120_000);
      expect(summary.width).toBe(1280);
      expect(summary.height).toBe(720);
      expect(summary.content_length_bytes).toBe(10_000_000);
      expect(summary.dropped_frames).toBe(0);
      expect(summary.total_frames).toBe(1000);
      expect(summary.status).toBe('ended');
      expect(summary.recorded_at).toBe(1_735_000_005_000);

      const rows = playbackDiagnosticRows(summary);
      expect(rowValue(rows, 'prepare')).toBe('120 毫秒');
      expect(rowValue(rows, 'load')).toBe('80 毫秒');
      expect(rowValue(rows, 'first-frame')).toBe('500 毫秒');
      expect(rowValue(rows, 'duration')).toBe('120 秒');
      expect(rowValue(rows, 'bitrate')).toBe('667 kbps');
      expect(rowValue(rows, 'size')).toContain('×');
      expect(rowValue(rows, 'status')).toBe('已结束');
      expect(rowValue(rows, 'dropped')).toContain('0 /');
      expect(summary.recorded_at).toBeDefined();

      const raw = disk.map.get(PLAYBACK_DIAGNOSTICS_STORAGE_KEY);
      expect(raw).toBeDefined();
      const stored = JSON.parse(raw!) as { version: number; sessions: unknown[] };
      expect(stored.version).toBe(PLAYBACK_DIAGNOSTICS_VERSION);
      expect(stored.sessions.length).toBe(1);
      expect(Array.isArray(stored.sessions)).toBe(true);
      diagnostics.dispose();
    });
  });

  test('playback diagnostics: metadata load is host load and never first-frame latency', async () => {
    await withLocale('zh', async () => {
      const disk = memoryStorage();
      let monotonic = 0;
      const diagnostics = createPlaybackDiagnostics({
        storage: disk.storage,
        monotonic: () => monotonic,
        wall: () => 1000,
      });
      await diagnostics.ready();
      const session = diagnostics.begin({ providerId: 'hongguo' });
      monotonic = 100;
      session.bind({ vid: 'v1', quality: '720P', video_codec: 'h264' });
      // A signal before metadata load is ignored rather than producing a negative or zero value.
      session.firstFrame({ vid: 'v1', quality: '720P' });
      expect(diagnostics.active()?.first_frame_ms).toBeUndefined();
      monotonic = 400;
      session.loaded({ duration: 60 });
      expect(diagnostics.active()?.load_ms).toBe(300);
      expect(diagnostics.active()?.first_frame_ms).toBeUndefined();
      expect(rowValue(playbackDiagnosticRows(diagnostics.active()), 'first-frame')).toBe('—');

      // A mismatched representation is ignored even after the media loaded.
      session.firstFrame({ vid: 'v2', quality: '720P' });
      session.firstFrame({ vid: 'v1', quality: '480P' });
      expect(diagnostics.active()?.first_frame_ms).toBeUndefined();

      // Pausing before presentation permanently leaves the latency absent.
      session.lockFirstFrame();
      monotonic = 900;
      session.firstFrame({ vid: 'v1', quality: '720P' });
      expect(diagnostics.active()?.first_frame_ms).toBeUndefined();
      expect(rowValue(playbackDiagnosticRows(diagnostics.active()), 'first-frame')).toBe('—');
      diagnostics.dispose();
    });
  });

  test('playback diagnostics: first frame is recorded once and stale sessions are ignored', async () => {
    const disk = memoryStorage();
    let monotonic = 0;
    const diagnostics = createPlaybackDiagnostics({
      storage: disk.storage,
      monotonic: () => monotonic,
      wall: () => 2000,
    });
    await diagnostics.ready();
    const first = diagnostics.begin({ providerId: 'hongguo' });
    first.bind({ vid: 'v1', quality: '720P' });
    first.loaded({ duration: 60 });
    monotonic = 350;
    first.firstFrame({ vid: 'v1', quality: '720P' });
    expect(diagnostics.active()?.first_frame_ms).toBe(350);
    monotonic = 900;
    first.firstFrame({ vid: 'v1', quality: '720P' });
    expect(diagnostics.active()?.first_frame_ms).toBe(350);

    const second = diagnostics.begin({ providerId: 'hongguo' });
    second.bind({ vid: 'v2', quality: '480P' });
    second.loaded({ duration: 30 });
    first.firstFrame({ vid: 'v1', quality: '720P' });
    first.frameCounter({ vid: 'v1', quality: '720P' }, 9, 10);
    expect(diagnostics.active()?.quality).toBe('480P');
    expect(diagnostics.active()?.first_frame_ms).toBeUndefined();
    expect(diagnostics.active()?.dropped_frames).toBeUndefined();
    monotonic = 1200;
    second.firstFrame({ vid: 'v2', quality: '480P' });
    expect(diagnostics.active()?.first_frame_ms).toBe(300);
    diagnostics.dispose();
  });

  test('playback diagnostics: failures sanitize messages and automatic retry records recovery', async () => {
    await withLocale('zh', async () => {
      const disk = memoryStorage();
      let monotonic = 0;
      let wall = 3000;
      const diagnostics = createPlaybackDiagnostics({
        storage: disk.storage,
        monotonic: () => monotonic,
        wall: () => wall,
      });
      await diagnostics.ready();
      const session = diagnostics.begin({ providerId: 'hongguo' });
      session.bind({ vid: 'v1', quality: '720P', video_codec: 'h264' });
      const signedQuery = `token=${'abc123'}`;
      session.fail(
        'load',
        'ERR_ACCESS_DENIED',
        `GET https://cdn.example.com/video.mp4?${signedQuery} failed at /Users/kebai/Movies/ep.mp4; `
          + 'localhost:8080 account_id=42 authorization=tok.abc.def '
          + 'someone@example.com 13812345678',
      );
      const failed = diagnostics.active()!;
      expect(failed.status).toBe('failed');
      expect(failed.failure_stage).toBe('load');
      expect(failed.failure_code).toBe('ERR_ACCESS_DENIED');
      const message = failed.failure_message ?? '';
      for (
        const forbidden of [
          'https://',
          'cdn.example.com',
          'abc123',
          '/Users/',
          'localhost',
          'account_id=42',
          'Bearer',
          'someone@example.com',
          '13812345678',
        ]
      ) {
        expect(message.includes(forbidden)).toBe(false);
      }
      expect(message.includes('[url]')).toBe(true);
      expect(message.includes('[path]')).toBe(true);
      const failedRows = playbackDiagnosticRows(failed);
      expect(rowValue(failedRows, 'error')).toBe('ERR_ACCESS_DENIED');
      expect(failedRows.find((row) => row.key === 'error')?.description).toContain('宿主加载');
      expect(failedRows.find((row) => row.key === 'error')?.description).toContain(
        '没有权限访问此播放内容',
      );
      expect(rowValue(failedRows, 'status')).toBe('失败');

      // Automatic retry keeps the failed attempt visible, then records recovery with fresh timings.
      monotonic = 5000;
      session.retryAttempt();
      expect(diagnostics.active()?.status).toBe('playing');
      expect(diagnostics.active()?.recovered).toBeUndefined();
      expect(diagnostics.active()?.prepare_ms).toBeUndefined();
      expect(diagnostics.active()?.failure_stage).toBe('load');
      expect(diagnostics.active()?.failure_code).toBe('ERR_ACCESS_DENIED');
      monotonic = 5200;
      session.bind({ vid: 'v1', quality: '720P' });
      monotonic = 5300;
      session.loaded({ duration: 60 });
      expect(diagnostics.active()?.recovered).toBe(true);
      expect(playbackDiagnosticStatusKey(diagnostics.active()!)).toBe(
        'player.diagnostics.status.recovered',
      );
      expect(diagnostics.active()?.failure_code).toBe('ERR_ACCESS_DENIED');
      wall = 9000;
      session.end();
      session.end();
      session.finalizeFailed();
      await diagnostics.flush();
      expect(diagnostics.history().length).toBe(1);
      expect(diagnostics.history()[0].status).toBe('ended');
      expect(diagnostics.history()[0].recovered).toBe(true);
      expect(diagnostics.history()[0].failure_stage).toBe('load');

      const prepare = diagnostics.begin({ providerId: 'hongguo' });
      prepare.fail('prepare', 'CORE_NOT_IMPLEMENTED');
      prepare.finalizeFailed();
      await diagnostics.flush();
      expect(diagnostics.history().length).toBe(2);
      expect(diagnostics.history()[0].status).toBe('failed');
      expect(diagnostics.history()[0].failure_stage).toBe('prepare');
      expect(diagnostics.history()[0].failure_code).toBe('CORE_NOT_IMPLEMENTED');
      diagnostics.dispose();
    });
  });

  test('playback diagnostics: formatting distinguishes missing, zero and average encoding bitrate', async () => {
    await withLocale('zh', async () => {
      expect(averageBitrateBps(undefined, 10_000)).toBeUndefined();
      expect(averageBitrateBps(1_000_000, undefined)).toBeUndefined();
      expect(averageBitrateBps(0, 10_000)).toBeUndefined();
      expect(averageBitrateBps(1_000_000, 0)).toBeUndefined();
      expect(averageBitrateBps(1_500_000, 10_000)).toBe(1_200_000);
      expect(formatPlaybackBitrate(undefined, 10_000)).toBe('—');
      expect(formatPlaybackBitrate(1_000_000, undefined)).toBe('—');
      expect(formatPlaybackBitrate(1_500_000, 10_000)).toBe('1.2 Mbps');
      expect(formatPlaybackBitrate(100_000, 8_000)).toBe('100 kbps');
      expect(formatPlaybackDiagnosticDuration(undefined)).toBe('—');
      expect(formatPlaybackDiagnosticDuration(0)).toBe('0 毫秒');
      expect(formatPlaybackDiagnosticDuration(999)).toBe('999 毫秒');
      expect(formatPlaybackDiagnosticDuration(1000)).toBe('1 秒');
      expect(formatPlaybackDiagnosticDuration(12_345)).toBe('12.3 秒');
      expect(formatPlaybackDiagnosticSize(undefined, 720)).toBe('—');
      expect(formatPlaybackDiagnosticSize(0, 720)).toBe('—');
      expect(formatPlaybackDiagnosticSize(1280, 720)).toBe('1,280×720');
      expect(formatPlaybackDiagnosticFrames(undefined)).toBe('—');
      expect(formatPlaybackDiagnosticFrames(0)).toBe('0');
      expect(formatPlaybackDiagnosticFrames(0, 100)).toContain('0 / 100');
      expect(formatPlaybackDiagnosticFrames(5, 2)).toBe('5');

      const hls = {
        started_at: 10,
        provider_id: 'hongguo',
        status: 'ended' as const,
        duration_ms: 60_000,
        quality: 'auto',
      };
      expect(rowValue(playbackDiagnosticRows(hls), 'bitrate')).toBe('—');
      expect(rowValue(playbackDiagnosticRows(hls), 'dropped')).toBe('—');
      expect(rowValue(playbackDiagnosticRows(hls), 'first-frame')).toBe('—');
    });
  });

  test('playback diagnostics: versioned local storage is bounded, recoverable and independent', async () => {
    const valid = storedSession(5_000, { status: 'ended' });
    expect(
      parseStoredPlaybackDiagnostics(JSON.stringify({ version: 1, sessions: [valid] })).length,
    ).toBe(1);
    expect(
      parseStoredPlaybackDiagnostics(JSON.stringify({ version: 2, sessions: [valid] })).length,
    ).toBe(0);
    expect(parseStoredPlaybackDiagnostics('not json').length).toBe(0);
    expect(
      parseStoredPlaybackDiagnostics(
        JSON.stringify({ version: 1, sessions: [{ ...valid, secret: 'x' }] }),
      ).length,
    ).toBe(0);
    expect(
      parseStoredPlaybackDiagnostics(
        JSON.stringify({ version: 1, sessions: [{ ...valid, prepare_ms: -1 }] }),
      ).length,
    ).toBe(0);

    const disk = memoryStorage();
    let monotonic = 0;
    let wall = 1000;
    const diagnostics = createPlaybackDiagnostics({
      storage: disk.storage,
      monotonic: () => monotonic,
      wall: () => wall,
      limit: 2,
    });
    await diagnostics.ready();
    for (let index = 0; index < 3; index++) {
      const session = diagnostics.begin({ providerId: 'hongguo' });
      session.bind({ vid: `v${index}`, quality: '720P' });
      wall += 1000;
      session.end();
    }
    await diagnostics.flush();
    expect(diagnostics.history().length).toBe(2);
    expect(diagnostics.history()[0].started_at).toBeGreaterThan(
      diagnostics.history()[1].started_at,
    );
    const raw = disk.map.get(PLAYBACK_DIAGNOSTICS_STORAGE_KEY)!;
    const stored = parseStoredPlaybackDiagnostics(raw, 2);
    expect(stored.length).toBe(2);
    diagnostics.dispose();

    const restarted = createPlaybackDiagnostics({ storage: disk.storage, limit: 2 });
    await restarted.ready();
    expect(restarted.history().length).toBe(2);
    expect(restarted.history()[0].started_at).toBe(stored[0].started_at);
    restarted.dispose();

    // A write failure keeps the in-memory summary and never throws into playback.
    const failing = memoryStorage();
    failing.fail(true);
    const memory = createPlaybackDiagnostics({ storage: failing.storage, wall: () => 7000 });
    await memory.ready();
    const session = memory.begin({ providerId: 'hongguo' });
    session.bind({ vid: 'v', quality: '720P' });
    session.end();
    await memory.flush();
    expect(memory.history().length).toBe(1);
    memory.dispose();

    // Corrupt or unreadable storage resolves to an empty history rather than throwing.
    const corrupted = memoryStorage({ [PLAYBACK_DIAGNOSTICS_STORAGE_KEY]: '{broken' });
    const empty = createPlaybackDiagnostics({ storage: corrupted.storage });
    await empty.ready();
    expect(empty.loaded()).toBe(true);
    expect(empty.history()).toEqual([]);
    empty.dispose();

    // Restoring settings prefers does not rewrite the separate playback-diagnostics key.
    const independent = memoryStorage({
      [PLAYBACK_DIAGNOSTICS_STORAGE_KEY]: JSON.stringify({ version: 1, sessions: [valid] }),
      [SETTINGS_STORAGE_KEY]: JSON.stringify({ theme: 'dark' }),
    });
    const settings = createSettings({ storage: independent.storage });
    await settle();
    settings.reset();
    await settings.flush();
    expect(independent.map.get(PLAYBACK_DIAGNOSTICS_STORAGE_KEY)).toContain('hongguo');
    expect(PLAYBACK_DIAGNOSTICS_STORAGE_KEY).not.toBe(SETTINGS_STORAGE_KEY);
    expect(PLAYBACK_DIAGNOSTICS_LIMIT).toBe(5);
  });

  test('playback diagnostics: message sanitization keeps only short redacted text', () => {
    const clean = sanitizePlaybackDiagnosticMessage(
      `failed https://media.example/a.m3u8?token=${'abc123'} `
        + 'C:\\Users\\me\\show.mp4 127.0.0.1:9000 owner_id=7 '
        + 'eyJeyJhbGciOiJIUzI1NiJ9',
    );
    expect(clean.includes('https://')).toBe(false);
    expect(clean.includes('media.example')).toBe(false);
    expect(clean.includes('sign=abc')).toBe(false);
    expect(clean.includes('abc123')).toBe(false);
    expect(clean.includes('C:\\Users')).toBe(false);
    expect(clean.includes('127.0.0.1')).toBe(false);
    expect(clean.includes('owner_id=7')).toBe(false);
    expect(clean.length).toBeLessThanOrEqual(240);
    expect(sanitizePlaybackDiagnosticMessage('x'.repeat(1000)).length).toBeLessThanOrEqual(240);
  });
}
