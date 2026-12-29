import { Icon } from 'nsh-icon';
import { t } from 'nsh/i18n';
import { ArrowUpRight, Play, Search } from 'nsh-icon-lucide';
import { fontScale, Scroll, signal, Text, token, View, type ViewRef, windowSize } from 'nsh';
import { Button, Card, CardContent, Skeleton } from 'nsh-ui';
import { dramaTitle } from '../content-labels';
import {
  CardControl,
  CardControls,
  ContinueCard,
  ContinueCardSkeleton,
  controlMetrics,
  Cover,
  Notice,
  posterCoverHeight,
  ProviderFilter,
  radius,
  safeFrameInsets,
  SkeletonRegion,
  space,
  textLineHeight,
  textSize,
  textWeight,
  tvFocusClass,
  tvSpace,
  UiText,
} from '../../../ui/src/tv';
import { BrowsePaginationTail } from './LoadMore';
import { browsePagination } from './browse-pagination';
// TV's own scrolling lane; the target collection state supplies identity, anchors and focus recovery.
import { PosterCollection } from './PosterCollection';
import { createHomeHero, type HomeHero as HomeHeroState } from '../pages/home/HomeHero';
import {
  type ContinueEntry,
  type ContinueRail,
  type ContinueRailSource,
  createContinueRail,
} from '../pages/home/ContinueSection';
import {
  createHomeCatalogSection,
  type HomeCatalogSection,
  homePosterTestIDPrefix,
} from '../pages/home/CatalogSection';
import { TvContentColumn } from './ContentColumn';
import { tvColumns, tvInsets } from './layout';

import type { BrowsePagination } from './browse-pagination';
import type { CollectionProps } from './collection-state';
import type { Store } from '../store';

const tvCoverWidth = 96;
const tvCoverHeight = 128;
const tvHeroStyle = () => ({
  padding: tvSpace('page'),
  gap: space('lg'),
  minHeight: tvCoverHeight + tvSpace('page') * 2,
});
const showTvCover = () => fontScale() < 1.25;

/** The shelf's cards divide the safe frame between the page insets. */
function cardWidth(columns: number) {
  const insets = tvInsets();
  const available = windowSize().width - insets.left - insets.right;
  return Math.max(1, Math.floor((available - (columns - 1) * 16) / columns));
}

/**
 * Pending hero: the card and copy column keep the loaded geometry, so the featured drama lands
 * without a reflow. Same announcement as the grid region.
 */
function HeroSkeleton() {
  return (
    <SkeletonRegion
      label={t('home.hero.loading')}
      testID='home-hero-pending'
      class='bg-surface-subtle'
      style={{
        borderRadius: radius('xl'),
        ...tvHeroStyle(),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <View class='justify-center' style={{ flex: 1, minWidth: 0 }}>
        <View style={{ gap: space('sm') }}>
          <Skeleton style={{ width: '62%', height: textLineHeight('display') * fontScale() }} />
          <Skeleton style={{ width: 108, height: textLineHeight('meta') * fontScale() }} />
          <View class='flex-row' style={{ gap: space('sm') }}>
            <Skeleton style={{ width: 132, height: controlMetrics('lg').height }} />
            <Skeleton style={{ width: 104, height: controlMetrics('lg').height }} />
          </View>
        </View>
      </View>
      <If when={showTvCover()}>
        <Skeleton class='shrink-0' style={{ width: tvCoverWidth, height: tvCoverHeight }} />
      </If>
    </SkeletonRegion>
  );
}

/** Featured drama from the home catalog: a compact recommendation with its cover beside the copy. */
function HomeHero(props: { hero: HomeHeroState; onNavigate: () => void }) {
  const hero = props.hero;
  let watchRef: ViewRef | undefined;
  let detailRef: ViewRef | undefined;
  return (
    <If
      when={hero.featured()}
      else={
        <If when={hero.unresolved()}>
          <HeroSkeleton />
        </If>
      }
    >
      {(drama) => (
        <View
          testID='home-hero'
          class='bg-surface-subtle'
          style={{
            borderRadius: radius('xl'),
            position: 'relative',
            flexDirection: 'row',
            alignItems: 'center',
            ...tvHeroStyle(),
          }}
        >
          <View class='min-w-0 justify-center' style={{ flex: 1, position: 'relative', zIndex: 1 }}>
            <View
              class='flex-row items-center'
              style={{ gap: space('xxs'), marginBottom: space('xxs') }}
            >
              <View
                class='rounded-full'
                style={{ width: 6, height: 6, backgroundColor: token('brand') }}
              />
              <Text
                style={{
                  fontSize: textSize('meta'),
                  lineHeight: textLineHeight('meta'),
                  fontWeight: textWeight('meta'),
                  color: token('brand'),
                }}
              >
                {t('home.hero.today')}
              </Text>
            </View>
            <View style={{ marginBottom: space('xs') }}>
              {/* The TV draft marks this title h1. */}
              <UiText role='display' lines={2} accessibilityLevel={1}>
                {dramaTitle(drama().title)}
              </UiText>
            </View>
            <If when={hero.meta()}>
              <View style={{ marginBottom: space('xs') }}>
                <UiText role='meta'>{hero.meta()}</UiText>
              </View>
            </If>
            <If when={drama().intro}>
              <View style={{ marginBottom: space('sm') }}>
                <UiText role='body' tone='muted' lines={1}>
                  {drama().intro}
                </UiText>
              </View>
            </If>
            {/* Keep the TV recommendation compact so its actions stay in the first viewport. */}
            <CardControls
              label={t('home.hero.actions')}
              onNavigate={props.onNavigate}
              gap={space('sm')}
              class='flex-wrap'
            >
              <CardControl
                enabled={() => true}
                render={(control) => (
                  <Button
                    variant='default'
                    size='lg'
                    class={tvFocusClass('primary')}
                    testID='home-hero-watch'
                    onPress={() => hero.watch(drama(), () => watchRef?.focus())}
                    accessibilityLabel={hero.watchLabel()}
                    ref={(controlNode) => {
                      control.ref(controlNode);
                      watchRef = controlNode;
                    }}
                    onFocus={() => {
                      control.onFocus();
                    }}
                    onBlur={() => {
                      control.onBlur();
                    }}
                  >
                    <Icon icon={Play} size={controlMetrics('lg').iconSize} />
                    {hero.watchLabel()}
                  </Button>
                )}
              />
              <CardControl
                enabled={() => true}
                render={(control) => (
                  <Button
                    variant='ghost'
                    size='lg'
                    class={tvFocusClass()}
                    testID='home-hero-detail'
                    onPress={() => hero.open(drama(), () => detailRef?.focus())}
                    accessibilityLabel={t('home.hero.detail')}
                    ref={(controlNode) => {
                      control.ref(controlNode);
                      detailRef = controlNode;
                    }}
                    onFocus={() => {
                      control.onFocus();
                    }}
                    onBlur={() => {
                      control.onBlur();
                    }}
                  >
                    <Icon icon={ArrowUpRight} size={controlMetrics('lg').iconSize} />
                    {t('home.hero.detail')}
                  </Button>
                )}
              />
            </CardControls>
          </View>
          <If when={showTvCover()}>
            <View accessibilityElementsHidden class='shrink-0' style={{ width: tvCoverWidth }}>
              <Cover
                src={hero.cover(drama())}
                title={dramaTitle(drama().title)}
                height={tvCoverHeight}
                variant='compact-poster'
              />
            </View>
          </If>
        </View>
      )}
    </If>
  );
}

/** Draft rail card: a stacked cover and copy with a separate detail destination. */
function ContinueTile(props: { entry: ContinueEntry; width: number }) {
  const entry = props.entry;
  let resumeRef: ViewRef | undefined;
  let detailRef: ViewRef | undefined;
  return (
    <View style={{ width: props.width }}>
      <ContinueCard
        density='compact'
        testID={entry.testID()}
        title={entry.title()}
        image={entry.cover()}
        subtitle={entry.subtitle()}
        position={entry.position()}
        duration={entry.duration()}
        label={t('home.continue.title')}
        accessibilityLabel={entry.accessibilityLabel()}
        onPress={() =>
          entry.available() ? entry.resume(() => resumeRef?.focus()) : entry.sourceSettings()}
        onDetail={() => entry.detail(() => detailRef?.focus())}
        buttonRef={(ref) => {
          resumeRef = ref;
        }}
        detailButtonRef={(ref) => {
          detailRef = ref;
        }}
      />
    </View>
  );
}

function ContinueEmpty(props: { rail: ContinueRail; onDiscover: () => void }) {
  return (
    <Card>
      <CardContent>
        <View class='flex-row items-center' style={{ gap: space('md') }}>
          <View
            class='shrink-0 items-center justify-center rounded-full bg-surface-strong'
            style={{ width: 32, height: 32 }}
          >
            <Icon icon={Search} class='text-foreground' />
          </View>
          <View class='min-w-0 flex-1' style={{ gap: space('xxs') }}>
            <UiText role='title'>{t('home.continue.emptyTitle')}</UiText>
            <UiText role='body' tone='muted' lines={2}>
              {t('home.continue.emptyBody')}
            </UiText>
          </View>
          <Button
            class={tvFocusClass('primary')}
            variant='default'
            size='md'
            testID='home-continue-discover'
            onPress={props.onDiscover}
            accessibilityLabel={t('home.continue.discover')}
            icon='search'
          >
            {t('home.continue.discover')}
          </Button>
        </View>
      </CardContent>
    </Card>
  );
}

/** Pending rail: one skeleton card per column the laid-out width fits. */
function ContinueSkeleton(props: { width: number; count: number }) {
  const count = () => props.count;
  return (
    <SkeletonRegion
      label={t('home.continue.loading')}
      testID='home-continue-pending'
      class='flex-row'
      style={{ gap: space('md') }}
    >
      <Each
        of={Array.from({ length: count() }, (_, index) => index)}
        key={(index: number) => index}
      >
        {() => (
          <View
            style={{
              width: Math.max(1, (props.width - (count() - 1) * 16) / count()),
            }}
          >
            <ContinueCardSkeleton />
          </View>
        )}
      </Each>
    </SkeletonRegion>
  );
}

function ContinueFailure(props: { rail: ContinueRail }) {
  return (
    <Notice
      title={t('home.continue.failedTitle')}
      message={props.rail.failure()}
      error
      retry={props.rail.retry}
      testID='home-continue-retry'
    />
  );
}

/**
 * “继续观看” rail from the home draft. Mine reuses it without the library link; its columns
 * follow the width it is actually laid out at, never the panel's resolution.
 */
export function ContinueSection(props: {
  store: ContinueRailSource & Pick<Store, 'restoreFocus'>;
  showAll?: boolean;
  testID?: string;
  columns?: (width: number) => number;
}) {
  const width = signal(0);
  const count = () =>
    props.columns?.(width()) ?? Math.max(
      1,
      Math.min(2, Math.floor((width() + space('md')) / (320 * fontScale() + space('md')))),
    );
  const rail = createContinueRail(props.store, count);
  const showAll = () => {
    rail.showAll();
    props.store.restoreFocus();
  };
  const discover = () => {
    rail.discover();
    props.store.restoreFocus();
  };
  return (
    <View
      testID={props.testID ?? 'home-continue-section'}
      onLayout={({ bounds }) => {
        if (bounds.size.width > 0) width.set(bounds.size.width);
      }}
    >
      <View
        class='flex-row flex-wrap items-center justify-between'
        style={{ marginBottom: tvSpace('heading') }}
      >
        <UiText role='section'>{t('home.continue.title')}</UiText>
        <If when={props.showAll !== false}>
          <Button
            class={tvFocusClass()}
            variant='ghost'
            size='sm'
            onPress={showAll}
            accessibilityLabel={t('home.continue.all')}
            iconEnd='chevron-right'
          >
            {t('home.continue.all')}
          </Button>
        </If>
      </View>
      <If when={rail.status() === 'ready'}>
        <View class='flex-row items-stretch' style={{ gap: space('md') }}>
          <Each of={rail.entries()} key={(entry) => entry.drama.series_id}>
            {(entry) => {
              const tile = rail.tile(entry);
              return <ContinueTile entry={tile} width={(width() - (count() - 1) * 16) / count()} />;
            }}
          </Each>
        </View>
      </If>
      <If when={rail.status() === 'pending'}>
        <ContinueSkeleton width={width()} count={count()} />
      </If>
      <If when={rail.status() === 'failed'}>
        <ContinueFailure rail={rail} />
      </If>
      <If when={rail.status() === 'empty'}>
        <ContinueEmpty rail={rail} onDiscover={discover} />
      </If>
    </View>
  );
}

/** Poster cards keep the loaded geometry: cover, one title row and one caption row. */
function PosterSkeleton() {
  const columns = () => tvColumns('collection');
  const width = () => cardWidth(columns());
  return (
    <SkeletonRegion
      label={t('home.catalog.loading')}
      testID='home-catalog-pending'
      class='flex-row flex-wrap'
      style={{ gap: space('md') }}
    >
      <Each
        of={Array.from({ length: columns() }, (_, index) => index)}
        key={(index: number) => `poster-${index}`}
      >
        {() => (
          <View accessibilityElementsHidden style={{ width: width(), gap: space('xs') }}>
            <Skeleton style={{ width: width(), height: posterCoverHeight(width()) }} />
            <View style={{ gap: space('xxs') }}>
              <View
                class='justify-center'
                style={{ height: textLineHeight('content-title') * fontScale() }}
              >
                <Skeleton style={{ width: '72%', height: 9 }} />
              </View>
              <View class='justify-center' style={{ height: textLineHeight('meta') * fontScale() }}>
                <Skeleton style={{ width: '42%', height: 8 }} />
              </View>
            </View>
          </View>
        )}
      </Each>
    </SkeletonRegion>
  );
}

/** The settled empty page: no data, no failure. */
function CatalogEmpty(props: { section: HomeCatalogSection }) {
  return (
    <View class='items-start' style={{ gap: space('sm'), paddingVertical: space('sm') }}>
      <UiText role='title'>{t('home.catalog.emptyTitle')}</UiText>
      <UiText role='meta' lines={2}>
        {props.section.emptyMessage()}
      </UiText>
      <Button
        class={tvFocusClass()}
        variant='ghost'
        testID='home-catalog-reset'
        onPress={props.section.reset}
        accessibilityLabel={t('home.catalog.reset')}
      >
        {t('home.catalog.reset')}
      </Button>
    </View>
  );
}

function CatalogFailure(props: { section: HomeCatalogSection }) {
  return (
    <Notice
      title={t('home.catalog.failedTitle')}
      message={props.section.failure()}
      error
      retry={props.section.retry}
      testID='home-catalog-retry'
    />
  );
}

/** “今晚，想看什么”: a vertical grid of loaded recommendations inside the page scroll. */
function CatalogSection(
  props:
    & { section: HomeCatalogSection; paging: BrowsePagination }
    & Pick<
      CollectionProps,
      'active' | 'onEmptyFocus' | 'onNavigate' | 'focusGuard' | 'onSource' | 'onCapture'
    >,
) {
  const section = props.section;
  return (
    <View testID='home-catalog-section'>
      <View
        testID='home-catalog-heading'
        class='flex-row items-baseline'
        style={{ gap: space('sm'), marginBottom: tvSpace('heading') }}
      >
        <UiText role='section'>{t('home.catalog.tvTitle')}</UiText>
        <If when={section.countLabel()}>
          <UiText role='meta'>{section.countLabel()}</UiText>
        </If>
      </View>
      <If when={section.blank()}>
        <PosterSkeleton />
      </If>
      <If when={section.failed()}>
        <CatalogFailure section={section} />
      </If>
      <If when={section.empty()}>
        <CatalogEmpty section={section} />
      </If>
      <If when={section.hasPosters()}>
        <PosterCollection
          onEmptyFocus={props.onEmptyFocus}
          layout='page'
          pagination={props.paging}
          footer={() => (
            <BrowsePaginationTail
              paging={props.paging}
              testID='home-catalog-more'
              focusGuard={props.focusGuard}
            />
          )}
          active={props.active}
          testID='home-catalog-shelf'
          itemTestIDPrefix={homePosterTestIDPrefix}
          items={section.items()}
          collection={section.collection()}
          label={t('home.catalog.tvCollection')}
          selected=''
          caption={section.caption}
          onNavigate={props.onNavigate}
          focusGuard={props.focusGuard}
          onSource={props.onSource}
          onCapture={props.onCapture}
          onOpen={section.open}
        />
      </If>
      <If when={section.empty()}>
        <BrowsePaginationTail
          paging={props.paging}
          testID='home-catalog-more'
          focusGuard={props.focusGuard}
        />
      </If>
    </View>
  );
}

/** TV home starts at the hero; the header already names the destination. */
export function Home(props: { store: Store }) {
  const store = props.store;
  const hero = createHomeHero(store);
  const catalog = createHomeCatalogSection(store);
  const active = () => store.activePage('home');
  const paging = browsePagination(store.homeCatalog, active);
  // The catalog is laid out inside this page's scroll, so the page reports when that scroll
  // settles; the collection then records the reading position for the way back from a detail.
  let captureCatalog: (() => void) | undefined;
  return (
    <Scroll
      testID='home-scroll'
      class='flex-1 min-h-0'
      onScrollEnd={() => captureCatalog?.()}
      scrollbar={{
        mode: 'always',
        vertical: {
          class: 'absolute inset-y-0 right-0 w-2',
          thumbClass: 'rounded-full bg-muted-foreground',
        },
      }}
      contentStyle={{
        flexDirection: 'column',
        paddingLeft: safeFrameInsets().left,
        paddingRight: safeFrameInsets().right,
        paddingBottom: safeFrameInsets().bottom,
      }}
    >
      <TvContentColumn testID='home-content'>
        <ProviderFilter
          value={store.homeCatalog.provider()}
          items={store.pageProviderOptions('home')}
          onChange={(value) => store.setPageProvider('home', value)}
          testID='home-provider'
          showSingle
          onSource={store.rememberSource}
          onNavigate={store.noteFocusIntent}
        />
        <HomeHero hero={hero} onNavigate={store.noteFocusIntent} />
        <ContinueSection store={store} />
        <CatalogSection
          section={catalog}
          paging={paging}
          active={active()}
          onEmptyFocus={store.focusPrimary}
          onNavigate={store.noteFocusIntent}
          focusGuard={store.focusGuard}
          onSource={store.rememberSource}
          onCapture={(capture) => {
            captureCatalog = capture;
          }}
        />
      </TvContentColumn>
    </Scroll>
  );
}
