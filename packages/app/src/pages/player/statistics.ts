import { effect, untracked } from 'nsh';
import { progressSession } from '../../playback';
import { createWatchStatisticsCollector } from '../../watch-statistics';

import type { Drama, Episode } from '../../../../core-client/src/index';
import type { Store } from '../../store';

/**
 * The player's progress and watch-statistics lifecycle. It owns the write session, the owner-scope
 * handoff and the monotonic sample clock, so the page only reads and flushes them.
 */
export function createPlayerStatistics(store: Store, drama: Drama, episode: Episode) {
  const session = progressSession((time, total, finished) => {
    void store.save(drama, episode, time, total, finished);
  });
  let lastStatisticsAt = 0;
  const performanceClock = (globalThis as unknown as { performance?: { now: () => number } })
    .performance;
  const performanceEpoch = Date.now() - (performanceClock?.now() ?? 0);
  let statisticsScopeKey = '';
  const statistics = createWatchStatisticsCollector({
    scope: () => {
      const account = store.account();
      const current = store.watchStatistics.snapshot();
      if (!account || !current) return undefined;
      return {
        ownerId: account.owner_id ?? '',
        ownerEpoch: account.owner_epoch,
        revision: current.revision,
      };
    },
    send: async (batch) => {
      await store.watchStatistics.append(batch);
    },
  });
  const statisticsSampleTime = () => {
    const next = performanceClock ? performanceEpoch + performanceClock.now() : Date.now();
    lastStatisticsAt = Math.max(lastStatisticsAt, next);
    return lastStatisticsAt;
  };
  effect(() => {
    const account = store.account();
    const current = account ? `${account.owner_id ?? ''}\u0000${account.owner_epoch}` : '';
    untracked(() => {
      if (current !== statisticsScopeKey) {
        statisticsScopeKey = current;
        statistics.setScope();
      }
      if (account) void store.watchStatistics.ensure();
    });
  });
  return { session, statistics, statisticsSampleTime };
}
