import { fontScale, Image, Scroll, signal, Text, View, windowSize } from 'nsh';
import { t } from 'nsh/i18n';
import { ChevronLeft, Play } from 'nsh-icon-lucide';

import {
  ExpandableText,
  MOBILE_RADIUS,
  MOBILE_SERIF_FONT,
  MobileActButton,
  MobileButton,
  MobileChoiceChips,
  mobileColor,
  MobileCover,
  MobileEpisodeButton,
  MobileGlass,
  MobileIconButton,
  MobileTag,
  MobileText,
} from '../../../ui/src/mobile';
import { actionIcons } from '../action-icons';
import { dramaTitle } from '../content-labels';
import { dramaIdentity, HONGGUO_PROVIDER_ID, validSeriesId } from '../content-identity';
import { SeasonPicker } from './SeasonPicker';
import {
  DetailActionFeedback,
  DetailBrowseFeedback,
  DetailEmptyEpisodes,
  DetailSeasonAvailability,
} from './DetailFeedback';
import {
  episodeAccessibilityLabel,
  episodeIdentity,
  visibleEpisodes,
} from '../pages/detail/episode-model';
import { createDetailPageState, type DetailPageProps } from '../pages/detail/state';

const RANGE_SIZE = 30;

export function Detail(props: DetailPageProps) {
  const page = createDetailPageState(props);
  const current = page.current;
  const scrolled = signal(false);
  const gridWidth = signal(0);
  const cellWidth = () => {
    const width = gridWidth();
    return width > 0 ? (width - 32) / 5 : '18%' as const;
  };
  const rangeChoice = signal<number | undefined>(undefined);
  const play = (episode: Parameters<typeof page.play>[0]) => {
    if (!page.active()) return;
    props.store.noteFocusIntent();
    page.play(episode);
  };
  const onSeasonChange = () => {
    if (!page.active()) return;
    props.store.noteFocusIntent();
    rangeChoice.set(undefined);
  };
  const ranges = () => {
    const count = page.episodes().length;
    const total = Math.ceil(count / RANGE_SIZE);
    return Array.from({ length: total }, (_, index) => ({
      value: String(index),
      label: `${index * RANGE_SIZE + 1}-${Math.min(count, (index + 1) * RANGE_SIZE)}`,
    }));
  };
  const range = () => {
    const chosen = rangeChoice();
    if (chosen !== undefined) {
      return Math.min(chosen, Math.max(0, ranges().length - 1));
    }
    const saved = page.saved()?.video_id;
    const index = saved
      ? page.episodes().findIndex((episode) => episode.video_id === saved)
      : -1;
    return Math.max(0, Math.floor(index / RANGE_SIZE));
  };
  const followDrama = () => {
    const summary = page.browse.summary();
    return summary
        && dramaIdentity(summary) === dramaIdentity(page.seasons.selectedDrama() ?? page.drama())
      ? summary
      : undefined;
  };
  const follow = () => {
    const controller = props.store.follow;
    const summary = followDrama();
    const signedIn = () => props.store.account()?.logged_in === true;
    const membership = () => summary ? controller.membership(summary.series_id) : undefined;
    const ended = () => summary?.series_status === 'ended' && membership() !== true;
    const pending = () =>
      controller.mutation()?.series_id === summary?.series_id
      && controller.mutation()?.state === 'pending';
    const blocked = () =>
      !page.active()
      || !summary
      || summary.content_type === '1003'
      || (signedIn()
        && (membership() === undefined || controller.stale() || controller.busy() || ended()));
    return {
      label: () =>
        membership() === true
          ? t('following.action.following')
          : signedIn() && ended()
          ? t('following.action.ended')
          : t('following.action.follow'),
      selected: () => membership() === true,
      pending,
      disabled: blocked,
      press: () => {
        if (blocked() || !summary) return;
        props.store.noteFocusIntent();
        if (!signedIn()) {
          props.store.accountLoginPage();
          return;
        }
        void controller.set(summary.series_id, !membership()).catch(() => {});
      },
    };
  };
  const favoriteLabel = () =>
    page.favorite.selected() ? t('detail.favorite.favorited') : t('detail.favorite.favorite');
  const favoriteIcon = () =>
    page.favorite.selected()
      ? actionIcons.favoriteBookmark.selected
      : actionIcons.favoriteBookmark.idle;
  const cover = () => current().cover_fallback || current().cover;
  const title = () => dramaTitle(current().title);
  const savedEpisode = () => page.saved();
  const metaText = () => {
    const availability = page.seasons.availability();
    if (availability === 'upcoming') return t('season.status.upcoming');
    if (availability === 'unavailable') return t('season.status.unavailable');
    const count = page.episodes().length || current().episode_count || 0;
    return count ? t('mobile.card.episodes', { count }) : '';
  };
  const watchLabel = () => {
    const episode = page.startEpisode();
    if (!episode) return page.startLabel();
    const saved = page.saved();
    return saved && saved.video_id === episode.video_id
      ? t('mobile.detail.continueEpisode', { episode: episode.index })
      : t('mobile.detail.watchEpisode', { episode: episode.index });
  };
  // A 360-wide screen or enlarged system text cannot fit the CTA beside two pills; stack them.
  const stackedActions = () => windowSize().width < 390 || fontScale() > 1.1;
  const watchAction = () => (
    <MobileButton
      label={watchLabel()}
      icon={Play}
      size='lg'
      testID='detail-watch'
      disabled={!page.startEpisode()}
      style={{ height: 50 }}
      onPress={() => {
        const episode = page.startEpisode();
        if (episode) play(episode);
      }}
      class='w-full'
    />
  );
  const favoriteAction = (wide: boolean) => (
    <MobileActButton
      icon={page.favorite.selected()
        ? actionIcons.favoriteBookmark.selected
        : actionIcons.favoriteBookmark.idle}
      label={favoriteLabel()}
      selected={page.favorite.selected()}
      loading={page.favorite.pending()}
      disabled={page.favorite.disabled()}
      wide={wide}
      iconOnly={!wide}
      testID='detail-favorite-action'
      onPress={() => void page.favorite.press()}
    />
  );
  const followAction = (wide: boolean) => (
    <MobileActButton
      icon={follow().selected() ? actionIcons.follow.selected : actionIcons.follow.idle}
      label={follow().label()}
      selected={follow().selected()}
      loading={follow().pending()}
      disabled={follow().disabled()}
      wide={wide}
      iconOnly={!wide}
      testID='detail-follow'
      onPress={follow().press}
    />
  );
  return (
    <View class='flex-1 min-h-0'>
      <Scroll
        testID='detail-scroll'
        class='flex-1 min-h-0'
        contentStyle={{ paddingBottom: `calc(env(safe-area-inset-bottom) + 48px)` }}
        onScroll={({ offset }) => scrolled.set(offset.y > 170)}
      >
        <View
          style={{
            position: 'relative',
            height: 318,
            overflow: 'hidden',
            backgroundColor: mobileColor('cinema-control'),
          }}
        >
          <MobileCover
            src={cover()}
            title={title()}
            radius={0}
            aspectRatio={350 / 318}
            style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: 318 }}
          />
          <View
            class='absolute'
            style={{
              left: 0,
              right: 0,
              top: 0,
              bottom: 0,
              backgroundImage: `linear-gradient(180deg, ${
                mobileColor('mobile-media-overlay')
              } 0%, transparent 26%, transparent 56%, ${mobileColor('background')} 100%)`,
            }}
          />
          <View
            class='absolute flex-row items-center justify-between'
            style={{ top: 12, left: 16, right: 16 }}
          >
            <MobileIconButton
              icon={ChevronLeft}
              label={props.store.backLabel()}
              variant='glass'
              testID='detail-back'
              onPress={() => {
                if (page.active()) props.store.back();
              }}
            />
            <MobileIconButton
              icon={favoriteIcon()}
              label={favoriteLabel()}
              variant='glass'
              disabled={page.favorite.disabled() || page.favorite.pending()}
              testID='detail-favorite'
              onPress={() => void page.favorite.press()}
            />
          </View>
        </View>
        <View
          style={{
            marginTop: -46,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            backgroundColor: mobileColor('background'),
            paddingHorizontal: 16,
            paddingBottom: 24,
            gap: 20,
          }}
        >
          <View class='flex-row' style={{ gap: 14, paddingTop: 12 }}>
            <View
              class='shrink-0 overflow-hidden'
              style={{
                width: 108,
                height: 152,
                borderRadius: MOBILE_RADIUS.poster,
                boxShadow: [{ x: 0, y: 16, blur: 30, spread: -18, color: 'rgba(0,0,0,0.45)' }],
              }}
            >
              <MobileCover
                src={cover()}
                title={title()}
                radius={MOBILE_RADIUS.poster}
                aspectRatio={108 / 152}
              />
            </View>
            <View class='flex-1 min-w-0' style={{ gap: 6, paddingTop: 2 }}>
              <View class='flex-row flex-wrap' style={{ gap: 6 }}>
                <Each of={(current().tags ?? []).slice(0, 2)} key={(tag) => tag}>
                  {(tag) => <MobileTag label={tag()} tone='accent' />}
                </Each>
              </View>
              <MobileText role='page' lines={3}>{title()}</MobileText>
              <MobileText role='caption' tone='muted' lines={1}>{metaText()}</MobileText>
            </View>
          </View>
          <If
            when={stackedActions()}
            else={
              <View class='flex-row items-stretch' style={{ gap: 10 }}>
                <View class='flex-1 min-w-0'>{watchAction()}</View>
                {favoriteAction(false)}
                <If when={props.store.providerSupports(current().provider_id, 'account')}>
                  {followAction(false)}
                </If>
              </View>
            }
          >
            <View style={{ gap: 8 }}>
              {watchAction()}
              <View class='flex-row' style={{ gap: 8 }}>
                <View class='flex-1 min-w-0'>{favoriteAction(true)}</View>
                <If when={props.store.providerSupports(current().provider_id, 'account')}>
                  <View class='flex-1 min-w-0'>{followAction(true)}</View>
                </If>
              </View>
            </View>
          </If>
          <DetailActionFeedback page={page} />
          <View style={{ gap: 4 }}>
            <ExpandableText
              testID='detail-intro'
              text={current().intro || t('detail.synopsis.empty')}
              expandLabel={t('mobile.detail.expand')}
              collapseLabel={t('mobile.detail.collapse')}
              actionClass='px-0 text-accent-foreground'
              actionStyle={{ fontSize: 13, lineHeight: 18, fontWeight: 600 }}
            />
          </View>
          <SeasonPicker
            seasons={page.seasons}
            resume={page.store.resume}
            onChange={onSeasonChange}
          />
          <DetailSeasonAvailability page={page} />
          <DetailBrowseFeedback page={page} />
          <View style={{ gap: 12 }}>
            <View class='flex-row items-baseline justify-between' style={{ gap: 12 }}>
              <MobileText role='section'>{t('episode.episodes')}</MobileText>
              <MobileText role='caption' tone='muted'>
                {t('mobile.detail.episodesMeta', {
                  total: page.episodes().length || current().episode_count || 0,
                })}
              </MobileText>
            </View>
            <If when={ranges().length > 1}>
              <MobileChoiceChips
                tone='accent'
                accessibilityLabel={t('episode.episodes')}
                value={String(range())}
                options={ranges()}
                onChange={(value) => rangeChoice.set(Number(value))}
                testID='episode-range'
              />
            </If>
            <View
              testID={visibleEpisodes(page.episodes(), range(), RANGE_SIZE).length > 0
                ? 'detail-episode-grid'
                : undefined}
              class='flex-row flex-wrap'
              style={{ columnGap: 8, rowGap: 8 }}
              onLayout={({ bounds }) => gridWidth.set(bounds.size.width)}
            >
              <Each
                of={visibleEpisodes(page.episodes(), range(), RANGE_SIZE)}
                key={episodeIdentity}
              >
                {(episode) => (
                  <View style={{ width: cellWidth() }}>
                    <MobileEpisodeButton
                      index={episode().index}
                      label={episodeAccessibilityLabel(episode())}
                      selected={episode().video_id === savedEpisode()?.video_id}
                      disabled={episode().locked}
                      testID={`episode-${episode().video_id}`}
                      onPress={() => play(episode())}
                    />
                  </View>
                )}
              </Each>
            </View>
            <DetailEmptyEpisodes page={page} />
          </View>
          <DetailExtras page={page} store={props.store} />
        </View>
      </Scroll>
      <If when={scrolled()}>
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 5 }}>
          <MobileGlass
            radius={0}
            style={{
              borderBottomLeftRadius: 20,
              borderBottomRightRadius: 20,
              borderTopWidth: 0,
              paddingVertical: 8,
              paddingHorizontal: 12,
            }}
          >
            <View class='flex-row items-center' style={{ gap: 6 }}>
              <MobileIconButton
                icon={ChevronLeft}
                label={props.store.backLabel()}
                variant='plain'
                testID='detail-back-sticky'
                onPress={() => {
                  if (page.active()) props.store.back();
                }}
              />
              <View class='flex-1 min-w-0'>
                <MobileText role='body' weight='bold' lines={1}>{title()}</MobileText>
              </View>
              <MobileIconButton
                icon={favoriteIcon()}
                label={favoriteLabel()}
                variant='plain'
                disabled={page.favorite.disabled() || page.favorite.pending()}
                testID='detail-favorite-sticky'
                onPress={() => void page.favorite.press()}
              />
            </View>
          </MobileGlass>
        </View>
      </If>
    </View>
  );
}

/** Mobile actor rail and related-drama rail, using the real detail extras payload. */
function DetailExtras(
  props: { page: ReturnType<typeof createDetailPageState>; store: DetailPageProps['store'] },
) {
  const detail = () => props.page.browse.detail();
  const actors = () => detail()?.actors ?? [];
  const related = () => detail()?.related ?? [];
  const relatedWidth = 102;
  return (
    <View testID='detail-extras' style={{ gap: 20 }}>
      <If when={props.page.browse.loading() && !!props.page.episodes().length}>
        <MobileText role='caption' tone='muted' testID='detail-extras-loading'>
          {t('detail.extras.loading')}
        </MobileText>
      </If>
      <If when={actors().length > 0}>
        <View testID='detail-actors' style={{ gap: 12 }}>
          <MobileText role='section'>{t('detail.cast')}</MobileText>
          <Scroll
            horizontal
            style={{ marginLeft: -20, marginRight: -20 }}
            contentStyle={{
              flexDirection: 'row',
              gap: 16,
              paddingHorizontal: 20,
              paddingBottom: 4,
            }}
          >
            <Each
              of={actors()}
              key={(actor, index) =>
                `${actor.provider_id ?? HONGGUO_PROVIDER_ID}:${
                  actor.actor_id ?? ''
                }:${actor.name}:${index}`}
            >
              {(actor) => {
                const usable = () =>
                  validSeriesId(
                    actor().provider_id ?? HONGGUO_PROVIDER_ID,
                    actor().actor_id,
                  );
                const letter = () =>
                  actor().name.trim().slice(0, 1) || t('mobile.mine.avatarFallback');
                const open = () => {
                  if (!props.page.active() || !usable()) return;
                  props.store.openActor(
                    actor().actor_id!,
                    actor().name,
                    undefined,
                    actor().provider_id ?? HONGGUO_PROVIDER_ID,
                  );
                };
                return (
                  <View
                    testID={usable()
                      ? `detail-actor-${actor().actor_id}`
                      : `detail-actor-name-${actor().name}`}
                    role={usable() ? 'button' : undefined}
                    accessibilityLabel={actor().name}
                    onPress={usable() ? open : undefined}
                    class='items-center'
                    style={{ width: 62, gap: 6 }}
                  >
                    <View
                      class='items-center justify-center overflow-hidden'
                      style={{
                        width: 54,
                        height: 54,
                        borderRadius: 9999,
                        borderWidth: 1,
                        borderColor: mobileColor('border'),
                        backgroundImage: `linear-gradient(145deg, ${mobileColor('accent')} 0%, ${
                          mobileColor('secondary')
                        } 100%)`,
                      }}
                    >
                      <If
                        when={!!actor().avatar}
                        else={
                          <Text
                            style={{
                              fontFamily: MOBILE_SERIF_FONT,
                              fontSize: 19,
                              fontWeight: 700,
                              color: mobileColor('accent-foreground'),
                            }}
                          >
                            {letter()}
                          </Text>
                        }
                      >
                        <Image
                          src={actor().avatar}
                          accessibilityElementsHidden
                          class='w-full h-full'
                          style={{ objectFit: 'cover' }}
                        />
                      </If>
                    </View>
                    <MobileText role='caption' weight='semibold' align='center' lines={2}>
                      {actor().name}
                    </MobileText>
                  </View>
                );
              }}
            </Each>
          </Scroll>
        </View>
      </If>
      <If when={related().length > 0}>
        <View testID='detail-related-section' style={{ gap: 12 }}>
          <MobileText role='section'>{t('mobile.detail.related')}</MobileText>
          <Scroll
            testID='detail-related'
            horizontal
            style={{ marginLeft: -20, marginRight: -20 }}
            contentStyle={{
              flexDirection: 'row',
              gap: 10,
              paddingHorizontal: 20,
              paddingBottom: 4,
            }}
          >
            <Each of={related()} key={(drama) => dramaIdentity(drama)}>
              {(drama) => (
                <View style={{ width: relatedWidth }} testID={`drama-${drama().series_id}`}>
                  <View
                    role='button'
                    accessibilityLabel={dramaTitle(drama().title)}
                    onPress={() => {
                      if (props.page.active()) {
                        props.store.open(drama());
                      }
                    }}
                    style={{ gap: 6 }}
                  >
                    <MobileCover
                      src={drama().cover_fallback || drama().cover}
                      title={dramaTitle(drama().title)}
                      radius={12}
                      aspectRatio={0.7}
                      style={{
                        boxShadow: [{
                          x: 0,
                          y: 10,
                          blur: 22,
                          spread: -16,
                          color: 'rgba(0,0,0,0.35)',
                        }],
                      }}
                    />
                    <MobileText role='caption' weight='semibold' lines={2}>
                      {dramaTitle(drama().title)}
                    </MobileText>
                  </View>
                </View>
              )}
            </Each>
          </Scroll>
        </View>
      </If>
    </View>
  );
}
