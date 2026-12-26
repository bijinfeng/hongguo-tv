import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Button } from 'nsh-ui';
import {
  CinemaChips,
  CinemaEpisodeButton,
  EpisodeRange,
  focusClass,
  Notice,
  scrollFade,
  space,
  textLineHeight,
  textSize,
} from '../../../../ui/src/index';
import { Lock } from 'nsh-icon-lucide';
import { effect, Scroll, signal, Text, untracked, View } from 'nsh';
import { SeasonPicker } from '../../SeasonPicker';
import { tvColumns } from '../../shell/tv-layout';
import { PLAYER_EPISODES_PER_PAGE, playerEpisodeCellWidth, playerEpisodeColumns } from './layout';
import { dramaTitle } from '../../content-labels';

import type { Drama, Episode } from '../../../../core-client/src/index';

import type { Store } from '../../store';
import { type SeasonsController, seasonTitle } from '../../seasons';
import type { createSeasonDetail } from '../../season-detail';
import { dramaIdentity, providerId } from '../../content-identity';
import { episodeAccessibilityLabel } from '../detail/episode-model';

/** Compact season switcher for the player rail; the shared picker keeps the reading order. */
function RailSeasons(props: {
  seasons: SeasonsController;
  playingIdentity?: string;
  resume: Store['resume'];
  target: 'desktop' | 'tv' | 'mobile';
  onBrowse: () => void;
}) {
  return (
    <SeasonPicker
      seasons={props.seasons}
      compact
      target={props.target}
      playingIdentity={props.playingIdentity}
      resume={props.resume}
      onChange={props.onBrowse}
    />
  );
}

/**
 * Season switcher drawn for the dark rail: the seasons laid out on the row itself, so a remote
 * chooses one in a single press. A popup here would be a second overlay inside the 选集 sheet;
 * a single season still shows its own label row.
 */
function CinemaSeasons(props: {
  seasons: SeasonsController;
  playingIdentity?: string;
  resume: Store['resume'];
  fallbackTitle?: string;
  onBrowse: () => void;
}) {
  const rows = () => props.seasons.items();
  return (
    <If when={rows().length > 1} else={<CinemaSeasonLabel {...props} />}>
      <CinemaChips
        label={t('season.current')}
        testID='player-season'
        value={props.seasons.selectedId()}
        items={rows().map((row) => ({ value: row.drama.series_id, title: seasonTitle(row) }))}
        onChange={(value) => {
          if (props.seasons.select(value)) props.onBrowse();
        }}
      />
    </If>
  );
}

/** One known season: the same row identity the switcher's options carry. */
function CinemaSeasonLabel(props: {
  seasons: SeasonsController;
  playingIdentity?: string;
  resume: Store['resume'];
  fallbackTitle?: string;
}) {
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

/** Episode grid for the current season; paging and availability come from the service rows. */
export function Episodes(props: {
  drama: Drama;
  current?: Episode;
  target: 'desktop' | 'tv' | 'mobile';
  cinema?: boolean;
  stacked?: boolean;
  compact?: boolean;
  inPage?: boolean;
  onSelect: (episode: Episode) => void;
}) {
  const width = signal(0);
  const desktop = props.target !== 'tv';
  const gap = () => space('xs');
  const desktopColumns = () => playerEpisodeColumns(width(), props.stacked === true);
  const size = PLAYER_EPISODES_PER_PAGE;
  const episodes = () => props.drama.episodes ?? [];
  const initial = episodes().findIndex(
    (episode) =>
      providerId(episode) === providerId(props.current)
      && episode.video_id === props.current?.video_id,
  );
  const segment = signal(Math.max(0, Math.floor(initial / size)));
  const page = () => Math.min(segment(), Math.max(0, Math.ceil(episodes().length / size) - 1));
  const visible = () => episodes().slice(page() * size, (page() + 1) * size);
  const inPage = desktop && props.inPage === true;
  // The current episode can move to another segment without this grid remounting (next episode,
  // auto-advance, a resumed position); the range follows it once its episode is present.
  let shown = '';
  effect(() => {
    const id = props.current?.video_id ?? '';
    const provider = providerId(props.current);
    const index = episodes().findIndex(
      (episode) => providerId(episode) === provider && episode.video_id === id,
    );
    if (!id || index < 0) return;
    const key = `${dramaIdentity(props.drama)}:${provider}:${id}:${index}`;
    untracked(() => {
      if (key === shown) return;
      shown = key;
      segment.set(Math.max(0, Math.floor(index / size)));
    });
  });
  const grid = (
    <View
      class='flex-row flex-wrap'
      onLayout={({ bounds }) => {
        if (bounds.size.width > 0) width.set(bounds.size.width);
      }}
      style={{ rowGap: gap(), columnGap: desktop ? gap() : 0 }}
    >
      <Each of={visible()} key={(episode) => `${providerId(episode)}:${episode.video_id}`}>
        {(episode) => (
          <View
            style={desktop
              ? {
                width: props.compact
                  ? playerEpisodeCellWidth()
                  : Math.max(
                    1,
                    Math.floor((width() - (desktopColumns() - 1) * gap()) / desktopColumns()),
                  ),
              }
              : { width: `${100 / tvColumns('episodes', width())}%`, paddingRight: gap() }}
          >
            <If
              when={props.cinema}
              else={
                <Button
                  class={focusClass('chip')}
                  variant={providerId(episode()) === providerId(props.current)
                      && episode().video_id === props.current?.video_id
                    ? 'default'
                    : 'outline'}
                  testID={`player-episode-${episode().video_id}`}
                  size='lg'
                  disabled={episode().locked}
                  selected={providerId(episode()) === providerId(props.current)
                    && episode().video_id === props.current?.video_id}
                  onPress={() => props.onSelect(episode())}
                  accessibilityLabel={episodeAccessibilityLabel(episode())}
                >
                  <If when={episode().locked ? Lock : undefined}>
                    <Icon icon={episode().locked ? Lock : undefined!} />
                  </If>
                  {props.target === 'tv'
                    ? String(episode().index)
                    : String(episode().index).padStart(2, '0')}
                </Button>
              }
            >
              <CinemaEpisodeButton
                testID={`player-episode-${episode().video_id}`}
                index={episode().index}
                label={episodeAccessibilityLabel(episode())}
                locked={episode().locked}
                desktop={desktop}
                selected={providerId(episode()) === providerId(props.current)
                  && episode().video_id === props.current?.video_id}
                onPress={() => props.onSelect(episode())}
              />
            </If>
          </View>
        )}
      </Each>
    </View>
  );
  return (
    <View
      class={inPage
        ? 'w-full items-start gap-4'
        : props.cinema
        ? 'flex-1 min-h-0 items-start gap-4'
        : 'flex-1 gap-5'}
    >
      <If when={!desktop || episodes().length > size}>
        <If
          when={desktop}
          else={
            <EpisodeRange
              value={page()}
              count={episodes().length}
              pageSize={size}
              cinema={props.cinema}
              inline
              onChange={segment.set}
            />
          }
        >
          <EpisodeRange
            value={page()}
            count={episodes().length}
            pageSize={size}
            cinema={props.cinema}
            tabs
            onChange={segment.set}
          />
        </If>
      </If>
      {inPage
        ? (
          <View
            testID='player-episode-grid'
            class='w-full'
            style={{ paddingHorizontal: space('xxs') }}
          >
            {grid}
          </View>
        )
        : (
          <Scroll
            testID='player-episode-grid-scroll'
            class={props.cinema ? 'flex-1 min-h-0 w-full' : 'flex-1'}
            fadingEdgeLength={scrollFade}
            contentStyle={{
              width: '100%',
              paddingBottom: space('sm'),
              paddingHorizontal: desktop ? space('xxs') : 0,
            }}
          >
            {grid}
          </Scroll>
        )}
    </View>
  );
}

/**
 * The season's title, loading and failure states above the episode grid. The same component
 * serves the desktop rail and the TV panel; `cinema` swaps the text and retry pairing.
 */
export type SeasonEpisodesProps = {
  seasons: SeasonsController;
  detail: ReturnType<typeof createSeasonDetail>;
  drama: Drama;
  episode: Episode;
  target: 'desktop' | 'tv' | 'mobile';
  stacked?: boolean;
  compact?: boolean;
  inPage?: boolean;
  playingIdentity?: string;
  resume: Store['resume'];
  onBrowse: () => void;
  onSelect: (drama: Drama, episode: Episode) => void;
  cinema?: boolean;
  /** Native focus handoff marker for the host's remote adapter. */
  testID?: string;
};

export function SeasonEpisodes(props: SeasonEpisodesProps) {
  const summary = () => props.detail.summary();
  return (
    <View
      testID={props.testID}
      class={props.compact
        ? 'flex-1 min-w-0 gap-4'
        : props.inPage
        ? 'w-full items-start gap-4'
        : props.cinema
        ? 'flex-1 min-h-0 items-start gap-4'
        : 'flex-1 gap-4'}
    >
      <If when={props.cinema && !props.compact}>
        <CinemaSeasons
          {...props}
          fallbackTitle={props.inPage
            ? undefined
            : dramaTitle(summary()?.title ?? props.drama.title)}
        />
      </If>
      <If when={!props.cinema}>
        <RailSeasons {...props} />
        <If when={!props.inPage}>
          <Text role='header' accessibilityLevel={2} class='text-lg font-semibold text-foreground'>
            {dramaTitle(summary()?.title ?? props.drama.title)}
          </Text>
        </If>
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
          target={props.target}
          stacked={props.stacked}
          compact={props.compact}
          inPage={props.inPage}
          cinema={props.cinema}
          onSelect={(episode) => props.onSelect(props.detail.drama()!, episode)}
        />
      </If>
    </View>
  );
}
