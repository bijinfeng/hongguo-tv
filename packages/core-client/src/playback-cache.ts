import type { components } from '../../contracts/src/index';
import { CoreError, request } from './index';

export type PlaybackCacheUsage = components['schemas']['PlaybackCacheUsageDto'];
export type PlaybackCacheClearResult = components['schemas']['PlaybackCacheClearResultDto'];

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const only = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).every((key) => keys.includes(key));
const count = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const invalid = () =>
  new CoreError('播放缓存响应无效，请重试', 'PLAYBACK_CACHE_RESPONSE_INVALID', 502);

export function validPlaybackCacheUsage(value: unknown): value is PlaybackCacheUsage {
  return (
    record(value)
    && only(value, ['used_bytes', 'reclaimable_entries'])
    && count(value.used_bytes)
    && count(value.reclaimable_entries)
  );
}

export function validPlaybackCacheClearResult(
  value: unknown,
): value is PlaybackCacheClearResult {
  return (
    record(value)
    && only(value, ['removed_entries', 'usage'])
    && count(value.removed_entries)
    && validPlaybackCacheUsage(value.usage)
  );
}

export async function readPlaybackCache(abort?: AbortSignal): Promise<PlaybackCacheUsage> {
  const value = await request<unknown>('/api/v1/play/cache', abort);
  if (!validPlaybackCacheUsage(value)) throw invalid();
  return value;
}

export async function clearPlaybackCache(
  abort?: AbortSignal,
): Promise<PlaybackCacheClearResult> {
  const value = await request<unknown>('/api/v1/play/cache/clear', abort, {});
  if (!validPlaybackCacheClearResult(value)) throw invalid();
  return value;
}
