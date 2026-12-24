import { batch, cleanup, signal } from 'nsh';
import {
  clearPlaybackCache,
  type PlaybackCacheClearResult,
  type PlaybackCacheUsage,
  readPlaybackCache,
} from '../../core-client/src/index';
import { type LocalizedText, resolveText, text } from './i18n';

export interface PlaybackCacheClient {
  read(abort?: AbortSignal): Promise<PlaybackCacheUsage>;
  clear(abort?: AbortSignal): Promise<PlaybackCacheClearResult>;
}

const defaultClient: PlaybackCacheClient = {
  read: (abort) => readPlaybackCache(abort),
  clear: (abort) => clearPlaybackCache(abort),
};

/** Readable units with at most one decimal; small live bytes never look like an empty cache. */
export function formatPlaybackCacheBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.floor(bytes)} B`;
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (unit < units.length - 1 && value >= 1024) {
    value /= 1024;
    unit++;
  }
  let rounded = Math.round(value * 10) / 10;
  if (rounded >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
    rounded = Math.round(value * 10) / 10;
  }
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} ${units[unit]}`;
}

/**
 * One local-data panel's live cache state. Reads and cleanup are fenced independently so a late
 * read can never overwrite a confirmed cleanup, and unmounting drops every late result.
 */
export function createPlaybackCacheState(client: PlaybackCacheClient = defaultClient) {
  const usage = signal<PlaybackCacheUsage | undefined>(undefined);
  const loading = signal(false);
  const clearing = signal(false);
  const errorText = signal<LocalizedText | undefined>(undefined);
  const noticeText = signal<LocalizedText | undefined>(undefined);
  let readRevision = 0;
  let clearRevision = 0;
  let disposed = false;
  let readAbort: AbortController | undefined;
  let clearAbort: AbortController | undefined;
  let clearFailed = false;

  const refresh = async () => {
    if (disposed) return;
    readAbort?.abort();
    const owned = ++readRevision;
    const controller = new AbortController();
    readAbort = controller;
    batch(() => {
      loading.set(true);
      errorText.set(undefined);
      noticeText.set(undefined);
    });
    try {
      const next = await client.read(controller.signal);
      if (disposed || owned !== readRevision || controller.signal.aborted) return;
      batch(() => {
        usage.set(next);
        clearFailed = false;
      });
    } catch {
      if (disposed || owned !== readRevision || controller.signal.aborted) return;
      clearFailed = false;
      errorText.set(text('settings.localData.cacheLoadFailed'));
    } finally {
      if (!disposed && owned === readRevision) {
        loading.set(false);
        readAbort = undefined;
      }
    }
  };

  const clear = async () => {
    if (disposed || clearing()) return;
    const current = usage();
    if (!current || current.reclaimable_entries <= 0) return;
    readRevision++;
    readAbort?.abort();
    readAbort = undefined;
    loading.set(false);
    const owned = ++clearRevision;
    const controller = new AbortController();
    clearAbort = controller;
    batch(() => {
      clearing.set(true);
      errorText.set(undefined);
      noticeText.set(undefined);
    });
    try {
      const result = await client.clear(controller.signal);
      if (disposed || owned !== clearRevision || controller.signal.aborted) return;
      batch(() => {
        usage.set(result.usage);
        clearFailed = false;
        noticeText.set(
          result.removed_entries > 0
            ? text('settings.localData.cacheCleared', { count: result.removed_entries })
            : text('settings.localData.cacheClearedNone'),
        );
      });
    } catch {
      if (disposed || owned !== clearRevision || controller.signal.aborted) return;
      clearFailed = true;
      errorText.set(text('settings.localData.cacheClearFailed'));
    } finally {
      if (!disposed && owned === clearRevision) {
        clearing.set(false);
        clearAbort = undefined;
      }
    }
  };

  const retry = async () => {
    if (clearFailed && (usage()?.reclaimable_entries ?? 0) > 0) await clear();
    else await refresh();
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    readRevision++;
    clearRevision++;
    readAbort?.abort();
    clearAbort?.abort();
    readAbort = undefined;
    clearAbort = undefined;
    loading.set(false);
    clearing.set(false);
  };
  cleanup(dispose);

  return {
    usage,
    loading,
    clearing,
    error: () => resolveText(errorText()),
    notice: () => resolveText(noticeText()),
    refresh,
    clear,
    retry,
    dispose,
  };
}

export type PlaybackCacheState = ReturnType<typeof createPlaybackCacheState>;
