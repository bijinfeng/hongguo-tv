import { t } from 'nsh/i18n';
import type { Drama, SeriesSeason } from '../../../core-client/src/index';
import { dramaIdentity } from '../content-identity';
import type { SeasonsController } from '../seasons';

/** Season facts and the existing controller command, without a target interaction owner. */
export interface SeasonSelectionProps {
  seasons: SeasonsController;
  onChange?: (id: string) => void;
  playingIdentity?: string;
  resume?: (drama: Drama) => { video_id?: string; completed?: boolean } | undefined;
}

/** Row identity includes the provider and any service-supplied content type. */
export const seasonChoiceKey = (row: SeriesSeason) =>
  JSON.stringify([dramaIdentity(row.drama), row.drama.content_type ?? '']);

/** Read-through derivations only; SeasonsController remains the sole selection/request owner. */
export function seasonSelection(props: SeasonSelectionProps) {
  const playbackStatus = (drama: Drama) => {
    if (dramaIdentity(drama) === props.playingIdentity) return t('season.status.playing');
    const saved = props.resume?.(drama);
    return saved?.video_id && !saved.completed ? t('season.status.resume') : undefined;
  };
  return {
    choose(id: string) {
      if (props.seasons.select(id)) props.onChange?.(id);
    },
    playbackStatus,
    status: (row: SeriesSeason) =>
      row.upcoming
        ? t('season.status.upcoming')
        : !row.playable
        ? t('season.status.unavailable')
        : (playbackStatus(row.drama) ?? t('season.status.watchable')),
    missingSource: () => {
      const source = props.seasons.source();
      return source
          && !props.seasons.items().some((row) =>
            dramaIdentity(row.drama) === dramaIdentity(source)
          )
        ? source
        : undefined;
    },
  };
}
