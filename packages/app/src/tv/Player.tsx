import { Player as SharedPlayer } from '../pages/Player';
import { PlayerEpisodeRail } from './PlayerEpisodeRail';
import { SeasonEpisodes } from './SeasonEpisodes';

import type { Drama, Episode } from '../../../core-client/src/index';
import type { PlayerViewLayout } from '../pages/player/layout';
import type { Store } from '../store';

/** TV stage: the bounded full-window video, remote layers and preview seek keys. */
export const tvPlayerLayout: PlayerViewLayout = {
  bounded: true,
  sidebarWidth: () => 0,
  quietWatching: false,
  forceCinema: true,
  sideRail: false,
  hideDelay: 4000,
  arrowSeek: false,
  previewKeys: true,
  seekPreviewBack: true,
  backHidesControls: true,
  showPoster: false,
  showPlay: false,
  transport: false,
  episodesTarget: 'tv',
};

export function Player(props: { drama: Drama; episode: Episode; store: Store; active: boolean }) {
  return (
    <SharedPlayer
      {...props}
      layout={tvPlayerLayout}
      episodeRailRenderer={(railProps) => <PlayerEpisodeRail {...railProps} />}
      seasonEpisodesRenderer={(episodeProps) => <SeasonEpisodes {...episodeProps} />}
    />
  );
}
