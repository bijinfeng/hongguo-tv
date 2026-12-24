import { expect, test } from 'nsh/test';
import { signal } from 'nsh';
import type { Account, WatchStatisticsSnapshot } from '../../core-client/src/index';
import {
  createWatchStatisticsCollector,
  type WatchStatisticsBatch,
  type WatchStatisticsScope,
} from '../src/watch-statistics';
import { createWatchStatisticsState } from '../src/watch-statistics-state';
import { retainBackgroundPlayback } from '../src/playback';

const accountFor = (ownerId: string, ownerEpoch: string) =>
  ({ owner_id: ownerId, owner_epoch: ownerEpoch }) as unknown as Account;
const snapshotOf = (marker: number) => ({ marker }) as unknown as WatchStatisticsSnapshot;
const collected = (): WatchStatisticsBatch => ({
  batchId: 'batch-0009',
  ownerId: 'a',
  ownerEpoch: 'epoch-a',
  revision: 'revision-a',
  items: [{ day: '2026-12-12', durationMs: 1000, type: 'real' }],
});

const sample = (at: number, position: number, extra = {}) => ({
  at,
  position,
  active: true,
  ready: true,
  paused: false,
  buffering: false,
  ...extra,
});

export function registerWatchStatisticsTests() {
  test('statistics retained background counts advancing samples and excludes buffering and frozen host gaps', async () => {
    const batches: WatchStatisticsBatch[] = [];
    const collector = createWatchStatisticsCollector({
      scope: () => ({ ownerId: '', ownerEpoch: 'guest-epoch', revision: 'revision-1' }),
      id: () => 'batch-background',
      send: async (batch) => batches.push(batch),
      day: () => '2026-12-23',
    });
    const active = retainBackgroundPlayback({
      target: 'desktop',
      supported: true,
      enabled: true,
      pageActive: true,
      lifecycle: 'background',
      started: true,
      paused: false,
      completed: false,
      failed: false,
    });
    expect(active).toBe(true);
    collector.observe(sample(0, 0, { active, rate: 2 }));
    expect(collector.observe(sample(1000, 2, { active, rate: 2 }))).toBe(true);
    expect(collector.observe(sample(2000, 2, { active, buffering: true }))).toBe(false);
    expect(collector.observe(sample(3000, 2, { active }))).toBe(false);
    expect(collector.observe(sample(4000, 2, { active }))).toBe(false);
    expect(collector.observe(sample(10000, 20, { active }))).toBe(false);
    expect(collector.observe(sample(11000, 21, { active }))).toBe(true);
    expect(collector.observe(sample(12000, 22, { active: false }))).toBe(false);
    expect(collector.observe(sample(13000, 23, { active }))).toBe(false);
    await collector.flush(true);
    expect(batches[0].items).toEqual([
      { day: '2026-12-23', durationMs: 2000, type: 'unknown' },
    ]);
    await collector.dispose();
  });

  test('collector counts only real advancing playback and keeps bounded metadata', async () => {
    const scope: WatchStatisticsScope = {
      ownerId: '',
      ownerEpoch: 'guest-epoch',
      revision: 'revision-1',
    };
    const batches: WatchStatisticsBatch[] = [];
    const collector = createWatchStatisticsCollector({
      scope: () => scope,
      id: () => 'batch-0001',
      send: async (batch) => batches.push(batch),
      day: () => '2026-11-16',
    });

    expect(collector.observe(sample(0, 30))).toBe(false);
    expect(collector.observe(sample(1000, 31, { type: 'real', genre: '甜剧' }))).toBe(true);
    expect(collector.observe(sample(2000, 31, { paused: true }))).toBe(false);
    expect(collector.observe(sample(3000, 32, { type: 'real', genre: '甜剧' }))).toBe(false);
    expect(collector.observe(sample(4000, 33, { seeking: true }))).toBe(false);
    expect(collector.observe(sample(5000, 34, { type: 'real', genre: '甜剧' }))).toBe(false);
    await collector.flush(true);

    expect(batches.length).toBe(1);
    expect(batches[0].batchId).toBe('batch-0001');
    expect(batches[0].ownerId).toBe('');
    expect(batches[0].items).toEqual([
      { day: '2026-11-16', durationMs: 1000, type: 'real', genre: '甜剧' },
    ]);
  });

  test('collector keeps fractional host timestamps in integer millisecond batches', async () => {
    const batches: WatchStatisticsBatch[] = [];
    const collector = createWatchStatisticsCollector({
      scope: () => ({ ownerId: '', ownerEpoch: 'guest-epoch', revision: 'revision-1' }),
      id: () => 'batch-fraction',
      send: async (batch) => batches.push(batch),
      day: () => '2026-11-16',
    });
    collector.observe(sample(100.4, 0));
    collector.observe(sample(1100.2, 1, { type: 'real' }));
    collector.observe(sample(2100.6, 2, { type: 'real' }));
    await collector.flush(true);
    expect(batches.length).toBe(1);
    expect(batches[0].items[0].durationMs).toBe(2000);
    expect(Number.isInteger(batches[0].items[0].durationMs)).toBe(true);
  });

  test('collector fences owner changes and never attributes old pending rows to the new scope', async () => {
    let current: WatchStatisticsScope = {
      ownerId: 'a',
      ownerEpoch: 'epoch-a',
      revision: 'revision-a',
    };
    const batches: WatchStatisticsBatch[] = [];
    const collector = createWatchStatisticsCollector({
      scope: () => current,
      id: () => 'batch-0002',
      send: async (batch) => batches.push(batch),
      day: () => '2026-11-16',
    });

    collector.observe(sample(0, 0));
    collector.observe(sample(1000, 1, { type: 'comic' }));
    current = { ownerId: 'b', ownerEpoch: 'epoch-b', revision: 'revision-b' };
    collector.setScope();
    await collector.drain();
    expect(batches.length).toBe(1);
    expect(batches[0].ownerId).toBe('a');
    expect(batches[0].ownerEpoch).toBe('epoch-a');

    collector.observe(sample(2000, 2, { type: 'ai' }));
    collector.observe(sample(3000, 3, { type: 'ai' }));
    await collector.flush(true);
    expect(batches.length).toBe(2);
    expect(batches[1].ownerId).toBe('b');
    expect(batches[1].items[0].type).toBe('ai');
  });

  test('collector rejects implausible jumps and preserves failed batches for recovery', async () => {
    let fail = true;
    const batches: WatchStatisticsBatch[] = [];
    const collector = createWatchStatisticsCollector({
      scope: () => ({ ownerId: 'a', ownerEpoch: 'epoch-a', revision: 'revision-a' }),
      id: () => 'batch-0003',
      send: async (batch) => {
        if (fail) throw new Error('offline');
        batches.push(batch);
      },
      day: () => '2026-11-16',
    });
    collector.observe(sample(0, 0));
    collector.observe(sample(1000, 1, { type: 'unknown' }));
    collector.observe(sample(2000, 100, { type: 'unknown' }));
    await collector.flush(true);
    expect(collector.queued()).toBe(1);
    fail = false;
    await collector.drain();
    expect(batches.length).toBe(1);
    expect(batches[0].items[0].durationMs).toBe(1000);
  });

  test('state drops a late append captured under an older owner epoch', async () => {
    const account = signal<Account | undefined>(accountFor('a', 'epoch-a'));
    const first = snapshotOf(1);
    const replacement = snapshotOf(2);
    const stale = snapshotOf(3);
    let reads = 0;
    let release: ((value: { snapshot: WatchStatisticsSnapshot }) => void) | undefined;
    const state = createWatchStatisticsState(() => account(), {
      read: async () => {
        reads++;
        return reads === 1 ? first : replacement;
      },
      append: () =>
        new Promise<{ snapshot: WatchStatisticsSnapshot }>((resolve) => {
          release = resolve;
        }),
      reset: async () => first,
    });

    await state.refetch(true);
    const pending = state.append(collected());
    account.set(accountFor('a', 'epoch-a2'));
    await state.refetch(true);
    release!({ snapshot: stale });
    await pending;

    expect(state.snapshot()).toBe(replacement);
  });

  test('state ignores a late reset failure from an older owner epoch', async () => {
    const account = signal<Account | undefined>(accountFor('a', 'epoch-a'));
    const first = snapshotOf(1);
    const replacement = snapshotOf(2);
    let reads = 0;
    let release: ((cause: unknown) => void) | undefined;
    const state = createWatchStatisticsState(() => account(), {
      read: async () => {
        reads++;
        return reads === 1 ? first : replacement;
      },
      append: async () => ({ snapshot: first }),
      reset: () =>
        new Promise<WatchStatisticsSnapshot>((_, reject) => {
          release = reject;
        }),
    });

    await state.refetch(true);
    const pending = state.reset();
    account.set(accountFor('a', 'epoch-a2'));
    await state.refetch(true);
    release!(new Error('offline'));
    let failed = false;
    try {
      await pending;
    } catch {
      failed = true;
    }

    expect(failed).toBe(true);
    expect(state.error()).toBe('');
    expect(state.loading()).toBe(false);
    expect(state.snapshot()).toBe(replacement);
  });

  test('state drops a read that resolves after a newer scope read', async () => {
    const account = signal<Account | undefined>(accountFor('a', 'epoch-a'));
    const old = snapshotOf(1);
    const newer = snapshotOf(2);
    let reads = 0;
    let release: ((value: WatchStatisticsSnapshot) => void) | undefined;
    const state = createWatchStatisticsState(() => account(), {
      read: () => {
        reads++;
        if (reads === 1) {
          return new Promise<WatchStatisticsSnapshot>((resolve) => {
            release = resolve;
          });
        }
        return Promise.resolve(newer);
      },
      append: async () => ({ snapshot: old }),
      reset: async () => old,
    });

    const pending = state.refetch(true);
    account.set(accountFor('a', 'epoch-a2'));
    await state.refetch(true);
    release!(old);
    await pending;

    expect(state.snapshot()).toBe(newer);
  });
}
