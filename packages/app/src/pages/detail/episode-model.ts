import { t } from 'nsh/i18n';
import type { Episode } from '../../../../core-client/src/index';
import { providerId } from '../../content-identity';

/** Detail keeps the same bounded range size on both targets. */
export const DETAIL_EPISODES_PER_PAGE = 24;

/** Episode identity keeps the source namespace; display position never identifies an episode. */
export const episodeIdentity = (episode: Episode) => `${providerId(episode)}:${episode.video_id}`;

/** A saved or selected episode matches only within the same Provider namespace. */
export const episodeMatches = (
  episode: Episode,
  candidate?: { provider_id?: string; video_id?: string },
) =>
  !!candidate?.video_id
  && providerId(episode) === (candidate.provider_id ?? 'hongguo')
  && episode.video_id === candidate.video_id;

export function episodePageCount(count: number, pageSize = DETAIL_EPISODES_PER_PAGE) {
  return Math.max(1, Math.ceil(count / pageSize));
}

export function episodeSegmentFor(
  episodes: Episode[],
  videoId: string | undefined,
  pageSize = DETAIL_EPISODES_PER_PAGE,
) {
  if (!videoId) return 0;
  const index = episodes.findIndex((episode) => episode.video_id === videoId);
  return index < 0 ? 0 : Math.floor(index / pageSize);
}

export function visibleEpisodes(
  episodes: Episode[],
  segment: number,
  pageSize = DETAIL_EPISODES_PER_PAGE,
) {
  const page = Math.max(0, Math.min(segment, episodePageCount(episodes.length, pageSize) - 1));
  return episodes.slice(page * pageSize, (page + 1) * pageSize);
}

export function episodeAccessibilityLabel(episode: Episode) {
  return episode.locked
    ? t('episode.labelLocked', { episode: episode.index })
    : t('episode.label', { episode: episode.index });
}
