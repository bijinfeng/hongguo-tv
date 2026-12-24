import * as platform from 'nsh';

import type { PlaybackTelemetryBinding } from '../../playback-diagnostics';

/** Optional host-to-player telemetry event; absent platforms simply never emit it. */
export const PLAYBACK_TELEMETRY_EVENT = 'playback-telemetry';

export type PlaybackTelemetryEvent =
  | {
    kind: 'first-frame';
    binding: PlaybackTelemetryBinding;
  }
  | {
    kind: 'frame-counter';
    binding: PlaybackTelemetryBinding;
    dropped_frames: number;
    total_frames?: number;
  };

interface HostEvents {
  on(name: string, listener: (payload: unknown) => void): () => void;
}

const hostEvents = (): HostEvents | undefined => {
  const host = (platform as { host?: Partial<HostEvents> }).host;
  return host && typeof host.on === 'function' ? host as HostEvents : undefined;
};

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const nonEmptyToken = (value: unknown, max: number): string | undefined => {
  if (typeof value !== 'string' || value.length === 0 || value.length > max) return undefined;
  if (/[\u0000-\u001f\u007f]/.test(value)) return undefined;
  return value;
};

const nonNegativeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** Nil-safe parser for the optional host event; malformed signals are ignored, never zero-filled. */
export function parsePlaybackTelemetryEvent(payload: unknown): PlaybackTelemetryEvent | undefined {
  if (!record(payload)) return undefined;
  const vid = nonEmptyToken(payload.vid, 128);
  const quality = nonEmptyToken(payload.quality, 32);
  if (!vid || !quality) return undefined;
  const binding = { vid, quality };
  if (payload.kind === 'first-frame') return { kind: 'first-frame', binding };
  if (payload.kind !== 'frame-counter' || !nonNegativeInteger(payload.dropped_frames)) {
    return undefined;
  }
  const total = payload.total_frames;
  const totalFrames = typeof total === 'number'
      && Number.isSafeInteger(total)
      && total > 0
      && total >= payload.dropped_frames
    ? total
    : undefined;
  return {
    kind: 'frame-counter',
    binding,
    dropped_frames: payload.dropped_frames,
    ...(totalFrames === undefined ? {} : { total_frames: totalFrames }),
  };
}

/**
 * Whether this host can carry optional player telemetry events. The event channel exists even
 * when no call handlers are configured (`host.available()` is about `host.call`); a platform
 * without an observer simply never emits, leaving the fields absent.
 */
export function playbackTelemetryAvailable(): boolean {
  return hostEvents() !== undefined;
}

/**
 * Listens for host player telemetry. NSH 0.10.1 has no native presented-frame event, so platforms
 * that cannot observe it remain silent; callers keep the associated fields absent.
 */
export function subscribePlaybackTelemetry(
  listener: (event: PlaybackTelemetryEvent) => void,
): () => void {
  const host = hostEvents();
  if (!host) return () => {};
  try {
    const stop = host.on(PLAYBACK_TELEMETRY_EVENT, (payload) => {
      const event = parsePlaybackTelemetryEvent(payload);
      if (event) listener(event);
    });
    return typeof stop === 'function' ? stop : () => {};
  } catch {
    return () => {};
  }
}
