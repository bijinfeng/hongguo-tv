import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Badge, Button } from 'nsh-longbridge';
import {
  BackButton,
  ContentSkeleton,
  controlMetrics,
  Cover,
  EpisodeRange,
  ExpandableText,
  posterCoverHeight,
  space,
  UiText,
} from '../../../ui/src/index';
import { Lock, Play } from 'nsh-icon-lucide';
import { lifecycle, Scroll, View, type ViewRef } from 'nsh';
import { FollowAction } from '../FollowAction';
import { dramaTitle } from '../content-labels';
import { SeasonPicker } from '../SeasonPicker';
import { desktopContentFrame } from '../shell/ContentColumn';
import { contentGridWidth } from '../shell/poster-grid';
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

/** Desktop detail composition: one page scroll owns story, episodes and discovery extras. */
export function Detail(props: DetailPageProps) {
  const page = createDetailPageState(props);
  let startRef: ViewRef | undefined;
  const current = () => page.current();
  const coverWidth = () => Math.max(88, Math.min(176, Math.floor(contentGridWidth() / 5)));
  const storyInset = () => space(contentGridWidth() < 480 ? 'sm' : 'lg');
  const play = (episode: Parameters<DetailPageState['play']>[0], source?: ViewRef) =>
    page.play(episode, source);

  return (
    <Scroll
      testID='detail-scroll'
      class='flex-1'
      contentStyle={desktopContentFrame({ top: space('md') })}
    >
      <View class='w-full' style={{ gap: space('xl') }}>
        <View style={{ gap: space('sm') }}>
          <BackButton
            testID='detail-back'
            label={page.store.backLabel()}
            target='desktop'
            onPress={() => page.store.back()}
          />
          <View
            testID='detail-story'
            class='flex-row items-start rounded-xl bg-surface-subtle'
            style={{ gap: storyInset(), padding: storyInset() }}
          >
            <View class='shrink-0' style={{ width: coverWidth() }}>
              <Cover
                src={current().cover_fallback || current().cover}
                title={dramaTitle(current().title)}
                height={Math.round(posterCoverHeight(coverWidth()))}
              />
            </View>
            <View class='flex-1 min-w-0 self-center' style={{ maxWidth: 720, gap: space('sm') }}>
              <UiText role='page'>{dramaTitle(current().title)}</UiText>
              <If when={page.meta() || page.providerBadge()}>
                <View class='flex-row flex-wrap items-center' style={{ gap: space('xs') }}>
                  <If when={page.meta()}>
                    <UiText role='meta'>{page.meta()}</UiText>
                  </If>
                  <If when={page.providerBadge()}>
                    <Badge variant='secondary' testID='detail-provider-badge'>
                      {page.providerBadge()}
                    </Badge>
                  </If>
                </View>
              </If>
              <ExpandableText
                testID='detail-intro'
                text={current().intro || t('detail.synopsis.empty')}
                collapsedLines={4}
              />
              <View
                class='flex-row flex-wrap items-center'
                style={{ gap: space('xs'), paddingTop: space('xs') }}
              >
                <Button
                  variant='default'
                  size='lg'
                  style={{ paddingHorizontal: controlMetrics('lg').iconPaddingHorizontal }}
                  testID='detail-start'
                  ref={(ref) => {
                    startRef = ref;
                  }}
                  disabled={!page.startEpisode()}
                  onPress={() => {
                    const episode = page.startEpisode();
                    if (episode) play(episode, startRef);
                  }}
                  accessibilityLabel={page.startLabel()}
                >
                  <Icon icon={Play} size={controlMetrics('lg').iconSize} />
                  {page.startLabel()}
                </Button>
                <DetailFavoriteButton favorite={page.favorite} appearance='desktop' />
                <If when={page.store.providerSupports(page.current().provider_id, 'account')}>
                  <FollowAction
                    store={page.store}
                    drama={page.browse.summary()
                        && dramaIdentity(page.browse.summary()!)
                          === dramaIdentity(page.seasons.selectedDrama() ?? page.drama())
                      ? page.browse.summary()
                      : undefined}
                    active={page.active() && lifecycle() === 'active'}
                  />
                </If>
              </View>
            </View>
          </View>
        </View>
        <DetailActionFeedback page={page} />
        <If when={page.browse.loading() && !page.episodes().length}>
          <ContentSkeleton
            testID='detail-episodes-loading'
            label={t('detail.episodes.loadingLabel')}
          />
        </If>
        <DetailBrowseFeedback page={page} />
        <View testID='detail-episodes' style={{ gap: space('sm') }}>
          <UiText role='section'>{t('episode.episodes')}</UiText>
          <SeasonPicker
            seasons={page.seasons}
            target='desktop'
            resume={page.store.resume}
            onChange={page.onSeasonChange}
          />
          <DetailSeasonAvailability page={page} />
          <If when={page.episodes().length}>
            <DesktopEpisodeGrid page={page} onSelect={play} />
          </If>
        </View>
        <DetailEmptyEpisodes page={page} />
        <DetailExtrasSection page={page} layout='desktop' />
      </View>
    </Scroll>
  );
}

function DesktopEpisodeGrid(props: {
  page: DetailPageState;
  onSelect: (episode: Parameters<DetailPageState['play']>[0], source?: ViewRef) => void;
}) {
  const page = props.page;
  const episodeGap = () => space('xs');
  const columns = () => {
    const minWidth = controlMetrics('lg').height + space('lg');
    return Math.max(
      1,
      Math.min(8, Math.floor((contentGridWidth() + episodeGap()) / (minWidth + episodeGap()))),
    );
  };
  const episodeWidth = () =>
    Math.floor((contentGridWidth() - (columns() - 1) * episodeGap()) / columns());
  return (
    <>
      <View class='flex-row flex-wrap items-center' style={{ gap: space('sm') }}>
        <EpisodeRange
          value={page.segment()}
          count={page.episodes().length}
          pageSize={page.pageSize}
          onChange={page.setSegment}
        />
        <Button
          variant='ghost'
          size='sm'
          disabled={!page.resume()}
          onPress={page.locateSegment}
          accessibilityLabel={t('episode.locateCurrent')}
        >
          {t('episode.locateCurrent')}
        </Button>
      </View>
      <View class='flex-row flex-wrap' style={{ gap: episodeGap() }}>
        <Each
          of={visibleEpisodes(page.episodes(), page.segment(), page.pageSize)}
          key={episodeIdentity}
        >
          {(episode) => {
            let ref: ViewRef | undefined;
            return (
              <View style={{ width: episodeWidth(), flexShrink: 0 }}>
                <Button
                  variant={episodeMatches(episode(), {
                      provider_id: page.resume()?.drama.provider_id,
                      video_id: page.resume()?.video_id,
                    })
                    ? 'default'
                    : 'secondary'}
                  ref={(node) => {
                    ref = node;
                  }}
                  testID={`episode-${episode().video_id}`}
                  size='lg'
                  disabled={episode().locked}
                  selected={episodeMatches(episode(), {
                    provider_id: page.resume()?.drama.provider_id,
                    video_id: page.resume()?.video_id,
                  })}
                  onPress={() => props.onSelect(episode(), ref)}
                  accessibilityLabel={episodeAccessibilityLabel(episode())}
                >
                  <If when={episode().locked ? Lock : undefined}>
                    <Icon icon={Lock} />
                  </If>
                  {String(episode().index).padStart(2, '0')}
                </Button>
              </View>
            );
          }}
        </Each>
      </View>
    </>
  );
}
