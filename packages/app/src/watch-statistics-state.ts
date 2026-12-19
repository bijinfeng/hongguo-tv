import { signal } from 'nsh';
import type {
  Account,
  WatchStatisticsQuery,
  WatchStatisticsSnapshot,
} from '../../core-client/src/index';
import {
  appendWatchStatistics,
  readWatchStatistics,
  resetWatchStatistics,
  type WatchStatisticsBatch,
} from '../../core-client/src/index';
import type { WatchStatisticsBatch as CollectedBatch } from './watch-statistics';
import { errorMessage } from './error-messages';
import { type LocalizedText, resolveText } from './i18n';

/** The transport this state writes through; tests inject a fake to control response order. */
export interface WatchStatisticsClient {
  read(query: WatchStatisticsQuery): Promise<WatchStatisticsSnapshot>;
  append(
    query: WatchStatisticsQuery,
    batch: WatchStatisticsBatch,
  ): Promise<{ snapshot: WatchStatisticsSnapshot }>;
  reset(query: WatchStatisticsQuery): Promise<WatchStatisticsSnapshot>;
}

const defaultClient: WatchStatisticsClient = {
  read: (query) => readWatchStatistics(query),
  append: (query, batch) => appendWatchStatistics(query, batch),
  reset: (query) => resetWatchStatistics(query),
};

const today = () => {
  const value = new Date();
  const year = String(value.getFullYear()).padStart(4, '0');
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export function createWatchStatisticsState(
  account: () => Account | undefined,
  client: WatchStatisticsClient = defaultClient,
) {
  const snapshot = signal<WatchStatisticsSnapshot | undefined>(undefined);
  const loading = signal(false);
  const errorText = signal<LocalizedText | undefined>(undefined);
  let scopeKey = '';
  let revision = 0;
  let writes = 0;
  let loads = 0;
  let active: Promise<WatchStatisticsSnapshot | undefined> | undefined;

  const scope = () => {
    const value = account();
    if (!value || typeof value.owner_epoch !== 'string') return undefined;
    return { ownerId: value.owner_id ?? '', ownerEpoch: value.owner_epoch };
  };
  const key = (value: ReturnType<typeof scope>) =>
    value ? `${value.ownerId}\u0000${value.ownerEpoch}` : '';
  // Loading is shared by reads and resets, so the last one to finish must not hide a newer one.
  const beginLoad = () => {
    loads++;
    loading.set(true);
  };
  const endLoad = () => {
    loads = Math.max(0, loads - 1);
    if (loads === 0) loading.set(false);
  };

  const refetch = async (force = true) => {
    const current = scope();
    if (!current) return undefined;
    const currentKey = key(current);
    if (!force && snapshot() && scopeKey === currentKey) return snapshot();
    const owned = ++revision;
    beginLoad();
    errorText.set(undefined);
    const request = client.read({ ...current, day: today() });
    active = request;
    try {
      const result = await request;
      if (owned !== revision || key(scope()) !== currentKey) return undefined;
      scopeKey = currentKey;
      snapshot.set(result);
      return result;
    } catch (cause) {
      if (owned === revision && key(scope()) === currentKey) {
        errorText.set(errorMessage(cause, 'errors.operation.load'));
      }
      return undefined;
    } finally {
      if (active === request) active = undefined;
      endLoad();
    }
  };

  const ensure = () => refetch(false);

  const append = async (batch: CollectedBatch) => {
    const current = scope();
    if (!current || !snapshot() || scopeKey !== key(current)) {
      throw new Error('观看统计范围已变化，请重新加载。');
    }
    // Capture the scope and write order this batch belongs to. A response that lands after an
    // owner switch (including A→B→A, which mints a new epoch) or after a newer write must not
    // replace the snapshot it no longer describes.
    const currentKey = key(current);
    const owned = ++writes;
    const wire: WatchStatisticsBatch = {
      owner_id: batch.ownerId,
      owner_epoch: batch.ownerEpoch,
      id: batch.batchId,
      revision: batch.revision,
      items: batch.items.map((item) => ({
        day: item.day,
        ms: item.durationMs,
        type: item.type,
        ...(item.genre ? { genre: item.genre } : {}),
      })),
    };
    const result = await client.append({ ...current, day: today() }, wire);
    if (owned === writes && key(scope()) === currentKey) snapshot.set(result.snapshot);
    return result;
  };

  const reset = async () => {
    const current = scope();
    if (!current) throw new Error('账号状态尚未准备好，请稍后重试。');
    const currentKey = key(current);
    const owned = ++writes;
    beginLoad();
    errorText.set(undefined);
    try {
      const result = await client.reset({ ...current, day: today() });
      if (owned === writes && key(scope()) === currentKey) {
        scopeKey = currentKey;
        snapshot.set(result);
      }
      return result;
    } catch (cause) {
      if (owned === writes && key(scope()) === currentKey) {
        errorText.set(errorMessage(cause, 'errors.operation.statsReset'));
      }
      throw cause;
    } finally {
      endLoad();
    }
  };

  return {
    snapshot,
    loading,
    error: () => resolveText(errorText()),
    scope,
    ensure,
    refetch,
    append,
    reset,
  };
}

export type WatchStatisticsState = ReturnType<typeof createWatchStatisticsState>;
