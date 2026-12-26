import { Scroll, signal, View, windowSize } from 'nsh';
import { t } from 'nsh/i18n';
import { RefreshCw } from 'nsh-icon-lucide';
import { Notice } from '../../../ui/src/index';
import {
  MobileBrand,
  MobileContinueCard,
  MobileHeroCard,
  MobileIconButton,
  MobilePosterCard,
  MobileSearchPill,
  MobileSectionHeading,
  MobileSectionTabs,
} from '../../../ui/src/mobile';
import { BrowsePaginationTail } from '../LoadMore';
import { browsePagination } from '../browse-pagination';
import { CatalogFailure, createHomeCatalogSection } from '../pages/home/CatalogSection';
import { ContinueFailure, createContinueRail } from '../pages/home/ContinueSection';
import { dramaIdentity } from '../content-identity';
import { dramaTitle } from '../content-labels';
import { PageScroll } from './PageScroll';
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
  const cardWidth = () => {
    const width = gridWidth();
    return width > 0 ? (width - 20) / 3 : '31.5%' as const;
  };
  const channels = () => section.catalog.choices('category_dim_theme');
  const channelValue = () =>
    section.catalog.selection().category_dim_theme ?? channels()[0]?.value ?? '';
  return (
    <PageScroll
      testID='home-scroll'
      resetKey={section.collection()}
      onScrollSettled={() => capture?.()}
      refreshing={section.catalog.loading() && !!section.catalog.data()}
      onRefresh={section.retry}
    >
      <MobileBrand name={t('mobile.brand')} />
      <MobileSearchPill
        testID='mobile-search'
        placeholder={t('mobile.search.placeholder')}
        onPress={() => props.store.navigate('search')}
      />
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
      <If when={rail.status() === 'ready'}>
        <View style={{ gap: 10 }} testID='home-continue'>
          <MobileSectionHeading
            title={t('home.continue.title')}
            actionLabel={t('mobile.home.all')}
            onAction={rail.showAll}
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
              {(entry) => {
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
                    onPress={() => tile.resume(() => {})}
                    testID={tile.testID()}
                    accessibilityLabel={tile.accessibilityLabel()}
                  />
                );
              }}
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
              onChange={(value) => {
                section.catalog.change('category_dim_theme', value);
                props.store.noteFocusIntent();
              }}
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
            testID='home-refresh'
            onPress={() => {
              props.store.noteFocusIntent();
              section.retry();
            }}
          />
        </View>
      </If>
      <If when={section.failed()}>
        <CatalogFailure section={section} />
      </If>
      <If when={section.empty()}>
        <Notice message={section.emptyMessage()} />
      </If>
      <If when={section.hasPosters()}>
        <View
          testID='home-catalog-grid'
          class='flex-row flex-wrap'
          style={{ columnGap: 10, rowGap: 16 }}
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
      <BrowsePaginationTail
        paging={paging}
        testID='home-catalog-more'
        focusGuard={props.store.focusGuard}
      />
    </PageScroll>
  );
}
