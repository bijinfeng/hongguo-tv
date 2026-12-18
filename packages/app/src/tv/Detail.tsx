import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Button } from 'nsh-longbridge';
import {
  BackButton,
  Cover,
  EpisodeRange,
  ExpandableText,
  compactPosterMaxWidth,
  posterCoverHeight,
  ProviderBadge,
  UiText,
  controlMetrics,
  space,
  tvFocusClass,
} from '@hongguo/ui';
import { Lock, Play } from 'nsh-icon-lucide';
import { Scroll, Text, View, cleanup, effect, lifecycle, token, type ViewRef } from 'nsh';
import { FollowAction } from '../FollowAction';
import { dramaTitle } from '../content-labels';
import { SeasonPicker } from '../SeasonPicker';
import { tvColumns } from '../shell/tv-layout';
import { DetailFavoriteButton } from '../pages/detail/actions';
import {
  DetailActionFeedback,
  DetailBrowseFeedback,
  DetailEmptyEpisodes,
  DetailExtrasSection,
  DetailSeasonAvailability,
} from '../pages/detail/feedback';
import {
  episodeAccessibilityLabel,
  episodeIdentity,
  episodeMatches,
  visibleEpisodes,
} from '../pages/detail/episode-model';
import {
  createDetailPageState,
  type DetailPageProps,
  type DetailPageState,
} from '../pages/detail/state';
import { dramaIdentity } from '../content-identity';

/** TV detail composition: the page keeps its story above a remote-sized inline season/grid row. */
export function Detail(props: DetailPageProps) {
  const page = createDetailPageState(props);
  let startRef: ViewRef | undefined;
  let primaryFocused = false;
  let focusFrame = 0;
  cleanup(() => cancelAnimationFrame(focusFrame));
  effect(() => {
    if (
      primaryFocused ||
      !page.active() ||
      lifecycle() !== 'active' ||
      !page.current() ||
      !page.startEpisode()
    )
      return;
    primaryFocused = true;
    cancelAnimationFrame(focusFrame);
    focusFrame = requestAnimationFrame(() => {
      focusFrame = requestAnimationFrame(() => {
        if (page.active() && lifecycle() === 'active') startRef?.focus();
      });
    });
  });

  const current = () => page.current();
  const play = (episode: Parameters<DetailPageState['play']>[0], source?: ViewRef) =>
    page.play(episode, source);

  return (
    <Scroll
      testID="detail-scroll"
      class="flex-1"
      contentStyle={{
        paddingBottom: space('md'),
        paddingTop: space('xxs'),
        gap: space('lg'),
        width: '100%',
        alignItems: 'stretch',
      }}
    >
      <View class="w-full" style={{ gap: space('lg') }}>
        <View style={{ gap: space('lg') }}>
          <BackButton
            testID="detail-back"
            label={page.store.backLabel()}
            target="tv"
            onPress={() => page.store.back()}
          />
          <View
            testID="detail-story"
            class="flex-row items-start rounded-xl bg-surface-subtle"
            style={{ gap: space('lg'), padding: space('md') }}
          >
            <View
              accessibilityElementsHidden
              style={{ width: compactPosterMaxWidth, flexShrink: 0 }}
            >
              <Cover
                src={current().cover_fallback || current().cover}
                title={dramaTitle(current().title)}
                height={Math.round(posterCoverHeight(compactPosterMaxWidth))}
                variant="compact-poster"
              />
            </View>
            <View class="flex-1 min-w-0" style={{ gap: space('sm') }}>
              <UiText role="display" lines={2}>
                {dramaTitle(current().title)}
              </UiText>
              <ProviderBadge
                name={page.store.providerName(current().provider_id)}
                testID="detail-provider"
              />
              <UiText role="meta">{page.meta()}</UiText>
              <ExpandableText
                testID="detail-intro"
                text={current().intro || t('detail.synopsis.empty')}
                collapsedLines={3}
              />
              <View class="flex-row flex-wrap items-center" style={{ gap: space('xs') }}>
                <Button
                  variant="default"
                  class={tvFocusClass()}
                  testID="detail-start"
                  size="lg"
                  disabled={!page.startEpisode()}
                  ref={(ref) => {
                    startRef = ref;
                  }}
                  onPress={() => {
                    const episode = page.startEpisode();
                    if (episode) play(episode, startRef);
                  }}
                  accessibilityLabel={page.startLabel()}
                >
                  <Icon icon={Play} size={controlMetrics('lg').iconSize} />
                  {page.startLabel()}
                </Button>
                <DetailFavoriteButton favorite={page.favorite} appearance="tv" />
                <If when={page.store.providerSupports(page.current().provider_id, 'account')}>
                  <FollowAction
                    store={page.store}
                    drama={
                      page.browse.summary() &&
                      dramaIdentity(page.browse.summary()!) ===
                        dramaIdentity(page.seasons.selectedDrama() ?? page.drama())
                        ? page.browse.summary()
                        : undefined
                    }
                    active={page.active() && lifecycle() === 'active'}
                  />
                </If>
              </View>
            </View>
          </View>
        </View>
        <DetailActionFeedback page={page} />
        <If when={page.browse.loading() && !page.episodes().length}>
          <Text testID="detail-episodes-loading" class="text-base text-muted-foreground">
            {t('detail.episodes.loading')}
          </Text>
        </If>
        <DetailBrowseFeedback page={page} />
        <View testID="detail-episodes" style={{ gap: space('sm') }}>
          <UiText role="section">{t('episode.episodes')}</UiText>
          <SeasonPicker
            seasons={page.seasons}
            target="tv"
            resume={page.store.resume}
            onChange={page.onSeasonChange}
          />
          <DetailSeasonAvailability page={page} />
          <If when={page.episodes().length}>
            <TvEpisodeGrid page={page} onSelect={play} />
          </If>
        </View>
        <DetailEmptyEpisodes page={page} />
        <DetailExtrasSection page={page} layout="tv" />
      </View>
    </Scroll>
  );
}

function TvEpisodeGrid(props: {
  page: DetailPageState;
  onSelect: (episode: Parameters<DetailPageState['play']>[0], source?: ViewRef) => void;
}) {
  const page = props.page;
  const columns = () => tvColumns('episodes');
  return (
    <>
      <View
        class="flex-row flex-wrap items-center justify-between rounded-xl bg-surface-subtle"
        style={{ gap: space('sm'), padding: space('xs') }}
      >
        <EpisodeRange
          value={page.segment()}
          count={page.episodes().length}
          pageSize={page.pageSize}
          inline
          onChange={page.setSegment}
        />
        <Button
          variant="ghost"
          size="sm"
          class={tvFocusClass()}
          style={{ alignSelf: 'flex-start' }}
          disabled={!page.resume()}
          onPress={page.locateSegment}
          accessibilityLabel={t('episode.locateCurrent')}
        >
          {t('episode.locateCurrent')}
        </Button>
      </View>
      <View class="flex-row flex-wrap" style={{ rowGap: space('sm') }}>
        <Each
          of={visibleEpisodes(page.episodes(), page.segment(), page.pageSize)}
          key={episodeIdentity}
        >
          {(episode) => {
            let ref: ViewRef | undefined;
            const current = () =>
              episodeMatches(episode(), {
                provider_id: page.resume()?.drama.provider_id,
                video_id: page.resume()?.video_id,
              });
            return (
              <View
                style={{
                  width: `${100 / columns()}%`,
                  paddingRight: space('xs'),
                  position: 'relative',
                }}
              >
                <Button
                  variant={current() ? 'default' : 'secondary'}
                  class={tvFocusClass('chip')}
                  ref={(node) => {
                    ref = node;
                  }}
                  testID={`episode-${episode().video_id}`}
                  size="lg"
                  disabled={episode().locked}
                  selected={current()}
                  onPress={() => props.onSelect(episode(), ref)}
                  accessibilityLabel={episodeAccessibilityLabel(episode())}
                >
                  <If when={episode().locked ? Lock : undefined}>
                    <Icon icon={Lock} />
                  </If>
                  {String(episode().index)}
                </Button>
                <If when={current()}>
                  <View
                    class="absolute"
                    style={{
                      left: space('sm'),
                      right: space('sm'),
                      bottom: 2,
                      height: 2,
                      borderRadius: 99,
                      backgroundColor: token('brand'),
                    }}
                  />
                </If>
              </View>
            );
          }}
        </Each>
      </View>
    </>
  );
}
