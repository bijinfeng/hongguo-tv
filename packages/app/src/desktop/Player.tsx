import { Player as SharedPlayer } from '../pages/Player';
import { PlayerEpisodeRail } from './PlayerEpisodeRail';
import { SeasonEpisodes } from './SeasonEpisodes';

import type { Drama, Episode } from '@hongguo/core-client';
import type { Store } from '../store';

export function Player(props: { drama: Drama; episode: Episode; store: Store; active: boolean }) {
  return (
    <SharedPlayer
      {...props}
      episodeRailRenderer={(railProps) => <PlayerEpisodeRail {...railProps} />}
      seasonEpisodesRenderer={(episodeProps) => <SeasonEpisodes {...episodeProps} />}
    />
  );
}
