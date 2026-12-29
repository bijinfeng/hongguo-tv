import { fontScale, Scroll, signal, View, windowSize } from 'nsh';
import { t } from 'nsh/i18n';
import { RefreshCw } from 'nsh-icon-lucide';

import {
  mobileCardStyle,
  MobileChoiceChips,
  MobileContinueCard,
  MobileHeroCard,
  MobileIconButton,
  MobilePosterCard,
  MobileSearchPill,
  MobileSectionHeading,
  MobileSectionTabs,
  MobileText,
  Notice,
} from '../../../ui/src/mobile';
import { BrowsePaginationTail } from './LoadMore';
import { browsePagination } from './browse-pagination';
import {
  CatalogFailure,
  ContinueFailure,
  createContinueRail,
  createHomeCatalogSection,
} from './home-state';
import { dramaIdentity } from '../content-identity';
import { dramaTitle } from '../content-labels';
import type { LibraryItem } from '../pages/History';
import { PageScroll } from './PageScroll';
import { isLandscapePhone } from './layout';
import type { Store } from '../store';

export function Home(props: { store: Store }) {
  const section = createHomeCatalogSection(props.store);
  const paging = browsePagination(section.catalog, () => props.store.activePage('home'));
  const rail = createContinueRail(props.store, () => 8);
  let capture: (() => void) | undefined;
  const gridWidth = signal(0);
  const heroWidth = signal(Math.max(200, windowSize().width - 40));
  const heroIndex = signal(0);
  const heroSlides = () => section.items().slice(0, 3);
  const heroCount = (drama: import('../../../core-client/src/index').Drama) =>
    drama.episode_count ? t('home.hero.episodes', { count: drama.episode_count }) : undefined;
  const heroMeta = (drama: import('../../../core-client/src/index').Drama) =>
    drama.tags?.slice(0, 3).join(' · ') || undefined;
  const heroPrimaryLabel = (drama: import('../../../core-client/src/index').Drama) => {
    const resume = props.store.resume(drama);
    return resume?.episode
      ? t('home.hero.continueEpisode', { episode: resume.episode })
      : t('mobile.home.hero.play');
  };
  const columns = () => isLandscapePhone() ? 4 : fontScale() > 1.1 ? 2 : 3;
  const gridGap = () => isLandscapePhone() ? 12 : 10;
  const cardWidth = () => {
    const width = gridWidth();
    if (width <= 0) return columns() === 2 ? '48%' : '31.5%';
    const count = columns();
    return (width - gridGap() * (count - 1)) / count;
  };
  const channels = () => section.catalog.choices('category_dim_theme');
  const channelValue = () =>
    section.catalog.selection().category_dim_theme ?? channels()[0]?.value ?? '';
  const changeChannel = (value: string) => {
    section.catalog.change('category_dim_theme', value);
    props.store.noteFocusIntent();
  };
  const refreshCatalog = () => {
    props.store.noteFocusIntent();
    section.retry();
  };
  const heroRail = (landscapeMode: boolean) => (
    <If when={heroSlides().length > 0}>
      <View
        class='w-full'
        onLayout={({ bounds }) => {
          if (bounds.size.width > 0) heroWidth.set(bounds.size.width);
        }}
      >
        <Scroll
          horizontal
          pagingEnabled
          testID='home-hero-rail'
          class='w-full'
          contentStyle={{ flexDirection: 'row' }}
          onScroll={({ offset }) => {
            const width = heroWidth();
            if (width <= 0) return;
            const index = Math.round(offset.x / width);
            heroIndex.set(Math.max(0, Math.min(heroSlides().length - 1, index)));
          }}
        >
          <Each of={heroSlides()} key={(item) => dramaIdentity(item)}>
            {(item) => {
              const index = () => heroSlides().indexOf(item());
              return (
                <View style={{ width: heroWidth() }}>
                  <MobileHeroCard
                    testID={index() === 0 ? 'home-hero' : `home-hero-${item().series_id}`}
                    title={dramaTitle(item().title)}
                    cover={section.cover(item())}
                    kicker={t('mobile.home.hero.kicker')}
                    count={heroCount(item())}
                    meta={heroMeta(item())}
                    dots={heroSlides().length}
                    activeDot={heroIndex()}
                    primaryLabel={heroPrimaryLabel(item())}
                    detailLabel={t('library.action.viewDetails')}
                    primaryTestID={index() === 0
                      ? 'home-hero-watch'
                      : `home-hero-watch-${item().series_id}`}
                    detailTestID={index() === 0
                      ? 'home-hero-detail'
                      : `home-hero-detail-${item().series_id}`}
                    landscape={landscapeMode}
                    onPrimary={() => props.store.watch(item(), () => {})}
                    onDetail={() => props.store.open(item(), () => {})}
                  />
                </View>
              );
            }}
          </Each>
        </Scroll>
      </View>
    </If>
  );
  const continueCard = (entry: () => LibraryItem, compact: boolean) => {
    const tile = rail.tile(entry);
    const progress = () =>
      tile.known()
        ? Math.min(100, (tile.position() / Math.max(1, tile.duration() ?? 1)) * 100)
        : 0;
    return (
      <MobileContinueCard
        title={tile.title()}
        cover={tile.cover()}
        meta={tile.subtitle()}
        progress={progress()}
        compact={compact}
        onPress={() => tile.resume(() => {})}
        testID={tile.testID()}
        accessibilityLabel={tile.accessibilityLabel()}
      />
    );
  };
  const posterGrid = () => (
    <If when={section.hasPosters()}>
      <View
        testID='home-catalog-grid'
        class='flex-row flex-wrap'
        style={{ columnGap: gridGap(), rowGap: 16 }}
        onLayout={({ bounds }) => {
          gridWidth.set(bounds.size.width);
          capture?.();
        }}
      >
        <Each of={section.items()} key={(item) => dramaIdentity(item)}>
          {(item) => (
            <MobilePosterCard
              title={dramaTitle(item().title)}
              cover={section.cover(item())}
              caption={section.caption(item())}
              width={cardWidth()}
              testID={`home-poster-${item().series_id}`}
              onPress={() => section.open(item(), () => {})}
            />
          )}
        </Each>
      </View>
    </If>
  );
  const paginationTail = () => (
    <BrowsePaginationTail
      paging={paging}
      testID='home-catalog-more'
      focusGuard={props.store.focusGuard}
    />
  );
  const catalogLoading = (landscapeMode: boolean) => (
    <If when={section.blank()}>
      <View
        testID='home-catalog-loading'
        style={[
          mobileCardStyle({ radius: landscapeMode ? 22 : 26 }),
          {
            height: landscapeMode ? 292 : 250,
            alignItems: 'center',
            justifyContent: 'center',
          },
        ]}
      >
        <MobileText role='body' tone='muted'>{t('browse.loading')}</MobileText>
      </View>
    </If>
  );
  const homeSearch = (compact: boolean) => (
    <MobileSearchPill
      quiet
      compact={compact}
      testID='mobile-search'
      placeholder={t('mobile.search.placeholder')}
      onPress={() => props.store.openSearch()}
    />
  );
  const landscapeLayout = () => (
    <>
      {homeSearch(true)}
      {catalogLoading(true)}
      <View class='flex-row' style={{ gap: 14, height: 292 }}>
        <View class='min-w-0' style={{ flex: 1.42 }}>{heroRail(true)}</View>
        <View class='min-w-0' style={{ flex: 1, gap: 6 }}>
          <If when={rail.status() === 'ready'}>
            <View style={{ gap: 6 }} testID='home-continue'>
              <MobileSectionHeading
                title={t('home.continue.title')}
                actionLabel={t('mobile.home.all')}
                onAction={() => {
                  rail.showAll();
                  props.store.restoreFocus();
                }}
              />
              <View style={{ gap: 8 }}>
                <Each
                  of={rail.entries().slice(0, 2)}
                  key={(entry) => dramaIdentity(entry.drama)}
                >
                  {(entry) => continueCard(entry, true)}
                </Each>
              </View>
            </View>
          </If>
          <If when={section.filtersReady() && channels().length > 0}>
            <View style={{ gap: 7 }}>
              <View class='flex-row items-center justify-between'>
                <MobileText role='body' weight='semibold'>{t('mobile.home.channels')}</MobileText>
                <MobileIconButton
                  icon={RefreshCw}
                  label={t('mobile.home.refresh')}
                  variant='plain'
                  size='sm'
                  compact
                  testID='home-refresh'
                  onPress={refreshCatalog}
                />
              </View>
              <MobileChoiceChips
                singleRow
                accessibilityLabel={t('category.dimension.theme')}
                value={channelValue()}
                onChange={changeChannel}
                testID='home-channels'
                options={channels().map((choice) => ({
                  value: choice.value,
                  label: choice.title,
                }))}
              />
            </View>
          </If>
        </View>
      </View>
      <If when={rail.status() === 'failed'}>
        <ContinueFailure rail={rail} />
      </If>
      <If when={section.failed()}>
        <CatalogFailure section={section} />
      </If>
      <If when={section.empty()}>
        <Notice message={section.emptyMessage()} />
      </If>
      {posterGrid()}
      {paginationTail()}
    </>
  );
  const portraitLayout = () => (
    <>
      {homeSearch(false)}
      {catalogLoading(false)}
      {heroRail(false)}
      <If when={rail.status() === 'ready'}>
        <View style={{ gap: 10 }} testID='home-continue'>
          <MobileSectionHeading
            title={t('home.continue.title')}
            actionLabel={t('mobile.home.all')}
            onAction={() => {
              rail.showAll();
              props.store.restoreFocus();
            }}
          />
          <Scroll
            horizontal
            testID='home-continue-rail'
            style={{ marginLeft: -20, marginRight: -20 }}
            contentStyle={{
              flexDirection: 'row',
              gap: 12,
              paddingLeft: 20,
              paddingRight: 20,
              paddingTop: 4,
              paddingBottom: 6,
            }}
          >
            <Each of={rail.entries()} key={(entry) => dramaIdentity(entry.drama)}>
              {(entry) => continueCard(entry, false)}
            </Each>
          </Scroll>
        </View>
      </If>
      <If when={rail.status() === 'failed'}>
        <ContinueFailure rail={rail} />
      </If>
      <If when={section.filtersReady() && channels().length > 0}>
        <View class='flex-row items-center' style={{ gap: 10 }}>
          <View class='flex-1 min-w-0'>
            <MobileSectionTabs
              accessibilityLabel={t('category.dimension.theme')}
              value={channelValue()}
              onChange={changeChannel}
              testID='home-channels'
              items={channels().map((choice) => ({
                value: choice.value,
                label: choice.title,
              }))}
            />
          </View>
          <MobileIconButton
            icon={RefreshCw}
            label={t('mobile.home.refresh')}
            variant='soft'
            size='sm'
            compact
            testID='home-refresh'
            onPress={refreshCatalog}
          />
        </View>
      </If>
      <If when={section.failed()}>
        <CatalogFailure section={section} />
      </If>
      <If when={section.empty()}>
        <Notice message={section.emptyMessage()} />
      </If>
      {posterGrid()}
      {paginationTail()}
    </>
  );
  return (
    <PageScroll
      testID='home-scroll'
      rail
      gap={isLandscapePhone() ? 10 : 22}
      resetKey={section.collection()}
      onScrollSettled={() => capture?.()}
      refreshing={section.catalog.loading() && !!section.catalog.data()}
      onRefresh={section.retry}
    >
      <If when={isLandscapePhone()} else={portraitLayout()}>
        {() => landscapeLayout()}
      </If>
    </PageScroll>
  );
}
