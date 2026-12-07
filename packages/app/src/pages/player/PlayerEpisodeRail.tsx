import { View } from 'nsh';
import { CinemaText, Cover, EpisodeRail, space } from '@hongguo/ui';
import { SeasonEpisodes } from './SeasonEpisodes';
import { playerEpisodeLabelWidth } from './layout';

import type { Drama, Episode } from '@hongguo/core-client';

import type { Store } from '../../store';
import type { createSeasonDetail } from '../../season-detail';
import type { SeasonsController } from '../../seasons';

/**
 * The desktop player's episode rail, beside the picture or in its footer. Season and episode
 * browsing reuse the shared `SeasonEpisodes` list, so the rail never invents its own paging,
 * availability or selection rules.
 */
export type PlayerEpisodeRailProps = {
  seasons: SeasonsController;
  detail: ReturnType<typeof createSeasonDetail>;
  drama: Drama;
  episode: Episode;
  width: number;
  stacked: boolean;
  compact: boolean;
  playingId?: string;
  resume: Store['resume'];
  onBrowse: () => void;
  onSelect: (drama: Drama, episode: Episode) => void;
};

export function PlayerEpisodeRail(props: PlayerEpisodeRailProps) {
  const cover = () => props.drama.cover_fallback || props.drama.cover;
  const coverWidth = () => space('3xl');
  const coverHeight = () => Math.round(coverWidth() * 1.35);
  return (
    <EpisodeRail width={props.width} inline={props.compact}>
      <View
        class={props.compact ? 'flex-row items-center' : ''}
        style={{ padding: props.compact ? 0 : space('md'), gap: space('sm') }}
      >
        <If when={!props.stacked}>
          <View
            testID="player-episode-story"
            class="flex-row items-center shrink-0"
            style={{ gap: space('sm'), paddingBottom: space('xs') }}
          >
            <If when={cover()}>
              <View class="shrink-0" style={{ width: coverWidth() }}>
                <Cover
                  src={cover()}
                  title={props.drama.title}
                  height={coverHeight()}
                  variant="compact-poster"
                />
              </View>
            </If>
            <View class="flex-1 min-w-0">
              <CinemaText variant="stage" lines={2}>
                {props.drama.title}
              </CinemaText>
            </View>
          </View>
        </If>
        <View style={{ width: props.compact ? playerEpisodeLabelWidth() : undefined }}>
          <CinemaText variant="title" headingLevel={2} testID="player-episodes-title">
            选集
          </CinemaText>
        </View>
        <SeasonEpisodes
          cinema
          inPage
          seasons={props.seasons}
          detail={props.detail}
          drama={props.drama}
          episode={props.episode}
          target="desktop"
          stacked={props.stacked}
          compact={props.compact}
          playingId={props.playingId}
          resume={props.resume}
          onBrowse={props.onBrowse}
          onSelect={props.onSelect}
        />
      </View>
    </EpisodeRail>
  );
}
