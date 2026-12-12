import type { Episode } from '@hongguo/core-client';

/** Detail keeps the same bounded range size on both targets. */
export const DETAIL_EPISODES_PER_PAGE = 24;

/** Episode identity is the service video id, never its display position. */
export const episodeIdentity = (episode: Episode) => episode.video_id;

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
  return `第 ${episode.index} 集${episode.locked ? ' · 未开放' : ''}`;
}
