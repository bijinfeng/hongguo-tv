import {
  PlayerEpisodeRail as SharedPlayerEpisodeRail,
  type PlayerEpisodeRailProps,
} from '../pages/player/PlayerEpisodeRail';

export function PlayerEpisodeRail(props: PlayerEpisodeRailProps) {
  return <SharedPlayerEpisodeRail {...props} />;
}
