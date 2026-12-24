import { cleanup, locale, signal, Storage } from 'nsh';
import { t, type TranslationKey } from 'nsh/i18n';
import { sanitizeDiagnosticText } from './diagnostics';
import { errorMessage } from './error-messages';
import { chinaTimeLabel } from './format';
import { resolveText } from './i18n';
import type { SettingsStorage } from './settings';

/** Device-local playback summaries; independent of Preferences so a settings reset keeps them. */
export const PLAYBACK_DIAGNOSTICS_STORAGE_KEY = 'hongguo.playback-diagnostics.v1';
export const PLAYBACK_DIAGNOSTICS_VERSION = 1;
export const PLAYBACK_DIAGNOSTICS_LIMIT = 5;
export const PLAYBACK_DIAGNOSTIC_MESSAGE_LIMIT = 240;
export const PLAYBACK_DIAGNOSTICS_MAX_BYTES = 16 * 1024;
export const UNAVAILABLE_DIAGNOSTIC_VALUE = '—';

export type PlaybackDiagnosticStatus = 'playing' | 'ended' | 'failed';
export type PlaybackFailureStage = 'prepare' | 'load' | 'playback';

/** The only fields a playback summary may hold in memory, on disk or on screen. */
export interface PlaybackDiagnosticSummary {
  started_at: number;
  recorded_at?: number;
  provider_id: string;
  quality?: string;
  video_codec?: string;
  width?: number;
  height?: number;
  duration_ms?: number;
  prepare_ms?: number;
  load_ms?: number;
  first_frame_ms?: number;
  content_length_bytes?: number;
  dropped_frames?: number;
  total_frames?: number;
  status: PlaybackDiagnosticStatus;
  recovered?: boolean;
  failure_stage?: PlaybackFailureStage;
  failure_code?: string;
  failure_message?: string;
}

const SESSION_KEYS: readonly string[] = [
  'started_at',
  'recorded_at',
  'provider_id',
  'quality',
  'video_codec',
  'width',
  'height',
  'duration_ms',
  'prepare_ms',
  'load_ms',
  'first_frame_ms',
  'content_length_bytes',
  'dropped_frames',
  'total_frames',
  'status',
  'recovered',
  'failure_stage',
  'failure_code',
  'failure_message',
];

const MAX_TIMING_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_DIMENSION = 100_000;
const MAX_FRAMES = Number.MAX_SAFE_INTEGER;

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isNonNegativeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

const isPositiveInteger = (value: unknown): value is number =>
  isNonNegativeInteger(value) && value > 0;

const isBoundedInteger = (value: unknown, max: number): value is number =>
  isNonNegativeInteger(value) && value <= max;

const isTimestamp = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

const token = (value: unknown, max: number): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, max);
};

const providerToken = (value: unknown): string => {
  const cleaned = token(value, 64)?.replace(/[^A-Za-z0-9_.:-]/g, '');
  return cleaned ? cleaned : 'unknown';
};

const isProviderId = (value: unknown): value is string =>
  typeof value === 'string'
  && value.length > 0
  && value.length <= 64
  && /^[A-Za-z0-9_.:-]+$/.test(value);

const errorCode = (value: unknown): string => {
  const cleaned = token(value, 64);
  return cleaned && /^[A-Z][A-Z0-9_]*$/.test(cleaned) ? cleaned : 'VIDEO_UNKNOWN_ERROR';
};

/** Stable code from a caught playback failure, with the product's fixed fallback. */
export function playbackDiagnosticErrorCode(error: unknown): string {
  if (error && typeof error === 'object') {
    return errorCode((error as { code?: unknown }).code);
  }
  return 'VIDEO_UNKNOWN_ERROR';
}

/** A short, redacted failure sentence suitable for local diagnostics or storage. */
export function playbackDiagnosticFailureMessage(error: unknown): string | undefined {
  if (typeof error === 'string') {
    const cleaned = sanitizePlaybackDiagnosticMessage(error);
    return cleaned || undefined;
  }
  if (error && typeof error === 'object') {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string') {
      const cleaned = sanitizePlaybackDiagnosticMessage(message);
      return cleaned || undefined;
    }
  }
  return undefined;
}

/**
 * Stronger redaction for local playback summaries: in addition to the reporting sanitizer's
 * query/token/contact rules, drop URLs, loopback hosts, filesystem paths and long opaque tokens.
 */
export function sanitizePlaybackDiagnosticMessage(text: string): string {
  if (!text) return '';
  let value = sanitizeDiagnosticText(text, PLAYBACK_DIAGNOSTIC_MESSAGE_LIMIT * 4);
  value = value.replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s]+/gi, '[url]');
  value = value.replace(/\/\/[^\s]+/g, '[url]');
  value = value.replace(
    /(?:localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[::1\]|::1)(?::\d{1,5})?/gi,
    '[host]',
  );
  value = value.replace(/(?:[A-Za-z]:[\\/]|\\\\)[^\s)"'`,;]*/g, '[path]');
  value = value.replace(/(^|[\s("'`=:;,])\/[^\s)"'`,;]*/g, '$1[path]');
  value = value.replace(
    /\b(?:token|access[_-]?token|refresh[_-]?token|id[_-]?token|sign|signature|key|api[_-]?key|secret|authorization|auth|bearer|password|passcode|passwd|pwd|account|account[_-]?id|owner|owner[_-]?id|user[_-]?id|uid|session|session[_-]?id|credential)\s*[:=]\s*[^\s,;)"']+/gi,
    '[redacted]',
  );
  value = value.replace(/\b[A-Za-z0-9_-]{24,}\b/g, '[redacted]');
  value = value.replace(/\s+/g, ' ').trim();
  if (value.length > PLAYBACK_DIAGNOSTIC_MESSAGE_LIMIT) {
    value = `${value.slice(0, PLAYBACK_DIAGNOSTIC_MESSAGE_LIMIT - 1)}…`;
  }
  return value;
}

function whitelistSummary(source: PlaybackDiagnosticSummary): PlaybackDiagnosticSummary {
  const value: PlaybackDiagnosticSummary = {
    started_at: source.started_at,
    provider_id: providerToken(source.provider_id),
    status: source.status,
  };
  if (isTimestamp(source.recorded_at)) value.recorded_at = source.recorded_at;
  const quality = token(source.quality, 32);
  if (quality) value.quality = quality;
  const codec = token(source.video_codec, 32);
  if (codec) value.video_codec = codec;
  if (isBoundedInteger(source.width, MAX_DIMENSION) && source.width > 0) value.width = source.width;
  if (
    isBoundedInteger(source.height, MAX_DIMENSION)
    && source.height > 0
  ) {
    value.height = source.height;
  }
  if (isBoundedInteger(source.duration_ms, MAX_TIMING_MS) && source.duration_ms > 0) {
    value.duration_ms = source.duration_ms;
  }
  if (isBoundedInteger(source.prepare_ms, MAX_TIMING_MS)) value.prepare_ms = source.prepare_ms;
  if (isBoundedInteger(source.load_ms, MAX_TIMING_MS)) value.load_ms = source.load_ms;
  if (isBoundedInteger(source.first_frame_ms, MAX_TIMING_MS)) {
    value.first_frame_ms = source.first_frame_ms;
  }
  if (isNonNegativeInteger(source.content_length_bytes)) {
    value.content_length_bytes = source.content_length_bytes;
  }
  if (isBoundedInteger(source.dropped_frames, MAX_FRAMES)) {
    value.dropped_frames = source.dropped_frames;
  }
  if (isBoundedInteger(source.total_frames, MAX_FRAMES) && source.total_frames > 0) {
    value.total_frames = source.total_frames;
  }
  if (source.recovered === true) value.recovered = true;
  if (
    source.failure_stage === 'prepare'
    || source.failure_stage === 'load'
    || source.failure_stage === 'playback'
  ) {
    value.failure_stage = source.failure_stage;
  }
  if (source.failure_code) value.failure_code = errorCode(source.failure_code);
  if (source.failure_message) {
    const message = sanitizePlaybackDiagnosticMessage(source.failure_message);
    if (message) value.failure_message = message;
  }
  return value;
}

/** Validate one stored session; any unknown field or out-of-range value rejects the record. */
function parseStoredSummary(raw: unknown): PlaybackDiagnosticSummary | undefined {
  if (!record(raw)) return undefined;
  if (!Object.keys(raw).every((key) => SESSION_KEYS.includes(key))) return undefined;
  if (!isTimestamp(raw.started_at) || !isTimestamp(raw.recorded_at)) return undefined;
  if (!isProviderId(raw.provider_id)) return undefined;
  const provider = raw.provider_id;
  if (raw.status !== 'ended' && raw.status !== 'failed') return undefined;
  if (
    raw.quality !== undefined
    && (typeof raw.quality !== 'string' || raw.quality.length === 0 || raw.quality.length > 32)
  ) {
    return undefined;
  }
  if (
    raw.video_codec !== undefined
    && (typeof raw.video_codec !== 'string' || raw.video_codec.length === 0
      || raw.video_codec.length > 32)
  ) {
    return undefined;
  }
  if (
    raw.width !== undefined
    && (!isBoundedInteger(raw.width, MAX_DIMENSION) || raw.width <= 0)
  ) {
    return undefined;
  }
  if (
    raw.height !== undefined
    && (!isBoundedInteger(raw.height, MAX_DIMENSION) || raw.height <= 0)
  ) {
    return undefined;
  }
  for (
    const key of [
      'duration_ms',
      'prepare_ms',
      'load_ms',
      'first_frame_ms',
    ] as const
  ) {
    const value = raw[key];
    if (
      value !== undefined
      && (!isBoundedInteger(value, MAX_TIMING_MS) || (key === 'duration_ms' && value <= 0))
    ) {
      return undefined;
    }
  }
  if (
    raw.content_length_bytes !== undefined && !isNonNegativeInteger(raw.content_length_bytes)
  ) {
    return undefined;
  }
  if (
    raw.dropped_frames !== undefined && !isBoundedInteger(raw.dropped_frames, MAX_FRAMES)
  ) {
    return undefined;
  }
  if (
    raw.total_frames !== undefined
    && (!isBoundedInteger(raw.total_frames, MAX_FRAMES) || raw.total_frames <= 0)
  ) {
    return undefined;
  }
  if (raw.recovered !== undefined && typeof raw.recovered !== 'boolean') return undefined;
  if (
    raw.failure_stage !== undefined
    && raw.failure_stage !== 'prepare'
    && raw.failure_stage !== 'load'
    && raw.failure_stage !== 'playback'
  ) {
    return undefined;
  }
  if (
    raw.failure_code !== undefined
    && (typeof raw.failure_code !== 'string' || !/^[A-Z][A-Z0-9_]{0,63}$/.test(raw.failure_code))
  ) {
    return undefined;
  }
  if (
    raw.failure_message !== undefined
    && (typeof raw.failure_message !== 'string'
      || raw.failure_message.length > PLAYBACK_DIAGNOSTIC_MESSAGE_LIMIT)
  ) {
    return undefined;
  }
  return whitelistSummary({
    started_at: raw.started_at,
    recorded_at: raw.recorded_at,
    provider_id: provider,
    quality: raw.quality as string | undefined,
    video_codec: raw.video_codec as string | undefined,
    width: raw.width as number | undefined,
    height: raw.height as number | undefined,
    duration_ms: raw.duration_ms as number | undefined,
    prepare_ms: raw.prepare_ms as number | undefined,
    load_ms: raw.load_ms as number | undefined,
    first_frame_ms: raw.first_frame_ms as number | undefined,
    content_length_bytes: raw.content_length_bytes as number | undefined,
    dropped_frames: raw.dropped_frames as number | undefined,
    total_frames: raw.total_frames as number | undefined,
    status: raw.status,
    recovered: raw.recovered as boolean | undefined,
    failure_stage: raw.failure_stage as PlaybackFailureStage | undefined,
    failure_code: raw.failure_code as string | undefined,
    failure_message: raw.failure_message as string | undefined,
  });
}

/** Parse the versioned local store; corruption, version mismatch or invalid fields yield []. */
export function parseStoredPlaybackDiagnostics(
  raw: string | null,
  limit = PLAYBACK_DIAGNOSTICS_LIMIT,
): PlaybackDiagnosticSummary[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!record(parsed)) return [];
    if (!Object.keys(parsed).every((key) => key === 'version' || key === 'sessions')) return [];
    if (parsed.version !== PLAYBACK_DIAGNOSTICS_VERSION) return [];
    if (!Array.isArray(parsed.sessions)) return [];
    const sessions: PlaybackDiagnosticSummary[] = [];
    for (const item of parsed.sessions) {
      const summary = parseStoredSummary(item);
      if (!summary) return [];
      sessions.push(summary);
    }
    return sessions.slice(0, Math.max(1, Math.floor(limit)));
  } catch {
    return [];
  }
}

export function averageBitrateBps(contentBytes?: number, durationMs?: number): number | undefined {
  if (!isPositiveInteger(contentBytes) || !isPositiveInteger(durationMs)) return undefined;
  const bps = (contentBytes * 8 * 1000) / durationMs;
  return Number.isFinite(bps) && bps > 0 ? bps : undefined;
}

const localizedNumber = (value: number, maximumFractionDigits = 0): string =>
  new Intl.NumberFormat(locale(), {
    maximumFractionDigits,
    minimumFractionDigits: 0,
  }).format(value);

export function formatPlaybackDiagnosticDuration(ms?: number): string {
  if (!isBoundedInteger(ms, MAX_TIMING_MS)) return UNAVAILABLE_DIAGNOSTIC_VALUE;
  if (ms < 1000) {
    return t('player.diagnostics.unit.ms', { value: localizedNumber(ms) });
  }
  const seconds = ms / 1000;
  const digits = seconds >= 100 ? 0 : seconds >= 10 ? 1 : 2;
  return t('player.diagnostics.unit.seconds', { value: localizedNumber(seconds, digits) });
}

export function formatPlaybackBitrate(contentBytes?: number, durationMs?: number): string {
  const bps = averageBitrateBps(contentBytes, durationMs);
  if (bps === undefined) return UNAVAILABLE_DIAGNOSTIC_VALUE;
  const megabits = bps >= 1_000_000;
  const value = megabits ? bps / 1_000_000 : bps / 1000;
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return t(megabits ? 'player.diagnostics.unit.mbps' : 'player.diagnostics.unit.kbps', {
    value: localizedNumber(value, digits),
  });
}

export function formatPlaybackDiagnosticSize(width?: number, height?: number): string {
  if (
    !isPositiveInteger(width)
    || !isPositiveInteger(height)
    || width > MAX_DIMENSION
    || height > MAX_DIMENSION
  ) {
    return UNAVAILABLE_DIAGNOSTIC_VALUE;
  }
  return `${localizedNumber(width)}×${localizedNumber(height)}`;
}

export function formatPlaybackDiagnosticFrames(dropped?: number, total?: number): string {
  if (!isBoundedInteger(dropped, MAX_FRAMES)) return UNAVAILABLE_DIAGNOSTIC_VALUE;
  const droppedText = localizedNumber(dropped);
  if (!isPositiveInteger(total) || total < dropped) return droppedText;
  const percent = new Intl.NumberFormat(locale(), {
    style: 'percent',
    maximumFractionDigits: 1,
  }).format(dropped / total);
  return t('player.diagnostics.droppedWithTotal', {
    dropped: droppedText,
    total: localizedNumber(total),
    percent,
  });
}

export function formatPlaybackDiagnosticTime(wallMs?: number): string {
  if (!isTimestamp(wallMs)) return UNAVAILABLE_DIAGNOSTIC_VALUE;
  const instant = new Date(wallMs);
  return Number.isNaN(instant.getTime()) ? UNAVAILABLE_DIAGNOSTIC_VALUE : chinaTimeLabel(instant);
}

export function playbackDiagnosticStatusKey(
  summary: Pick<PlaybackDiagnosticSummary, 'status' | 'recovered'>,
): TranslationKey {
  if (summary.status === 'failed') return 'player.diagnostics.status.failed';
  if (summary.recovered) return 'player.diagnostics.status.recovered';
  return summary.status === 'ended'
    ? 'player.diagnostics.status.ended'
    : 'player.diagnostics.status.playing';
}

export function playbackDiagnosticStageKey(stage: PlaybackFailureStage): TranslationKey {
  if (stage === 'prepare') return 'player.diagnostics.stage.prepare';
  if (stage === 'load') return 'player.diagnostics.stage.load';
  return 'player.diagnostics.stage.playback';
}

const videoErrorKeys: Record<string, TranslationKey> = {
  ERR_ACCESS_DENIED: 'player.diagnostics.error.accessDenied',
  ERR_FEATURE_UNAVAILABLE_ON_PLATFORM: 'player.diagnostics.error.unsupported',
  VIDEO_UNKNOWN_ERROR: 'player.diagnostics.error.unknown',
};

function playbackDiagnosticErrorText(code: string): string {
  const direct = videoErrorKeys[code];
  if (direct) return t(direct);
  return resolveText(
    errorMessage({ code }, 'errors.operation.playback')
      ?? { key: 'player.playbackFailed' },
  );
}

export interface PlaybackDiagnosticRow {
  key: string;
  labelKey: TranslationKey;
  value: string;
  description?: string;
  /** Optional visual emphasis for a status or failure; the value text stays the source of truth. */
  tone?: 'error' | 'success' | 'info';
}

/** Presentation rows shared by the settings section and the in-player live panel. */
export function playbackDiagnosticRows(
  summary: PlaybackDiagnosticSummary | undefined,
  providerName?: (providerId: string) => string,
): PlaybackDiagnosticRow[] {
  if (!summary) return [];
  const errorDescription = summary.failure_code
    ? [
      summary.failure_stage ? t(playbackDiagnosticStageKey(summary.failure_stage)) : '',
      playbackDiagnosticErrorText(summary.failure_code),
      summary.failure_message ?? '',
    ].filter(Boolean).join(' · ')
    : '';
  const rows: PlaybackDiagnosticRow[] = [
    {
      key: 'status',
      labelKey: 'player.diagnostics.label.status',
      value: t(playbackDiagnosticStatusKey(summary)),
      ...(summary.status === 'failed'
        ? { tone: 'error' as const }
        : summary.recovered
        ? { tone: 'success' as const }
        : summary.status === 'playing'
        ? { tone: 'info' as const }
        : {}),
    },
    {
      key: 'provider',
      labelKey: 'player.diagnostics.label.provider',
      value: providerName?.(summary.provider_id) ?? summary.provider_id,
    },
    {
      key: 'prepare',
      labelKey: 'player.diagnostics.label.prepare',
      value: formatPlaybackDiagnosticDuration(summary.prepare_ms),
    },
    {
      key: 'load',
      labelKey: 'player.diagnostics.label.load',
      value: formatPlaybackDiagnosticDuration(summary.load_ms),
    },
    {
      key: 'first-frame',
      labelKey: 'player.diagnostics.label.firstFrame',
      value: formatPlaybackDiagnosticDuration(summary.first_frame_ms),
    },
    {
      key: 'quality',
      labelKey: 'player.diagnostics.label.quality',
      value: summary.quality ?? UNAVAILABLE_DIAGNOSTIC_VALUE,
    },
    {
      key: 'codec',
      labelKey: 'player.diagnostics.label.codec',
      value: summary.video_codec ?? UNAVAILABLE_DIAGNOSTIC_VALUE,
    },
    {
      key: 'size',
      labelKey: 'player.diagnostics.label.size',
      value: formatPlaybackDiagnosticSize(summary.width, summary.height),
    },
    {
      key: 'duration',
      labelKey: 'player.diagnostics.label.duration',
      value: formatPlaybackDiagnosticDuration(summary.duration_ms),
    },
    {
      key: 'bitrate',
      labelKey: 'player.diagnostics.label.bitrate',
      value: formatPlaybackBitrate(summary.content_length_bytes, summary.duration_ms),
      description: t('player.diagnostics.bitrateNote'),
    },
    {
      key: 'dropped',
      labelKey: 'player.diagnostics.label.dropped',
      value: formatPlaybackDiagnosticFrames(summary.dropped_frames, summary.total_frames),
    },
    {
      key: 'error',
      labelKey: 'player.diagnostics.label.error',
      value: summary.failure_code ?? UNAVAILABLE_DIAGNOSTIC_VALUE,
      ...(errorDescription ? { description: errorDescription } : {}),
      ...(summary.failure_code ? { tone: 'error' as const } : {}),
    },
  ];
  if (summary.recorded_at !== undefined) {
    rows.push({
      key: 'recorded',
      labelKey: 'player.diagnostics.label.recorded',
      value: formatPlaybackDiagnosticTime(summary.recorded_at),
    });
  }
  return rows;
}

export interface PlaybackTelemetryBinding {
  vid: string;
  quality: string;
}

export interface PlaybackDiagnosticSession {
  /** Bind the prepared representation to this attempt and record preparation time. */
  bind(info: {
    vid?: string;
    quality?: string;
    video_codec?: string;
    content_length_bytes?: number;
  }): void;
  /** Metadata is ready; this is host load, never a presented first frame. */
  loaded(info: { duration?: number; width?: number; height?: number }): void;
  progress(duration?: number): void;
  firstFrame(binding: PlaybackTelemetryBinding): void;
  frameCounter(binding: PlaybackTelemetryBinding, dropped: number, total?: number): void;
  /** A pause before the first presented frame permanently leaves first-frame latency absent. */
  lockFirstFrame(): void;
  /** Automatic retry stays in the same summary; timings restart for the new attempt. */
  retryAttempt(): void;
  fail(stage: PlaybackFailureStage, code: string, message?: string): void;
  finalizeFailed(): void;
  end(): void;
  /** Leaving before an end or final failure discards the in-memory session. */
  abandon(): void;
}

export interface PlaybackDiagnosticsOptions {
  storage?: SettingsStorage;
  monotonic?: () => number;
  wall?: () => number;
  limit?: number;
}

const monotonicClock = () => {
  const performance = (globalThis as unknown as { performance?: { now(): number } }).performance;
  return performance ? performance.now() : Date.now();
};

const elapsed = (start: number, end: number): number =>
  Math.min(MAX_TIMING_MS, Math.max(0, Math.round(end - start)));

const utf8Bytes = (value: string): number => {
  let bytes = 0;
  for (const character of value) {
    const point = character.codePointAt(0) ?? 0;
    bytes += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
  }
  return bytes;
};

/** Local playback summaries need only device storage, which every product host provides. */
export function playbackDiagnosticsAvailable(): boolean {
  return true;
}

export function createPlaybackDiagnostics(options: PlaybackDiagnosticsOptions = {}) {
  const storage = options.storage ?? Storage;
  const monotonic = options.monotonic ?? monotonicClock;
  const wall = options.wall ?? (() => Date.now());
  const limit = Math.max(1, Math.floor(options.limit ?? PLAYBACK_DIAGNOSTICS_LIMIT));
  const history = signal<PlaybackDiagnosticSummary[]>([]);
  const active = signal<PlaybackDiagnosticSummary | undefined>(undefined);
  const loaded = signal(false);
  let disposed = false;
  let generation = 0;
  let mutated = false;
  let scheduled = false;
  let writes: Promise<void> = Promise.resolve();

  const boundedSessions = () => {
    const sessions = history().slice(0, limit).map(whitelistSummary);
    while (sessions.length > 1) {
      const payload = JSON.stringify({
        version: PLAYBACK_DIAGNOSTICS_VERSION,
        sessions,
      });
      if (utf8Bytes(payload) <= PLAYBACK_DIAGNOSTICS_MAX_BYTES) break;
      sessions.pop();
    }
    return sessions;
  };

  const persist = () => {
    if (disposed || scheduled) return;
    scheduled = true;
    writes = writes.then(async () => {
      scheduled = false;
      if (disposed) return;
      const payload = JSON.stringify({
        version: PLAYBACK_DIAGNOSTICS_VERSION,
        sessions: boundedSessions(),
      });
      try {
        await storage.setItem(PLAYBACK_DIAGNOSTICS_STORAGE_KEY, payload);
      } catch {
        // Device history is best effort; the current session stays in memory.
      }
    });
  };

  const load = (async () => {
    try {
      const raw = await storage.getItem(PLAYBACK_DIAGNOSTICS_STORAGE_KEY);
      if (disposed) return;
      const stored = parseStoredPlaybackDiagnostics(raw, limit);
      if (!mutated) {
        history.set(stored);
      } else if (stored.length > 0) {
        const merged = [...history(), ...stored]
          .sort((a, b) => (b.recorded_at ?? 0) - (a.recorded_at ?? 0))
          .slice(0, limit);
        history.set(merged);
      }
    } catch {
      if (!disposed && !mutated) history.set([]);
    } finally {
      if (!disposed) loaded.set(true);
    }
  })();

  const append = (summary: PlaybackDiagnosticSummary) => {
    mutated = true;
    history.set([summary, ...history()].slice(0, limit));
    persist();
  };

  const begin = (input: { providerId: string }): PlaybackDiagnosticSession => {
    if (disposed) {
      return {
        bind() {},
        loaded() {},
        progress() {},
        firstFrame() {},
        frameCounter() {},
        lockFirstFrame() {},
        retryAttempt() {},
        fail() {},
        finalizeFailed() {},
        end() {},
        abandon() {},
      };
    }
    const owner = ++generation;
    let finalized = false;
    let attempt = 0;
    let attemptStart = monotonic();
    let preparedAt: number | undefined;
    let isLoaded = false;
    let firstFrameLocked = false;
    let mediaVid: string | undefined;
    const state: PlaybackDiagnosticSummary = {
      started_at: wall(),
      provider_id: providerToken(input.providerId),
      status: 'playing',
    };
    const live = () => !disposed && owner === generation;
    const publish = () => {
      if (live()) active.set(whitelistSummary(state));
    };
    active.set(whitelistSummary(state));

    const bindingMatches = (binding: PlaybackTelemetryBinding): boolean =>
      !!mediaVid
      && !!state.quality
      && binding.vid === mediaVid
      && binding.quality === state.quality;

    const finalize = (status: 'ended' | 'failed') => {
      if (!live() || finalized) return;
      finalized = true;
      state.status = status;
      state.recorded_at = wall();
      if (status === 'failed') state.recovered = false;
      const summary = whitelistSummary(state);
      active.set(summary);
      append(summary);
    };

    return {
      bind(info) {
        if (!live() || finalized) return;
        const now = monotonic();
        if (preparedAt === undefined) {
          preparedAt = now;
          state.prepare_ms = elapsed(attemptStart, now);
        }
        const vid = token(info.vid, 128);
        mediaVid = vid;
        const quality = token(info.quality, 32);
        if (quality) state.quality = quality;
        const codec = token(info.video_codec, 32);
        if (codec) state.video_codec = codec;
        if (isNonNegativeInteger(info.content_length_bytes)) {
          state.content_length_bytes = info.content_length_bytes;
        }
        publish();
      },
      loaded(info) {
        if (!live() || finalized || preparedAt === undefined || isLoaded) return;
        isLoaded = true;
        state.load_ms = elapsed(preparedAt, monotonic());
        if (
          typeof info.duration === 'number'
          && Number.isFinite(info.duration)
          && info.duration > 0
        ) {
          const durationMs = Math.round(info.duration * 1000);
          if (isBoundedInteger(durationMs, MAX_TIMING_MS) && durationMs > 0) {
            state.duration_ms = durationMs;
          }
        }
        if (
          isPositiveInteger(info.width)
          && info.width <= MAX_DIMENSION
          && isPositiveInteger(info.height)
          && info.height <= MAX_DIMENSION
        ) {
          state.width = info.width;
          state.height = info.height;
        }
        if (attempt > 0 && state.failure_stage) state.recovered = true;
        publish();
      },
      progress(duration) {
        if (!live() || finalized) return;
        if (
          typeof duration !== 'number'
          || !Number.isFinite(duration)
          || duration <= 0
        ) {
          return;
        }
        const durationMs = Math.round(duration * 1000);
        if (
          !isBoundedInteger(durationMs, MAX_TIMING_MS)
          || durationMs <= 0
          || state.duration_ms === durationMs
        ) {
          return;
        }
        state.duration_ms = durationMs;
        publish();
      },
      firstFrame(binding) {
        if (
          !live()
          || finalized
          || !isLoaded
          || firstFrameLocked
          || state.first_frame_ms !== undefined
          || !bindingMatches(binding)
        ) {
          return;
        }
        state.first_frame_ms = elapsed(attemptStart, monotonic());
        publish();
      },
      frameCounter(binding, dropped, total) {
        if (
          !live()
          || finalized
          || preparedAt === undefined
          || !bindingMatches(binding)
          || !isBoundedInteger(dropped, MAX_FRAMES)
        ) {
          return;
        }
        state.dropped_frames = dropped;
        if (isBoundedInteger(total, MAX_FRAMES) && total > 0) {
          state.total_frames = total;
        } else {
          delete state.total_frames;
        }
        publish();
      },
      lockFirstFrame() {
        if (!live() || finalized || state.first_frame_ms !== undefined) return;
        firstFrameLocked = true;
      },
      retryAttempt() {
        if (!live() || finalized) return;
        attempt++;
        attemptStart = monotonic();
        preparedAt = undefined;
        isLoaded = false;
        firstFrameLocked = false;
        mediaVid = undefined;
        state.status = 'playing';
        delete state.prepare_ms;
        delete state.load_ms;
        delete state.first_frame_ms;
        delete state.duration_ms;
        delete state.width;
        delete state.height;
        delete state.content_length_bytes;
        delete state.dropped_frames;
        delete state.total_frames;
        delete state.recovered;
        publish();
      },
      fail(stage, code, message) {
        if (!live() || finalized) return;
        state.status = 'failed';
        state.failure_stage = stage;
        state.failure_code = errorCode(code);
        const cleaned = message ? sanitizePlaybackDiagnosticMessage(message) : '';
        if (cleaned) state.failure_message = cleaned;
        else delete state.failure_message;
        delete state.recovered;
        publish();
      },
      finalizeFailed() {
        finalize('failed');
      },
      end() {
        finalize('ended');
      },
      abandon() {
        if (!live()) return;
        generation++;
        active.set(undefined);
      },
    };
  };

  cleanup(() => {
    if (disposed) return;
    disposed = true;
    generation++;
    active.set(undefined);
  });

  return {
    history: () => history(),
    active: () => active(),
    loaded: () => loaded(),
    ready: () => load,
    begin,
    flush: () => writes,
    dispose() {
      if (disposed) return;
      disposed = true;
      generation++;
      active.set(undefined);
    },
  };
}

export type PlaybackDiagnostics = ReturnType<typeof createPlaybackDiagnostics>;
