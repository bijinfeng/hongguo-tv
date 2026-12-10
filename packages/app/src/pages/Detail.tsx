import { Icon } from 'nsh-icon';
import {
  BackButton,
  Button,
  CinemaButton,
  Cover,
  ContentSkeleton,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  EpisodeRange,
  ExpandableText,
  Notice,
  UiText,
  controlMetrics,
  space,
  tvFocusClass,
} from '@hongguo/ui';
import { Bookmark, Clapperboard, Lock, Play } from 'nsh-icon-lucide';
import { Scroll, Text, View, cleanup, effect, lifecycle, signal, type ViewRef } from 'nsh';
import { createSeasons } from '../seasons';
import { createSeasonDetail, seasonEpisode } from '../season-detail';
import { SeasonPicker } from '../SeasonPicker';
import { DetailExtras } from '../DetailExtras';
import { desktopContentFrame } from '../shell/ContentColumn';
import { contentGridWidth } from '../shell/poster-grid';
import { tvColumns } from '../shell/tv-layout';
import { createDetailFavorite } from '../detail-favorite';
import { LibrarySyncNotice } from '../LibrarySyncNotice';
import { FollowAction, FollowNotice } from '../FollowAction';
import { ReservationAction, ReservationNotice } from '../ReservationAction';

import type { Drama, Episode } from '@hongguo/core-client';
import type { Store } from '../store';

export function Detail(props: {
  drama: Drama;
  store: Store;
  active?: boolean;
  /** The caller asked for playback (the home hero); starts the first playable episode once. */
  autoplay?: boolean;
}) {
  const desktop = props.store.target === 'desktop';
  const active = () => props.active !== false;
  const seasons = createSeasons(props.store.request, () => props.drama, active);
  const browse = createSeasonDetail(props.store.request, seasons, active);
  const reservationOwner = {};
  effect(() => {
    props.store.reservationDetailActive(
      reservationOwner,
      active() &&
        lifecycle() === 'active' &&
        seasons.availability() === 'upcoming' &&
        !!seasons.selected()?.reservation_id,
    );
  });
  cleanup(() => props.store.reservationDetailActive(reservationOwner, false));
  const current = () => browse.summary() ?? props.drama;
  const favorite = createDetailFavorite(
    props.store,
    () => {
      const summary = browse.summary();
      return summary?.series_id === seasons.selectedId() ? summary : undefined;
    },
    () => active() && lifecycle() === 'active',
  );
  const segment = signal(0);
  const pageSize = 24;
  const episodeGap = () => space('xs');
  const columns = () => {
    if (!desktop) return tvColumns('episodes');
    const minWidth = controlMetrics('lg').height + space('lg');
    return Math.max(
      1,
      Math.min(8, Math.floor((contentGridWidth() + episodeGap()) / (minWidth + episodeGap()))),
    );
  };
  const episodeWidth = () =>
    Math.floor((contentGridWidth() - (columns() - 1) * episodeGap()) / columns());
  const coverWidth = () => Math.max(88, Math.min(176, Math.floor(contentGridWidth() / 5)));
  const storyInset = () => space(contentGridWidth() < 480 ? 'sm' : 'lg');
  const resume = () => props.store.resume(current());
  const episodes = () => browse.drama()?.episodes ?? [];
  const saved = () =>
    episodes().find((episode) => episode.video_id === resume()?.video_id && !episode.locked);
  const startEpisode = () => saved() ?? episodes().find((episode) => !episode.locked);
  let initialized = '';
  let selected = '';
  let segmentChosen = false;
  let startRef: ViewRef | undefined;
  // A fresh detail page must not leave the remote on the navigation bar, where Confirm would
  // leave the page: TV lands on the play action once episodes have settled. One focus per
  // mount keeps popups and source restoration in charge of their own focus afterwards.
  let primaryFocused = false;
  effect(() => {
    if (
      props.store.target !== 'tv' ||
      primaryFocused ||
      !active() ||
      lifecycle() !== 'active' ||
      !current() ||
      !startEpisode()
    )
      return;
    primaryFocused = true;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (active() && lifecycle() === 'active') startRef?.focus();
      }),
    );
  });
  effect(() => {
    const key = JSON.stringify([seasons.selectedId(), current().content_type ?? '']);
    if (selected !== key) {
      selected = key;
      initialized = '';
      if (!segmentChosen) segment.set(0);
    }
    if (!browse.drama() || initialized === key) return;
    initialized = key;
    const index = episodes().findIndex((episode) => episode.video_id === resume()?.video_id);
    if (!segmentChosen) segment.set(Math.max(0, Math.floor(index / pageSize)));
  });
  const play = (episode: Episode, source?: ViewRef) => {
    const drama = browse.drama();
    const member = seasonEpisode(drama, episode);
    if (
      !active() ||
      lifecycle() !== 'active' ||
      !drama ||
      drama.series_id !== seasons.selectedId() ||
      !member
    )
      return;
    props.store.noteFocusIntent();
    props.store.play(drama, member, source);
  };

  let autoplayed = false;
  effect(() => {
    if (!props.autoplay || autoplayed || !active() || lifecycle() !== 'active') return;
    const episode = startEpisode();
    if (!episode) return;
    autoplayed = true;
    play(episode);
  });
  const startLabel = () =>
    seasons.availability() === 'upcoming'
      ? '尚未上线'
      : seasons.availability() === 'unavailable'
        ? '暂不可观看'
        : !resume()?.video_id
          ? '开始观看'
          : saved()
            ? `${resume()?.completed ? '重新观看' : '继续'}第 ${saved()!.index} 集`
            : // Without a playable episode the button is disabled, so naming "第 1 集" here would
              // state a number the list does not contain.
              startEpisode()
              ? `从第 ${startEpisode()!.index} 集开始`
              : '开始观看';
  const meta = () => {
    const count = episodes().length || current().episode_count;
    const availability = seasons.availability();
    return [
      availability === 'upcoming'
        ? '待上线'
        : availability === 'unavailable'
          ? '暂不可观看'
          : count
            ? `${count} 集`
            : '',
      ...(current().tags ?? []),
    ]
      .filter(Boolean)
      .join(' · ');
  };
  return (
    <Scroll
      testID="detail-scroll"
      class="flex-1"
      contentStyle={
        desktop
          ? desktopContentFrame({ top: space('md') })
          : {
              paddingBottom: space('md'),
              paddingTop: space('xxs'),
              gap: space('lg'),
              width: '100%',
              alignItems: 'stretch',
            }
      }
    >
      <View class="w-full" style={{ gap: desktop ? space('xl') : space('lg') }}>
        <View style={{ gap: desktop ? space('sm') : space('lg') }}>
          <BackButton
            testID="detail-back"
            label={props.store.backLabel()}
            target={props.store.target}
            onPress={() => props.store.back()}
          />
          <If
            when={props.store.target === 'tv'}
            else={
              <View
                testID="detail-story"
                class="flex-row items-start rounded-xl bg-muted/50"
                style={{ gap: storyInset(), padding: storyInset() }}
              >
                <View class="shrink-0" style={{ width: coverWidth() }}>
                  <Cover
                    src={current().cover_fallback || current().cover}
                    title={current().title}
                    height={Math.round(coverWidth() * 1.35)}
                  />
                </View>
                <View
                  class="flex-1 min-w-0 self-center"
                  style={{ maxWidth: 720, gap: space('sm') }}
                >
                  <UiText role="page">{current().title}</UiText>
                  <If when={meta()}>
                    <UiText role="meta">{meta()}</UiText>
                  </If>
                  {/* The contract allows 1024 characters, so the prose collapses to four lines with
                    its own disclosure: nothing is permanently cut off, and the actions stay near
                    the fold. */}
                  <ExpandableText
                    testID="detail-intro"
                    text={current().intro || '暂无简介'}
                    collapsedLines={4}
                  />
                  <View
                    class="flex-row flex-wrap items-center"
                    style={{ gap: space('xs'), paddingTop: space('xs') }}
                  >
                    <Button
                      variant="default"
                      size="lg"
                      style={{ paddingHorizontal: controlMetrics('lg').iconPaddingHorizontal }}
                      testID="detail-start"
                      ref={(ref) => {
                        startRef = ref;
                      }}

                      disabled={!startEpisode()}
                      onPress={() => {
                        const episode = startEpisode();
                        if (episode) play(episode, startRef);
                      }}
                      accessibilityLabel={startLabel()}
                    >
                      <Icon icon={Play} size={controlMetrics('lg').iconSize} />
                      {startLabel()}
                    </Button>
                    <FavoriteButton favorite={favorite} desktop />
                    <FollowAction
                      store={props.store}
                      drama={
                        browse.summary()?.series_id === seasons.selectedId()
                          ? browse.summary()
                          : undefined
                      }
                      active={active() && lifecycle() === 'active'}
                    />
                  </View>
                </View>
              </View>
            }
          >
            <View
              testID="detail-story"
              class="flex-row items-start rounded-xl bg-muted/50"
              style={{ gap: space('lg'), padding: space('md') }}
            >
              <View accessibilityElementsHidden style={{ width: 132, flexShrink: 0 }}>
                <Cover
                  src={current().cover_fallback || current().cover}
                  title={current().title}
                  height={178}
                  variant="compact-poster"
                />
              </View>
              <View class="flex-1 min-w-0" style={{ gap: space('sm') }}>
                <UiText role="display" lines={2}>
                  {current().title}
                </UiText>
                <UiText role="meta">{meta()}</UiText>
                <ExpandableText
                  testID="detail-intro"
                  text={current().intro || '暂无简介'}
                  collapsedLines={3}
                />
                <View class="flex-row flex-wrap items-center" style={{ gap: space('xs') }}>
                  <Button
                    variant="default"
                    class={tvFocusClass()}
                    testID="detail-start"

                    size="lg"

                    disabled={!startEpisode()}
                    ref={(ref) => {
                      startRef = ref;
                    }}
                    onPress={() => {
                      const episode = startEpisode();
                      if (episode) play(episode, startRef);
                    }}
                    accessibilityLabel={startLabel()}
                  >
                    <Icon icon={Play} size={controlMetrics('lg').iconSize} />
                    {startLabel()}
                  </Button>
                  <FavoriteButton favorite={favorite} />
                  <FollowAction
                    store={props.store}
                    drama={
                      browse.summary()?.series_id === seasons.selectedId()
                        ? browse.summary()
                        : undefined
                    }
                    active={active() && lifecycle() === 'active'}
                  />
                </View>
              </View>
            </View>
          </If>
        </View>
        <FollowNotice
          store={props.store}
          active={active() && lifecycle() === 'active'}
          testID="detail-follow-state"
        />
        <LibrarySyncNotice store={props.store} active={active()} testID="detail-library-sync" />
        <If when={favorite.message()}>
          <View class="gap-3">
            <Notice testID="detail-favorite-error" error message={favorite.message() ?? ''} />
            <If when={favorite.retryable()}>
              <View class="flex-row">
                <Button
                  variant="outline"
                  testID="detail-favorite-retry"

                  onPress={() => void favorite.retry()}
                  accessibilityLabel={favorite.retryLabel()}
                >
                  {favorite.retryLabel()}
                </Button>
              </View>
            </If>
          </View>
        </If>
        <If when={browse.loading()}>
          {/* Only the first read blocks the page; a later extras read says so beside the extras
              block it will fill, not above the episode list. */}
          <If when={!episodes().length}>
            <If
              when={desktop}
              else={
                <Text testID="detail-episodes-loading" class="text-base text-muted-foreground">
                  正在加载详情与选集…
                </Text>
              }
            >
              <ContentSkeleton testID="detail-episodes-loading" label="正在加载详情与选集" />
            </If>
          </If>
        </If>
        <If when={browse.error()}>
          <Notice
            testID="detail-episodes-error"
            error
            message={browse.error()}
            retry={browse.retry}
          />
        </If>
        <If when={browse.drama() && resume()?.video_id && !saved()}>
          <Notice message="原观看集已不可用，可选择其他已开放集数从头观看。" />
        </If>
        <View testID="detail-episodes" style={{ gap: space('sm') }}>
          <UiText role="section">选集</UiText>
          <SeasonPicker
            seasons={seasons}
            target={props.store.target}
            resume={props.store.resume}
            onChange={() => {
              segmentChosen = false;
              props.store.noteFocusIntent();
            }}
          />
          <If when={seasons.availability() === 'upcoming'}>
            <Notice message="该季尚未上线，没有可播放的选集。" />
            <View class="self-start">
              <ReservationAction
                store={props.store}
                target={
                  seasons.selected()?.reservation_id
                    ? { kind: 'series', id: seasons.selected()!.reservation_id! }
                    : undefined
                }
                active={active() && lifecycle() === 'active'}
                testID="detail-reservation"
              />
            </View>
            <ReservationNotice
              store={props.store}
              active={active() && lifecycle() === 'active'}
              testID="detail-reservation-state"
            />
          </If>
          <If when={seasons.availability() === 'unavailable'}>
            <Notice message="这一季暂时无法观看。" />
          </If>
          <If when={episodes().length}>
            {/* TV lays the ranges on the row: on a remote, one press beats opening a list that
                covers the episode grid it is meant to page. Desktop keeps the compact trigger. */}
            <View
              class={
                desktop
                  ? 'flex-row flex-wrap items-center'
                  : 'flex-row flex-wrap items-center justify-between rounded-xl bg-muted/50'
              }
              style={{ gap: space('sm'), padding: desktop ? undefined : space('xs') }}
            >
              <EpisodeRange
                value={segment()}
                count={episodes().length}
                pageSize={pageSize}
                inline={props.store.target === 'tv'}
                onChange={(value) => {
                  segmentChosen = true;
                  segment.set(value);
                }}
              />
              <Button
                variant="ghost"

                size="sm"
                class={desktop ? undefined : tvFocusClass()}
                style={props.store.target === 'tv' ? { alignSelf: 'flex-start' } : undefined}
                // With no saved position there is no current episode to locate, and pressing used
                // to jump to the first segment under a label that promised something else.
                disabled={!resume()}
                onPress={() => {
                  const index = episodes().findIndex(
                    (episode) => episode.video_id === resume()?.video_id,
                  );
                  if (index < 0) return;
                  segment.set(Math.floor(index / pageSize));
                }}
                accessibilityLabel="定位当前集"
              >
                {'定位当前集'}
              </Button>
            </View>
          </If>
          <View
            class="flex-row flex-wrap"
            style={desktop ? { gap: episodeGap() } : { rowGap: space('sm') }}
          >
            <Each
              of={episodes().slice(segment() * pageSize, (segment() + 1) * pageSize)}
              key={(episode) => episode.video_id}
            >
              {(episode) => {
                let ref: ViewRef | undefined;
                return (
                  <View
                    style={
                      desktop
                        ? { width: episodeWidth(), flexShrink: 0 }
                        : { width: `${100 / columns()}%`, paddingRight: space('xs') }
                    }
                  >
                    <Button
                      variant={episode().video_id === resume()?.video_id ? 'default' : 'secondary'}
                      class={desktop ? undefined : tvFocusClass('chip')}
                      ref={(node) => {
                        ref = node;
                      }}
                      testID={`episode-${episode().video_id}`}

                      size="lg"

                      disabled={episode().locked}
                      selected={episode().video_id === resume()?.video_id}
                      onPress={() => play(episode(), ref)}
                      accessibilityLabel={`第 ${episode().index} 集${episode().locked ? ' · 未开放' : ''}`}
                    >
                      <If when={episode().locked ? Lock : undefined}>
                        <Icon icon={episode().locked ? Lock : undefined!} />
                      </If>
                      {(props.store.target === 'tv'
                        ? String(episode().index)
                        : String(episode().index).padStart(2, '0')) ??
                        `第 ${episode().index} 集${episode().locked ? ' · 未开放' : ''}`}
                    </Button>
                  </View>
                );
              }}
            </Each>
          </View>
        </View>
        <If when={browse.drama() && !episodes().length}>
          <Empty testID="detail-empty-episodes">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Icon icon={Clapperboard} />
              </EmptyMedia>
              <EmptyTitle>暂时没有可观看的选集</EmptyTitle>
              <EmptyDescription>这一季还没上线，或者片源还没准备好。</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </If>
        {/* The extras block is at the page's end, so its own loading state belongs here. */}
        <If when={browse.loading() && !!episodes().length}>
          <Text testID="detail-extras-loading" class="text-base text-muted-foreground">
            正在加载演员与相关作品…
          </Text>
        </If>
        <DetailExtras
          detail={browse.detail()}
          collection={JSON.stringify([
            props.drama.series_id,
            props.drama.content_type ?? '',
            seasons.selectedId(),
            current().content_type ?? '',
          ])}
          active={active()}
          store={props.store}
        />
      </View>
    </Scroll>
  );
}

function FavoriteButton(props: {
  favorite: ReturnType<typeof createDetailFavorite>;
  desktop?: boolean;
  /** The dark story band pairs its secondary actions with the cinema controls. */
  cinema?: boolean;
}) {
  return (
    <If
      when={props.cinema}
      else={
        <Button
          variant={props.desktop ? 'secondary' : 'outline'}
          size={props.desktop ? 'lg' : undefined}
          style={
            props.desktop
              ? { paddingHorizontal: controlMetrics('lg').iconPaddingHorizontal }
              : undefined
          }
          testID="detail-favorite"

          selected={props.favorite.selected()}
          loading={props.favorite.pending()}
          disabled={props.favorite.disabled()}
          onPress={() => void props.favorite.press()}
          accessibilityLabel={props.favorite.selected() ? '已收藏' : '收藏'}
        >
          <Icon icon={Bookmark} size={controlMetrics(props.desktop ? 'lg' : 'md').iconSize} />
          {props.favorite.selected() ? '已收藏' : '收藏'}
        </Button>
      }
    >
      <CinemaButton
        testID="detail-favorite"
        label={props.favorite.selected() ? '已收藏' : '收藏'}
        icon={Bookmark}
        selected={props.favorite.selected()}
        pending={props.favorite.pending()}
        disabled={props.favorite.disabled()}
        onPress={() => void props.favorite.press()}
      />
    </If>
  );
}
