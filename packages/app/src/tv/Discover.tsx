import { Icon } from 'nsh-icon';
import { t } from 'nsh/i18n';
import { CalendarDays, ChevronRight } from 'nsh-icon-lucide';
import { signal, Text, View, type ViewRef } from 'nsh';
import { Button, Skeleton } from 'nsh-ui';
import {
  ChoiceList,
  compactPosterWidth,
  controlMetrics,
  LabeledChoiceList,
  Notice,
  posterCoverHeight,
  ProviderFilter,
  SidePanel,
  SkeletonRegion,
  space,
  textLineHeight,
  textSize,
  tvFocusClass,
  tvSpace,
  UiText,
} from '../../../ui/src/tv';
import { createDiscoverPage, DiscoverResults } from '../pages/Discover';
import { PosterPage } from './PosterPage';
import { BrowsePaginationTail } from './LoadMore';
import { bindBrowsePagination } from './browse-pagination';
import { tvColumns } from './layout';

import type { CategoryDimension } from '../category';
import type { Store } from '../store';

function TvFilters(props: { store: Store; page: ReturnType<typeof createDiscoverPage> }) {
  const category = props.page.category;
  const themesOpen = signal(false);
  const themeRefs = new Map<string, ViewRef>();
  let themeTrigger: ViewRef | undefined;
  const returnToTheme = () => {
    if (props.store.activePage('discover')) themeTrigger?.focus();
  };
  const themeTitle = () =>
    category.choices('category_dim_theme')
      .find((item) => item.value === category.selection().category_dim_theme)?.title
      ?? t('category.filter.all');
  const filterGroup = (key: CategoryDimension, label: string) => (
    <LabeledChoiceList
      compactLabel
      title={label}
      label={label}
      testID={`filter-${key}`}
      onSource={props.store.categorySource}
      onNavigate={props.store.noteFocusIntent}
      value={category.selection()[key]}
      items={category.choices(key)}
      onChange={(value) => {
        props.store.noteFocusIntent();
        category.change(key, value);
      }}
    />
  );
  return (
    <View
      testID='category-tv-filters'
      class='rounded-xl bg-surface-subtle'
      style={{ gap: tvSpace('control'), padding: tvSpace('heading') }}
    >
      <View class='flex-row items-center' style={{ gap: tvSpace('page') }}>
        <View class='flex-1 min-w-0'>{filterGroup('genre', t('category.dimension.genre'))}</View>
        <Button
          testID='discover-calendar'
          class={tvFocusClass()}
          style={{ width: '28%' }}
          variant='outline'
          onPress={() => props.store.navigate('calendar')}
          accessibilityLabel={t('nav.newReleases')}
        >
          <Icon icon={CalendarDays} size={controlMetrics('md').iconSize} />
          {t('nav.newReleases')}
        </Button>
      </View>
      <View class='flex-row items-center' style={{ gap: tvSpace('page') }}>
        <View class='flex-1 min-w-0'>{filterGroup('sort', t('category.dimension.sort'))}</View>
        <Button
          testID='discover-theme-trigger'
          class={`justify-between ${tvFocusClass()}`}
          style={{ width: '28%' }}
          variant='outline'
          expanded={themesOpen()}
          hasPopup
          accessibilityLabel={`${t('category.dimension.theme')} · ${themeTitle()}`}
          ref={(ref) => {
            themeTrigger = ref;
          }}
          onFocus={() => props.store.categorySource(returnToTheme)}
          onPress={() => {
            props.store.noteFocusIntent();
            themesOpen.set(true);
          }}
        >
          <Text class='flex-1 min-w-0' style={{ numberOfLines: 1 }}>
            {`${t('category.dimension.theme')} · ${themeTitle()}`}
          </Text>
          <Icon icon={ChevronRight} size={controlMetrics('md').iconSize} />
        </Button>
      </View>
      <View class='absolute'>
        <SidePanel
          open={themesOpen()}
          title={t('category.dimension.theme')}
          testID='discover-theme-panel'
          onOpenChange={({ open }) => themesOpen.set(open)}
          initialFocus={() => themeRefs.get(category.selection().category_dim_theme)?.focus()}
          returnFocus={returnToTheme}
        >
          <ChoiceList
            label={t('category.dimension.theme')}
            testID='filter-category_dim_theme'
            value={category.selection().category_dim_theme}
            items={category.choices('category_dim_theme')}
            onOptionRef={(value, ref) => themeRefs.set(value, ref)}
            onNavigate={props.store.noteFocusIntent}
            onChange={(value) => {
              props.store.noteFocusIntent();
              category.change('category_dim_theme', value);
              props.store.categorySource(returnToTheme);
              themesOpen.set(false);
            }}
          />
        </SidePanel>
      </View>
    </View>
  );
}

/** TV owns remote-first filters, live feedback and bounded shelf chrome. */
export function Discover(props: { store: Store }) {
  const page = createDiscoverPage(props.store);
  const paging = bindBrowsePagination(page.paging);
  const category = page.category;
  const clearFilters = () => {
    if (!props.store.activePage('discover')) return;
    props.store.noteFocusIntent();
    const valid = props.store.focusGuard();
    page.clearFilters();
    if (valid() && props.store.activePage('discover')) props.store.focusPrimary();
  };
  const tvGridWidth = signal(0);
  const tvCount = () => tvColumns('collection', tvGridWidth());
  const tvCardWidth = () =>
    compactPosterWidth(Math.max(0, (tvGridWidth() - space('md') * (tvCount() - 1)) / tvCount()));
  const header = () => (
    <View style={{ gap: space('md') }}>
      <ProviderFilter
        value={category.provider()}
        items={props.store.pageProviderOptions('discover')}
        onChange={(value) => props.store.setPageProvider('discover', value)}
        testID='discover-provider'
        showSingle
        onSource={props.store.categorySource}
        onNavigate={props.store.noteFocusIntent}
      />
      <TvFilters store={props.store} page={page} />
      <If when={category.stale()}>
        <Text
          class='text-muted-foreground'
          android={{ accessibilityLiveRegion: 'polite' }}
          style={{
            fontSize: textSize('meta'),
            lineHeight: textLineHeight('meta'),
            alignSelf: 'center',
          }}
        >
          {page.staleMessage()}
        </Text>
      </If>
      <If when={page.pending()}>
        <View onLayout={({ bounds }) => tvGridWidth.set(bounds.size.width)}>
          <SkeletonRegion
            label={t('browse.loading')}
            testID='category-pending'
            class='flex-row'
            style={{ gap: space('md'), paddingVertical: space('xs') }}
          >
            <Each of={Array.from({ length: tvCount() }, (_, index) => index)}>
              {() => (
                <View accessibilityElementsHidden class='flex-1' style={{ gap: space('sm') }}>
                  <Skeleton
                    style={{ width: tvCardWidth(), height: posterCoverHeight(tvCardWidth()) }}
                  />
                  <Skeleton style={{ width: '70%', height: textLineHeight('content-title') }} />
                  <Skeleton style={{ width: '40%', height: textLineHeight('meta') }} />
                </View>
              )}
            </Each>
          </SkeletonRegion>
        </View>
      </If>
      <If when={page.empty()}>
        <View class='items-start gap-4'>
          <UiText role='body'>
            {category.data()?.has_more ? page.emptyTitle() : t('browse.emptyHint')}
          </UiText>
          <If when={page.hasFilters()}>
            <Button
              testID='category-clear'
              class={tvFocusClass()}
              variant='ghost'
              onPress={clearFilters}
              accessibilityLabel={t('browse.clearFilters')}
            >
              {t('browse.clearFilters')}
            </Button>
          </If>
        </View>
      </If>
      <If when={category.error() && (!category.data() || category.stale())}>
        <Notice error message={category.error()} retry={category.retry} />
      </If>
    </View>
  );
  const footer = () => (
    <BrowsePaginationTail
      paging={paging}
      testID='category-more'
      focusGuard={props.store.focusGuard}
    />
  );
  return (
    <DiscoverResults
      store={props.store}
      page={page}
      header={header}
      footer={footer}
      pageView={(collection) => (
        <PosterPage {...collection} tvFrame={{ gap: tvSpace('page') }} pagination={paging} />
      )}
    />
  );
}
