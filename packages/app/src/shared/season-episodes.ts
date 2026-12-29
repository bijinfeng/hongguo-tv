import type { Drama, Episode } from '../../../core-client/src/index';
import { dramaIdentity, episodeMatches, providerId } from '../content-identity';

export const PLAYER_EPISODES_PER_PAGE = 30;

/** Clamp a target-owned page to the current service rows without changing their order. */
export function playerEpisodePage(segment: number, count: number) {
  return Math.max(
    0,
    Math.min(segment, Math.max(0, Math.ceil(count / PLAYER_EPISODES_PER_PAGE) - 1)),
  );
}

/** A playing episode is followed only within its provider and current drama's episode rows. */
export function playingEpisodePosition(drama: Drama, current: Episode | undefined) {
  if (!current?.video_id) return undefined;
  const index = (drama.episodes ?? []).findIndex((episode) => episodeMatches(episode, current));
  if (index < 0) return undefined;
  return {
    index,
    key: JSON.stringify([dramaIdentity(drama), providerId(current), current.video_id, index]),
  };
}
