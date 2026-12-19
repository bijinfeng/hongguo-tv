import { t } from 'nsh/i18n';
import type { FollowItem } from '../../../core-client/src/index';

/**
 * These labels are remote observations, never local playback checkpoints or inferred schedules.
 * Kept free of UI imports so the Web test entry can read them without pulling native modules.
 */
export function followCaption(item: FollowItem): string {
  return [
    item.series_status === 'ended'
      ? t('following.caption.ended')
      : item.series_status === 'ongoing'
      ? t('following.caption.ongoing')
      : '',
    item.show_update_frequency,
    item.latest_watched_episode
      ? t('following.caption.latestWatched', { episode: item.latest_watched_episode })
      : '',
    item.has_watched_latest_episode === true ? t('following.caption.caughtUp') : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
