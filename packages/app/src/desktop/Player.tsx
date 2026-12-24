import { Player as SharedPlayer } from '../pages/Player';
import { PlayerEpisodeRail } from './PlayerEpisodeRail';
import { SeasonEpisodes } from './SeasonEpisodes';
import { createPlayerWindow } from './player-window';
import { desktopPlaybackCapabilities } from './playback-capabilities';
import { desktopSidebarWidth } from '../shell/ContentColumn';

import type { Drama, Episode } from '../../../core-client/src/index';
import type { PlayerViewLayout } from '../pages/player/layout';
import type { Store } from '../store';

/** Desktop stage: window page geometry, poster, transport and left/right seek. */
export const desktopPlayerLayout: PlayerViewLayout = {
  bounded: false,
  sidebarWidth: desktopSidebarWidth,
  quietWatching: true,
  forceCinema: false,
  sideRail: true,
  hideDelay: 3000,
  arrowSeek: true,
  previewKeys: false,
  seekPreviewBack: false,
  backHidesControls: false,
  showPoster: true,
  showPlay: true,
  transport: true,
  episodesTarget: 'desktop',
};

export function Player(props: {
  drama: Drama;
  episode: Episode;
  store: Store;
  active: boolean;
  backgroundContinuation?: boolean;
}) {
  const window = createPlayerWindow();
  return (
    <SharedPlayer
      {...props}
      layout={desktopPlayerLayout}
      window={window}
      backgroundPlaybackAvailable={desktopPlaybackCapabilities.backgroundPlayback}
      episodeRailRenderer={(railProps) => <PlayerEpisodeRail {...railProps} />}
      seasonEpisodesRenderer={(episodeProps) => <SeasonEpisodes {...episodeProps} />}
    />
  );
}
