import { Icon } from 'nsh-icon';
import { t } from 'nsh/i18n';
import { ArrowUpRight, Play, Search } from 'nsh-icon-lucide';
import { fontScale, Scroll, View, type ViewRef, windowSize } from 'nsh';
import { dramaTitle } from '../content-labels';
import { Button, Card, CardContent, Select, Skeleton } from 'nsh-ui';
import {
  CardControl,
  CardControls,
  CardRoot,
  ChoiceList,
  controlMetrics,
  Cover,
  focusRingClass,
  MediaProgress,
  Notice,
  posterCoverHeight,
  ProviderFilter,
  radius,
  SkeletonRegion,
  space,
  textLineHeight,
  UiText,
} from '../../../ui/src/desktop';
import { BrowsePaginationTail } from './LoadMore';
import { browsePagination, scrollPagination } from './browse-pagination';
import {
  type ContinueEntry,
  type ContinueRail,
  createContinueRail,
} from '../pages/home/ContinueSection';
import {
  createHomeCatalogSection,
  type HomeCatalogSection,
  homePosterTestIDPrefix,
} from '../pages/home/CatalogSection';
import { createHomeHero, type HomeHero as HomeHeroState } from '../pages/home/HomeHero';
import { DesktopContentColumn } from './ContentColumn';
import { contentGridWidth, posterGap, posterGrid } from './poster-grid';
import { PosterCollection } from './PosterCollection';

import type { BrowsePagination } from './browse-pagination';
import type { Store } from '../store';

/** The copy determines the height above this floor when titles or system text grow. */
function heroFloor() {
  const wide = windowSize().width >= 1200;
  return { minHeight: wide ? 272 : 252, inset: space(wide ? '2xl' : 'xl') };
}

// Keep copy outside the image on hosts that do not render the art mask.
const copyWidth = '53%' as const;
const artClass = 'absolute inset-y-0 right-0 w-[47%]';
const artMask = 'linear-gradient(to right, transparent, black 32%)';

function HeroArt(props: { src: string; title: string }) {
  return (
    <View
      testID='home-hero-art'
      accessibilityElementsHidden
      class={artClass}
      style={{
        pointerEvents: 'none',
        maskImage: artMask,
      }}
    >
      <Cover src={props.src} title={props.title} variant='feature' class='w-full h-full' />
    </View>
  );
}

/**
 * Pending hero: the card, copy column and art panel keep the loaded geometry, so the
 * featured drama lands without a reflow. Same announcement as the grid region.
 */
function HeroSkeleton() {
  const size = () => heroFloor();
  return (
    <SkeletonRegion
      label={t('home.hero.loading')}
      testID='home-hero-pending'
      class='overflow-hidden bg-discovery-art flex-row'
      style={{
        borderRadius: radius('xl'),
        minHeight: size().minHeight,
        flexDirection: 'row',
        alignItems: 'stretch',
      }}
    >
      <View
        class='justify-center'
        style={{
          width: copyWidth,
          paddingTop: space('lg'),
          paddingBottom: space('lg'),
          paddingLeft: size().inset,
          gap: space('sm'),
        }}
      >
        <Skeleton style={{ width: '62%', height: textLineHeight('display') * fontScale() }} />
        <Skeleton style={{ width: 108, height: textLineHeight('meta') * fontScale() }} />
        <Skeleton style={{ width: '82%', height: textLineHeight('meta') * fontScale() * 2 }} />
        <View class='flex-row' style={{ gap: space('sm') }}>
          <Skeleton style={{ width: 155, height: controlMetrics('lg').height }} />
          <Skeleton style={{ width: 112, height: controlMetrics('lg').height }} />
        </View>
      </View>
      <View accessibilityElementsHidden class={artClass} style={{ maskImage: artMask }}>
        <Skeleton class='w-full h-full' style={{ opacity: 0.35 }} />
      </View>
    </SkeletonRegion>
  );
}

/** Featured drama from the home catalog: copy beside the art panel, with the resume-aware primary action. */
function HomeHero(props: { hero: HomeHeroState; onNavigate: () => void }) {
  const hero = props.hero;
  let watchRef: ViewRef | undefined;
  let detailRef: ViewRef | undefined;
  // The intro is body copy, not fine print: the shared meta role sets its size on both hosts.
  const introWidth = () => 440;
  const copyStyle = () => ({
    width: copyWidth,
    paddingTop: space('lg'),
    paddingBottom: space('lg'),
    paddingLeft: heroFloor().inset,
    paddingRight: space('md'),
  });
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
          class='overflow-hidden bg-discovery-art'
          style={{
            borderRadius: radius('xl'),
            position: 'relative',
            flexDirection: 'row',
            alignItems: 'stretch',
            minHeight: heroFloor().minHeight,
          }}
        >
          <View
            class='min-w-0 justify-center'
            style={{ ...copyStyle(), position: 'relative', zIndex: 1 }}
          >
            <View style={{ marginBottom: space('xs') }}>
              {/* The page keeps its greeting heading, so the featured title stays below it. */}
              <UiText role='display' weight='strong' lines={2}>
                {dramaTitle(drama().title)}
              </UiText>
            </View>
            <If when={hero.meta()}>
              <View style={{ marginBottom: space('sm') }}>
                <UiText role='meta'>{hero.meta()}</UiText>
              </View>
            </If>
            <If when={drama().intro}>
              <View style={{ marginBottom: space('md'), maxWidth: introWidth() }}>
                <UiText role='meta' tone='muted' lines={2}>
                  {drama().intro}
                </UiText>
              </View>
            </If>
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
                    // Play is a custom Lucide child, so the built-in icon slot cannot apply its inset.
                    style={{ paddingHorizontal: controlMetrics('lg').iconPaddingHorizontal }}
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
                    style={{ paddingHorizontal: controlMetrics('lg').iconPaddingHorizontal }}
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
          <HeroArt src={hero.cover(drama())} title={dramaTitle(drama().title)} />
        </View>
      )}
    </If>
  );
}

/** Three equal columns: a single entry must not stretch across the column. */
const continueTileWidth = () => Math.max(1, Math.floor((contentGridWidth() - space('md') * 2) / 3));

/** The card itself is the press target: cover, title, episode and progress all answer. */
function ContinueTile(props: { entry: ContinueEntry; onNavigate: () => void }) {
  const entry = props.entry;
  let resumeRef: ViewRef | undefined;
  return (
    <CardControls label={entry.title()} onNavigate={props.onNavigate}>
      <CardRoot
        ref={(ref) => {
          resumeRef = ref;
        }}
        testID={entry.testID()}
        accessibilityLabel={entry.accessibilityLabel()}
        onPress={() =>
          entry.available() ? entry.resume(() => resumeRef?.focus()) : entry.sourceSettings()}
        style={{ padding: 0 }}
        class={`flex-1 min-w-0 rounded-(--radius) bg-surface-subtle hover:bg-surface-hover active:bg-surface-active ${
          focusRingClass(4)
        }`}
      >
        <View class='flex-row items-center' style={{ padding: space('sm'), gap: space('sm') }}>
          <View class='shrink-0' style={{ width: 48 }}>
            <Cover
              src={entry.cover()}
              title={entry.title()}
              height={48 * (4 / 3)}
              variant='compact-poster'
            />
          </View>
          <View class='flex-1 min-w-0' style={{ gap: space('xs') }}>
            <UiText role='body' weight='strong' lines={1}>
              {entry.title()}
            </UiText>
            <UiText role='meta' lines={1}>
              {entry.subtitle()}
            </UiText>
            <If when={entry.known()}>
              <MediaProgress
                position={entry.position()}
                duration={entry.duration()}
                accessibilityLabel={t('home.continue.progress')}
              />
            </If>
          </View>
        </View>
      </CardRoot>
    </CardControls>
  );
}

function ContinueEmpty(props: { rail: ContinueRail; onDiscover: () => void }) {
  return (
    <Card>
      <CardContent>
        <View class='flex-row items-center' style={{ gap: space('md') }}>
          <View
            class='shrink-0 items-center justify-center rounded-full bg-surface-strong'
            style={{ width: 44, height: 44 }}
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
            variant='default'
            size='sm'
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

/** Pending rail: the same card, cover and copy rows as a loaded tile, no motion. */
function ContinueSkeleton() {
  return (
    <SkeletonRegion
      label={t('home.continue.loading')}
      testID='home-continue-pending'
      class='flex-row'
      style={{ gap: space('md') }}
    >
      <Each of={[0, 1, 2]} key={(index: number) => index}>
        {() => (
          <View style={{ width: continueTileWidth() }}>
            <View
              class='flex-row items-center rounded-(--radius) bg-surface-subtle'
              style={{ padding: space('sm'), gap: space('sm') }}
            >
              <Skeleton style={{ width: 48, height: 64 }} />
              <View class='flex-1 min-w-0' style={{ gap: space('xs') }}>
                <View
                  class='justify-center'
                  style={{ height: textLineHeight('content-title') * fontScale() }}
                >
                  <Skeleton style={{ width: '64%', height: 14 }} />
                </View>
                <View
                  class='justify-center'
                  style={{ height: textLineHeight('meta') * fontScale() }}
                >
                  <Skeleton style={{ width: '42%', height: 12 }} />
                </View>
                <Skeleton style={{ width: '100%', height: 2 }} />
              </View>
            </View>
          </View>
        )}
      </Each>
    </SkeletonRegion>
  );
}

/** “继续观看” rail with the library link. */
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

function ContinueSection(props: {
  rail: ContinueRail;
  onNavigate: () => void;
  onRestoreFocus: () => void;
}) {
  const rail = props.rail;
  const showAll = () => {
    rail.showAll();
    props.onRestoreFocus();
  };
  const discover = () => {
    rail.discover();
    props.onRestoreFocus();
  };
  return (
    <View>
      <View
        class='flex-row flex-wrap items-center justify-between'
        style={{ marginBottom: space('md') }}
      >
        <UiText role='section'>{t('home.continue.title')}</UiText>
        <Button
          variant='ghost'
          size='sm'
          onPress={showAll}
          accessibilityLabel={t('home.continue.all')}
          iconEnd='chevron-right'
        >
          {t('home.continue.all')}
        </Button>
      </View>
      <If when={rail.status() === 'ready'}>
        <View class='flex-row items-stretch' style={{ gap: space('md') }}>
          <Each of={rail.entries()} key={(entry) => entry.drama.series_id}>
            {(entry) => {
              const tile = rail.tile(entry);
              return (
                <View style={{ width: continueTileWidth() }}>
                  <ContinueTile entry={tile} onNavigate={props.onNavigate} />
                </View>
              );
            }}
          </Each>
        </View>
      </If>
      <If when={rail.status() === 'pending'}>
        <ContinueSkeleton />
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

/** Filter chips own the query; the shared option row wraps before the grid. */
function CatalogFilters(props: { catalog: HomeCatalogSection['catalog']; onNavigate: () => void }) {
  const catalog = props.catalog;
  const sortChoices = () => catalog.choices('sort');
  return (
    <View style={{ marginBottom: space('lg') }}>
      <View class='flex-row min-w-0 flex-wrap items-center' style={{ gap: space('sm') }}>
        <View class='min-w-0 flex-1'>
          <ChoiceList
            label={t('category.dimension.theme')}
            value={catalog.selection().category_dim_theme}
            items={catalog.choices('category_dim_theme')}
            testID='home-filter-theme'
            onNavigate={props.onNavigate}
            onChange={(value) => catalog.change('category_dim_theme', value)}
          />
        </View>
        <Select
          testID='home-filter-sort'
          value={catalog.selection().sort}
          size='sm'
          align='end'
          onChange={({ value }) => {
            if (value !== null) {
              props.onNavigate();
              catalog.change('sort', value);
            }
          }}
          accessibilityLabel={t('home.catalog.sort')}
          items={sortChoices()
            .map((choice) => ({ value: choice.value, label: choice.title }))
            .map((option) => ({
              value: option.value,
              title: option.label,
              disabled: 'disabled' in option ? !!option.disabled : undefined,
            }))}
        />
      </View>
    </View>
  );
}

/** Filter geometry before the first catalog page arrives; the grid owns the announcement. */
function FilterSkeleton() {
  return (
    <View
      accessibilityElementsHidden
      class='flex-row min-w-0 flex-wrap items-center justify-between'
      style={{ gap: space('sm'), marginBottom: space('lg'), paddingVertical: space('xxs') }}
    >
      <View class='flex-row min-w-0 flex-wrap items-center' style={{ gap: space('xs') }}>
        <Each of={[52, 64, 56, 60]}>
          {(width) => <Skeleton style={{ width: width(), height: controlMetrics('sm').height }} />}
        </Each>
      </View>
      <Skeleton style={{ width: 132, height: controlMetrics('sm').height }} />
    </View>
  );
}

/** Poster cards keep the loaded geometry: cover, one title row and one caption row. */
function PosterSkeleton() {
  const width = () => posterGrid().cardWidth;
  return (
    <SkeletonRegion
      label={t('home.catalog.loading')}
      testID='home-catalog-pending'
      class='flex-row flex-wrap'
      style={{ gap: posterGap() }}
    >
      <Each
        of={Array.from({ length: posterGrid().columns * 3 }, (_, index) => index)}
        key={(index: number) => `poster-${index}`}
      >
        {() => (
          <View accessibilityElementsHidden style={{ width: width(), gap: space('sm') }}>
            <Skeleton style={{ width: width(), height: posterCoverHeight(width()) }} />
            <View style={{ gap: space('xxs') }}>
              <View
                class='justify-center'
                style={{ height: textLineHeight('content-title') * fontScale() }}
              >
                <Skeleton style={{ width: '72%', height: 14 }} />
              </View>
              <View class='justify-center' style={{ height: textLineHeight('meta') * fontScale() }}>
                <Skeleton style={{ width: '42%', height: 12 }} />
              </View>
            </View>
          </View>
        )}
      </Each>
    </SkeletonRegion>
  );
}

/** The settled empty page: no data, no failure, filters stay for recovery. */
function CatalogEmpty(props: { section: HomeCatalogSection }) {
  return (
    <View class='items-start' style={{ gap: space('sm'), paddingVertical: space('lg') }}>
      <UiText role='title'>{t('home.catalog.emptyTitle')}</UiText>
      <UiText role='meta' lines={2}>
        {props.section.emptyMessage()}
      </UiText>
      <Button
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

/** “短剧片库”: filter chips, the page poster grid and the paging action at its end. */
function CatalogSection(props: {
  section: HomeCatalogSection;
  paging: BrowsePagination;
  active: boolean;
  onNavigate: () => void;
  onSource: (restore: () => void) => void;
  focusGuard: () => () => boolean;
  onCapture: (capture: () => void) => void;
}) {
  const section = props.section;
  return (
    <View>
      <View class='flex-row items-center justify-between' style={{ marginBottom: space('md') }}>
        <UiText role='section'>{t('home.catalog.title')}</UiText>
        <If when={section.countLabel()}>
          <UiText role='meta'>{section.countLabel()}</UiText>
        </If>
      </View>
      <If when={section.filtersPending()}>
        <FilterSkeleton />
      </If>
      <If when={section.filtersReady()}>
        <CatalogFilters catalog={section.catalog} onNavigate={props.onNavigate} />
      </If>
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
          active={props.active}
          items={section.items()}
          collection={section.collection()}
          label={t('home.catalog.title')}
          selected=''
          itemTestIDPrefix={homePosterTestIDPrefix}
          onNavigate={props.onNavigate}
          focusGuard={props.focusGuard}
          caption={section.caption}
          onSource={props.onSource}
          onOpen={section.open}
          onCapture={props.onCapture}
        />
      </If>
      <BrowsePaginationTail
        paging={props.paging}
        testID='home-catalog-more'
        focusGuard={props.focusGuard}
      />
    </View>
  );
}

/** Desktop home: the page scroll carries the heading, hero, continue rail and poster grid. */
export function Home(props: { store: Store }) {
  const store = props.store;
  const hero = createHomeHero(store);
  const rail = createContinueRail(store, () => 3);
  const catalog = createHomeCatalogSection(store);
  const paging = browsePagination(store.homeCatalog, () => store.activePage('home'));
  const scroll = scrollPagination(paging);
  let captureCatalog: (() => void) | undefined;
  return (
    <Scroll
      testID='home-scroll'
      class='flex-1 min-h-0'
      contentStyle={{ flexDirection: 'column' }}
      onScroll={scroll.onScroll}
      onScrollEnd={() => {
        scroll.onScrollEnd();
        captureCatalog?.();
      }}
      onLayout={({ bounds }) => scroll.onViewportLayout(bounds.size.height)}
    >
      <DesktopContentColumn onLayout={({ bounds }) => scroll.onContentLayout(bounds.size.height)}>
        <View class='flex-row flex-wrap items-center justify-between' style={{ gap: space('sm') }}>
          <UiText role='page'>{t('nav.discover')}</UiText>
          <ProviderFilter
            value={store.homeCatalog.provider()}
            items={store.pageProviderOptions('home')}
            onChange={(value) => store.setPageProvider('home', value)}
            testID='home-provider'
            showSingle
            onSource={store.rememberSource}
            onNavigate={store.noteFocusIntent}
          />
        </View>
        <HomeHero hero={hero} onNavigate={store.noteFocusIntent} />
        <ContinueSection
          rail={rail}
          onNavigate={store.noteFocusIntent}
          onRestoreFocus={store.restoreFocus}
        />
        <CatalogSection
          section={catalog}
          paging={paging}
          active={store.activePage('home')}
          onNavigate={store.noteFocusIntent}
          onSource={store.rememberSource}
          focusGuard={store.focusGuard}
          onCapture={(capture) => {
            captureCatalog = capture;
          }}
        />
      </DesktopContentColumn>
    </Scroll>
  );
}
