import {
  SeasonEpisodes as SharedSeasonEpisodes,
  type SeasonEpisodesProps,
} from '../pages/player/SeasonEpisodes';

/** Desktop season composition keeps the titled rail and mouse-friendly episode grid. */
export function SeasonEpisodes(props: SeasonEpisodesProps) {
  return <SharedSeasonEpisodes {...props} target="desktop" />;
}
