import { t } from 'nsh/i18n';
import { Scroll, View } from 'nsh';
import { Avatar, Badge } from 'nsh-longbridge';
import {
  CinemaButton,
  CinemaText,
  Cover,
  EpisodeRail,
  posterCoverHeight,
  scrollFade,
  space,
  UiText,
} from '../../../../ui/src/index';
import { X } from 'nsh-icon-lucide';
import { SeasonEpisodes } from './SeasonEpisodes';
import { playerEpisodeLabelWidth } from './layout';
import { actorName, dramaTitle } from '../../content-labels';

import type { Drama, Episode, SeriesDetail } from '../../../../core-client/src/index';

import type { Store } from '../../store';
import type { createSeasonDetail } from '../../season-detail';
import type { SeasonsController } from '../../seasons';

/**
 * The desktop player's series panel, beside the picture or in its footer. Season and episode
 * browsing reuse the shared `SeasonEpisodes` list, so the panel never invents its own paging,
 * availability or selection rules.
 */
export type PlayerEpisodeRailProps = {
  seasons: SeasonsController;
  detail: ReturnType<typeof createSeasonDetail>;
  drama: Drama;
  episode: Episode;
  width: number;
  /** A bounded panel beside the picture; compact footers keep their content height. */
  height?: number;
  stacked: boolean;
  compact: boolean;
  cinema?: boolean;
  playingIdentity?: string;
  resume: Store['resume'];
  onBrowse: () => void;
  onSelect: (drama: Drama, episode: Episode) => void;
  /** The wide desktop rail can be dismissed; compact footers do not pass this. */
  onClose?: () => void;
};

export function PlayerEpisodeRail(props: PlayerEpisodeRailProps) {
  const cinema = () => props.cinema === true;
  /** The selected season may differ from the playing one while the rail is browsing. */
  const shown = () => props.detail.summary() ?? props.drama;
  const full = () => props.detail.drama();
  const cover = () => shown().cover_fallback || shown().cover;
  const title = () => dramaTitle(shown().title);
  const intro = () => full()?.intro || shown().intro;
  const tags = () => (full()?.tags ?? shown().tags ?? []).slice(0, 4);
  const actors = () => {
    const value = full();
    if (!value || !('actors' in value)) return [];
    const list = (value as SeriesDetail).actors;
    return Array.isArray(list) ? list.slice(0, 4) : [];
  };
  const episodeCount = () =>
    shown().episode_count ?? shown().episodes?.length ?? props.drama.episodes?.length ?? 0;

  const episodes = () => (
    <SeasonEpisodes
      cinema={props.cinema}
      inPage
      seasons={props.seasons}
      detail={props.detail}
      drama={props.drama}
      episode={props.episode}
      target='desktop'
      stacked={props.stacked}
      compact={props.compact}
      playingIdentity={props.playingIdentity}
      resume={props.resume}
      onBrowse={props.onBrowse}
      onSelect={props.onSelect}
    />
  );
  const compact = () => (
    <View class='flex-row items-center' style={{ gap: space('sm') }}>
      <View style={{ width: playerEpisodeLabelWidth() }}>
        <If
          when={cinema()}
          else={
            <UiText role='title' accessibilityLevel={2} testID='player-episodes-title'>
              {t('episode.episodes')}
            </UiText>
          }
        >
          <CinemaText variant='title' headingLevel={2} testID='player-episodes-title'>
            {t('episode.episodes')}
          </CinemaText>
        </If>
      </View>
      {episodes()}
    </View>
  );
  const story = () => (
    <View style={{ gap: space('md') }}>
      <View testID='player-episode-story' class='flex-row items-start' style={{ gap: space('md') }}>
        <View class='shrink-0' style={{ width: space('3xl') * 2 }}>
          <Cover
            src={cover()}
            title={title()}
            height={posterCoverHeight(space('3xl') * 2)}
            variant='compact-poster'
          />
        </View>
        <View class='flex-1 min-w-0' style={{ gap: space('xs') }}>
          <If
            when={cinema()}
            else={
              <UiText role='section' lines={2}>
                {title()}
              </UiText>
            }
          >
            <CinemaText variant='stage' lines={2} headingLevel={2}>
              {title()}
            </CinemaText>
          </If>
          <If when={tags().length > 0}>
            <View class='flex-row flex-wrap' style={{ gap: space('xxs') }}>
              <Each of={tags()} key={(tag) => tag}>
                {(tag) => <Badge variant='secondary'>{tag()}</Badge>}
              </Each>
            </View>
          </If>
        </View>
        <If when={props.onClose}>
          <CinemaButton
            testID='player-episode-rail-close'
            label={t('player.railClose')}
            icon={X}
            iconOnly
            quiet
            transport
            onPress={() => props.onClose?.()}
          />
        </If>
      </View>
      <If when={intro()}>
        <UiText role='body' tone={cinema() ? 'cinema' : undefined} lines={3}>
          {intro()}
        </UiText>
      </If>
      <If when={actors().length > 0}>
        <View style={{ gap: space('sm') }}>
          <If
            when={cinema()}
            else={
              <UiText role='meta' tone='muted'>
                {t('detail.cast')}
              </UiText>
            }
          >
            <CinemaText variant='time'>{t('detail.cast')}</CinemaText>
          </If>
          <View class='flex-row flex-wrap' style={{ gap: space('md') }}>
            <Each of={actors()} key={(actor) => actor.actor_id ?? actor.name}>
              {(actor) => (
                <View class='items-center' style={{ width: 56, gap: space('xxs') }}>
                  <Avatar
                    src={actor().avatar}
                    name={actorName(actor().name)}
                    size='md'
                    accessibilityLabel=''
                  />
                  <If
                    when={cinema()}
                    else={
                      <UiText role='meta' tone='muted' lines={1}>
                        {actorName(actor().name)}
                      </UiText>
                    }
                  >
                    <CinemaText variant='time' lines={1}>
                      {actorName(actor().name)}
                    </CinemaText>
                  </If>
                </View>
              )}
            </Each>
          </View>
        </View>
      </If>
      <View class={`h-px w-full ${cinema() ? 'bg-cinema-active' : 'bg-border'}`} />
    </View>
  );
  const panel = () => (
    <View style={{ padding: space('md'), gap: space('lg') }}>
      <If when={!props.stacked}>{story()}</If>
      <View class='flex-row items-center justify-between'>
        <If
          when={cinema()}
          else={
            <UiText role='title' accessibilityLevel={2} testID='player-episodes-title'>
              {t('episode.episodes')}
            </UiText>
          }
        >
          <CinemaText variant='title' headingLevel={2} testID='player-episodes-title'>
            {t('episode.episodes')}
          </CinemaText>
        </If>
        <If
          when={cinema()}
          else={
            <UiText role='meta' tone='muted'>
              {t('episode.total', { count: episodeCount() })}
            </UiText>
          }
        >
          <CinemaText variant='time'>{t('episode.total', { count: episodeCount() })}</CinemaText>
        </If>
      </View>
      {episodes()}
    </View>
  );
  return (
    <EpisodeRail
      width={props.width}
      height={props.height}
      inline={props.compact}
      cinema={props.cinema}
    >
      <If
        when={props.compact}
        else={props.height
          ? (
            <Scroll class='flex-1 min-h-0' fadingEdgeLength={scrollFade}>
              {panel()}
            </Scroll>
          )
          : (
            panel()
          )}
      >
        {compact()}
      </If>
    </EpisodeRail>
  );
}
