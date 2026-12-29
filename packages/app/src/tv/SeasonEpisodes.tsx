import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Lock } from 'nsh-icon-lucide';
import { Button } from 'nsh-ui';
import { effect, Scroll, signal, Text, untracked, View } from 'nsh';
import { scrollFade, space, textLineHeight, textSize } from '../../../ui/src/index';
import {
  CinemaChips,
  CinemaEpisodeButton,
  EpisodeRange,
  Notice,
  tvFocusClass,
} from '../../../ui/src/tv';
import type { Drama, Episode } from '../../../core-client/src/index';
import { dramaIdentity, episodeMatches } from '../content-identity';
import { dramaTitle } from '../content-labels';
import { episodeAccessibilityLabel, episodeIdentity } from '../pages/detail/episode-model';
import type { createSeasonDetail } from '../season-detail';
import { type SeasonsController, seasonTitle } from '../seasons';
import {
  PLAYER_EPISODES_PER_PAGE,
  playerEpisodePage,
  playingEpisodePosition,
} from '../shared/season-episodes';
import { tvColumns } from './layout';
import type { Store } from '../store';
import { SeasonPicker } from './SeasonPicker';

/** A TV panel is already an overlay: seasons remain one remote press away on its row. */
function CinemaSeasons(props: {
  seasons: SeasonsController;
  fallbackTitle?: string;
  onBrowse: () => void;
}) {
  return (
    <If when={props.seasons.items().length > 1} else={<CinemaSeasonLabel {...props} />}>
      <CinemaChips
        label={t('season.current')}
        testID='player-season'
        value={props.seasons.selectedId()}
        items={props.seasons.items().map((row) => ({
          value: row.drama.series_id,
          title: seasonTitle(row),
        }))}
        onChange={(value) => {
          if (props.seasons.select(value)) props.onBrowse();
        }}
      />
    </If>
  );
}

function CinemaSeasonLabel(props: { seasons: SeasonsController; fallbackTitle?: string }) {
  const current = () =>
    props.seasons.items().find((row) => row.drama.series_id === props.seasons.selectedId())
      ?? props.seasons.items()[0];
  return (
    <If when={current() || props.fallbackTitle}>
      <View
        testID={current() ? `season-${current()!.drama.series_id}` : undefined}
        class='flex-row items-center'
      >
        <Text
          class='text-cinema-foreground'
          style={{ fontSize: textSize('meta'), lineHeight: textLineHeight('meta') }}
        >
          {current() ? seasonTitle(current()!) : props.fallbackTitle}
        </Text>
      </View>
    </If>
  );
}

export interface EpisodesProps {
  drama: Drama;
  current?: Episode;
  cinema?: boolean;
  onSelect: (episode: Episode) => void;
}

/** TV owns inline ranges, font-scale-aware DPAD columns and the panel's only grid scroll. */
export function Episodes(props: EpisodesProps) {
  const width = signal(0);
  const gap = () => space('xs');
  const size = PLAYER_EPISODES_PER_PAGE;
  const episodes = () => props.drama.episodes ?? [];
  const initial = playingEpisodePosition(props.drama, props.current);
  const segment = signal(Math.floor((initial?.index ?? 0) / size));
  const page = () => playerEpisodePage(segment(), episodes().length);
  const visible = () => episodes().slice(page() * size, (page() + 1) * size);
  // Follow actual playback once per identity/position change; manual range browsing stays put.
  let shown = '';
  effect(() => {
    const position = playingEpisodePosition(props.drama, props.current);
    if (!position) return;
    untracked(() => {
      if (position.key === shown) return;
      shown = position.key;
      segment.set(Math.floor(position.index / size));
    });
  });
  return (
    <View class={props.cinema ? 'flex-1 min-h-0 items-start gap-4' : 'flex-1 gap-5'}>
      <EpisodeRange
        value={page()}
        count={episodes().length}
        pageSize={size}
        cinema={props.cinema}
        inline
        onChange={segment.set}
      />
      <Scroll
        testID='player-episode-grid-scroll'
        class={props.cinema ? 'flex-1 min-h-0 w-full' : 'flex-1'}
        fadingEdgeLength={scrollFade}
        contentStyle={{ width: '100%', paddingBottom: space('sm') }}
      >
        <View
          class='flex-row flex-wrap'
          onLayout={({ bounds }) => {
            if (bounds.size.width > 0) width.set(bounds.size.width);
          }}
          style={{ rowGap: gap(), columnGap: 0 }}
        >
          <Each of={visible()} key={episodeIdentity}>
            {(episode) => (
              <View
                style={{ width: `${100 / tvColumns('episodes', width())}%`, paddingRight: gap() }}
              >
                <If
                  when={props.cinema}
                  else={
                    <Button
                      class={tvFocusClass('chip')}
                      variant={episodeMatches(episode(), props.current) ? 'default' : 'outline'}
                      testID={`player-episode-${episode().video_id}`}
                      size='lg'
                      disabled={episode().locked}
                      selected={episodeMatches(episode(), props.current)}
                      onPress={() => props.onSelect(episode())}
                      accessibilityLabel={episodeAccessibilityLabel(episode())}
                    >
                      <If when={episode().locked}>
                        <Icon icon={Lock} />
                      </If>
                      {String(episode().index)}
                    </Button>
                  }
                >
                  <CinemaEpisodeButton
                    testID={`player-episode-${episode().video_id}`}
                    index={episode().index}
                    label={episodeAccessibilityLabel(episode())}
                    locked={episode().locked}
                    selected={episodeMatches(episode(), props.current)}
                    onPress={() => props.onSelect(episode())}
                  />
                </If>
              </View>
            )}
          </Each>
        </View>
      </Scroll>
    </View>
  );
}

export interface SeasonEpisodesProps {
  seasons: SeasonsController;
  detail: ReturnType<typeof createSeasonDetail>;
  drama: Drama;
  episode: Episode;
  playingIdentity?: string;
  resume: Store['resume'];
  onBrowse: () => void;
  onSelect: (drama: Drama, episode: Episode) => void;
  cinema?: boolean;
  /** Native focus handoff marker for the host's remote adapter. */
  testID?: string;
}

/** TV owns the remote panel's season row, availability, title and retained episode grid. */
export function SeasonEpisodes(props: SeasonEpisodesProps) {
  const summary = () => props.detail.summary();
  return (
    <View
      testID={props.testID}
      class={props.cinema ? 'flex-1 min-h-0 items-start gap-4' : 'flex-1 gap-4'}
    >
      <If when={props.cinema}>
        <CinemaSeasons
          seasons={props.seasons}
          fallbackTitle={dramaTitle(summary()?.title ?? props.drama.title)}
          onBrowse={props.onBrowse}
        />
      </If>
      <If when={!props.cinema}>
        <SeasonPicker
          seasons={props.seasons}
          compact
          playingIdentity={props.playingIdentity}
          resume={props.resume}
          onChange={props.onBrowse}
        />
        <Text role='header' accessibilityLevel={2} class='text-lg font-semibold text-foreground'>
          {dramaTitle(summary()?.title ?? props.drama.title)}
        </Text>
      </If>
      <If when={props.detail.loading()}>
        <Notice message={t('episode.loading')} />
      </If>
      <If when={props.detail.error()}>
        <Notice error message={props.detail.error()} retry={props.detail.retry} />
      </If>
      <If when={!props.detail.loading() && !props.detail.error() && !props.detail.drama()}>
        <Notice
          message={props.seasons.availability() === 'upcoming'
            ? t('season.upcoming')
            : t('season.unavailable')}
        />
      </If>
      <If when={props.detail.drama()} else={<View />}>
        <Episodes
          drama={props.detail.drama()!}
          current={dramaIdentity(props.detail.drama()!) === dramaIdentity(props.drama)
            ? props.episode
            : undefined}
          cinema={props.cinema}
          onSelect={(episode) => props.onSelect(props.detail.drama()!, episode)}
        />
      </If>
    </View>
  );
}
