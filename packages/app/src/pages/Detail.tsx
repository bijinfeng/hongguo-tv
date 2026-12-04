import { Icon } from 'nsh-icon';
import {
  BackButton,
  Button,
  CinemaButton,
  Cover,
  Empty,
  EpisodeRange,
  ExpandableText,
  Notice,
  UiText,
  space,
} from '@hongguo/ui';
import { Bookmark, Clapperboard, Lock, Play } from 'nsh-icon-lucide';
import { Scroll, Text, View, cleanup, effect, lifecycle, signal, type ViewRef } from 'nsh';
import { createSeasons } from '../seasons';
import { createSeasonDetail, seasonEpisode } from '../season-detail';
import { SeasonPicker } from '../SeasonPicker';
import { DetailExtras } from '../DetailExtras';
import { contentGutter } from '../shell/ContentColumn';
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
  const columns = () => (props.store.target === 'tv' ? tvColumns('episodes') : 8);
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
      contentStyle={{
        // The shared gutter, so this page's left edge matches every other content page.
        paddingHorizontal: props.store.target === 'tv' ? 0 : contentGutter(),
        paddingBottom: props.store.target === 'tv' ? 16 : 40,
        paddingTop: props.store.target === 'tv' ? 6 : 12,
        gap: props.store.target === 'tv' ? 24 : 32,
        width: '100%',
        alignItems: 'stretch',
      }}
    >
      <View class="w-full" style={{ gap: props.store.target === 'tv' ? 24 : 32 }}>
        <BackButton
          testID="detail-back"
          label={props.store.backLabel()}
          onPress={() => props.store.back()}
        />
        <If
          when={props.store.target === 'tv'}
          else={
            <View class="flex-row gap-10 max-w-[1000px] items-center">
              <Cover
                src={current().cover_fallback || current().cover}
                title={current().title}
                class="w-[200px] h-[280px]"
              />
              <View class="flex-1 gap-3">
                <UiText role="page" lines={2}>
                  {current().title}
                </UiText>
                <UiText role="meta" tone="muted">
                  {meta()}
                </UiText>
                {/* The contract allows 1024 characters, so the prose collapses to four lines with
                    its own disclosure: nothing is permanently cut off, and the actions stay near
                    the fold. */}
                <ExpandableText
                  testID="detail-intro"
                  text={current().intro || '暂无简介'}
                  collapsedLines={4}
                />
                <View class="flex-row flex-wrap items-center gap-3 pt-3">
                  <Button
                    variant="default"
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
                    <Icon icon={Play} />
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
          }
        >
          <View class="flex-row items-start" style={{ gap: space('lg') }}>
            <View accessibilityElementsHidden style={{ width: 132, flexShrink: 0 }}>
              <Cover
                src={current().cover_fallback || current().cover}
                title={current().title}
                height={178}
                variant="compact-poster"
                fit="contain"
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
                  <Icon icon={Play} />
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
            <Text testID="detail-episodes-loading" class="text-base text-muted-foreground">
              正在加载详情与选集…
            </Text>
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
        <View
          style={{
            maxWidth: props.store.target === 'tv' ? undefined : 1000,
            gap: props.store.target === 'tv' ? 12 : 20,
          }}
        >
          <UiText role="section">选集</UiText>
          <SeasonPicker
            seasons={seasons}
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
                props.store.target === 'tv' ? 'gap-3' : 'flex-row items-center justify-between'
              }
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
            style={{ rowGap: props.store.target === 'tv' ? 10 : 12 }}
          >
            <Each
              of={episodes().slice(segment() * pageSize, (segment() + 1) * pageSize)}
              key={(episode) => episode.video_id}
            >
              {(episode) => {
                let ref: ViewRef | undefined;
                return (
                  <View
                    style={{
                      width: `${100 / columns()}%`,
                      paddingRight: props.store.target === 'tv' ? 10 : 12,
                    }}
                  >
                    <Button
                      variant="outline"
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
          <Empty
            testID="detail-empty-episodes"
            icon={Clapperboard}
            title="暂时没有可观看的选集"
            description="这一季还没上线，或者片源还没准备好。"
          />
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
  /** The dark story band pairs its secondary actions with the cinema controls. */
  cinema?: boolean;
}) {
  return (
    <If
      when={props.cinema}
      else={
        <Button
          variant="outline"
          testID="detail-favorite"

          selected={props.favorite.selected()}
          loading={props.favorite.pending()}
          disabled={props.favorite.disabled()}
          onPress={() => void props.favorite.press()}
          accessibilityLabel={props.favorite.selected() ? '已收藏' : '收藏'}
        >
          <Icon icon={Bookmark} />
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
