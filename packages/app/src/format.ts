import { locale, localeSettings } from 'nsh';
import { t } from 'nsh/i18n';

/** Playback seconds, shared by cards, history and controls. Unknown is distinct from zero. */
export function playbackTime(value?: number): string {
  if (value === undefined || !Number.isFinite(value) || value < 0) return '--:--';
  const seconds = Math.floor(value);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const tail = `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  return hours ? `${hours}:${tail}` : tail;
}

/** Imported cloud progress can have a video identity without a known episode number. */
export function historyProgress(entry?: {
  episode?: number;
  position?: number;
  completed?: boolean;
}): string {
  const episode = (entry?.episode ?? 0) > 0 ? entry!.episode! : 0;
  const completed = entry?.completed === true;
  if (episode > 0) {
    if (completed) return t('history.progress.episodeCompleted', { episode });
    return t('history.progress.episodeWatching', {
      episode,
      time: playbackTime(entry?.position),
    });
  }
  if (completed) return t('history.progress.completed');
  return t('history.progress.watching', { time: playbackTime(entry?.position) });
}

/** The source publishes China-time stamps; one formatter keeps calendar and detail times consistent. */
export function chinaTimeLabel(instant: Date): string {
  return new Intl.DateTimeFormat(locale(), {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: localeSettings().hourCycle,
  }).format(instant);
}

/** A UTC RFC3339 stamp from the contract, or the raw string when it cannot be parsed. */
export function utcStampLabel(value: string | null | undefined): string {
  if (!value) return '';
  const instant = new Date(value);
  return Number.isNaN(instant.getTime()) ? value : chinaTimeLabel(instant);
}

/** Unix seconds on a China-time clock, shared by the calendar's release labels. */
export function unixStampLabel(seconds: number): string {
  return chinaTimeLabel(new Date(seconds * 1000));
}
