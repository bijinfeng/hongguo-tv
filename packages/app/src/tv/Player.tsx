import type { Drama, Episode } from '@hongguo/core-client';
import type { Store } from '../store';
import { Player as SharedPlayer } from '../pages/Player';
import { PlayerEpisodeRail } from './PlayerEpisodeRail';
import { SeasonEpisodes } from './SeasonEpisodes';

export function Player(props: { drama: Drama; episode: Episode; store: Store; active: boolean }) {
  return (
    <SharedPlayer
      {...props}
      episodeRailRenderer={(railProps) => <PlayerEpisodeRail {...railProps} />}
      seasonEpisodesRenderer={(episodeProps) => <SeasonEpisodes {...episodeProps} />}
    />
  );
}
