import type { FollowItem } from '@hongguo/core-client';

/**
 * These labels are remote observations, never local playback checkpoints or inferred schedules.
 * Kept free of UI imports so the Web test entry can read them without pulling native modules.
 */
export function followCaption(item: FollowItem): string {
  return [
    item.series_status === 'ended' ? '已完结' : item.series_status === 'ongoing' ? '连载中' : '',
    item.show_update_frequency,
    item.latest_watched_episode ? `上次看到第 ${item.latest_watched_episode} 集` : '',
    item.has_watched_latest_episode === true ? '已看到最新集' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
