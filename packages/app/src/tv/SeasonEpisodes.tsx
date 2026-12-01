import {
  SeasonEpisodes as SharedSeasonEpisodes,
  type SeasonEpisodesProps,
} from '../pages/player/SeasonEpisodes';

/** TV season composition keeps inline ranges and DPAD-sized episode cells. */
export function SeasonEpisodes(props: SeasonEpisodesProps) {
  return <SharedSeasonEpisodes {...props} target="tv" />;
}
