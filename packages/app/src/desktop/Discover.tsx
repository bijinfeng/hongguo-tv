import { t } from 'nsh/i18n';
import { Button, Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from 'nsh-ui';
import { FilterChoices, Notice, ProviderFilter, space, UiText } from '../../../ui/src/desktop';
import { Icon } from 'nsh-icon';
import { View } from 'nsh';
import { createDiscoverPage, discoverDimensions, DiscoverResults } from '../pages/Discover';
import { POSTER_PAGE_ROW_GAP, PosterPage } from './PosterPage';
import { PosterGridSkeleton } from './PosterGridSkeleton';
import { BrowsePaginationTail } from './LoadMore';
import { bindBrowsePagination, scrollPagination } from './browse-pagination';

import type { Store } from '../store';
import { SearchX } from 'nsh-icon-lucide';

function DesktopFilters(props: { store: Store; page: ReturnType<typeof createDiscoverPage> }) {
  const category = props.page.category;
  return (
    <View
      testID='category-filters'
      class='rounded-xl bg-surface-subtle'
      style={{ paddingHorizontal: space('md'), paddingVertical: space('xs') }}
    >
      <Each of={discoverDimensions} key={(dimension) => dimension.key}>
        {(dimension) => (
          <FilterChoices
            compactLabel
            onSource={props.store.categorySource}
            onNavigate={props.store.noteFocusIntent}
            label={dimension().label}
            active={props.store.activePage('discover')}
            testID={`filter-${dimension().key}`}
            value={category.selection()[dimension().key]}
            items={category.choices(dimension().key)}
            onChange={(value) => {
              props.store.noteFocusIntent();
              category.change(dimension().key, value);
            }}
          />
        )}
      </Each>
    </View>
  );
}

/** Desktop discovery keeps filters and the full result grid in one parent page scroll. */
export function Discover(props: { store: Store }) {
  const page = createDiscoverPage(props.store);
  const paging = bindBrowsePagination(page.paging);
  const scroll = scrollPagination(paging);
  const category = page.category;
  const clearFilters = () => {
    if (!props.store.activePage('discover')) return;
    props.store.noteFocusIntent();
    const valid = props.store.focusGuard();
    page.clearFilters();
    if (valid() && props.store.activePage('discover')) props.store.focusPrimary();
  };
  const header = () => (
    <View style={{ gap: space('md') }}>
      <View class='flex-row flex-wrap items-center justify-between' style={{ gap: space('xs') }}>
        <UiText role='page'>{t('nav.browse')}</UiText>
        <View class='flex-row flex-wrap items-center' style={{ gap: space('sm') }}>
          <ProviderFilter
            value={category.provider()}
            items={props.store.pageProviderOptions('discover')}
            onChange={(value) => props.store.setPageProvider('discover', value)}
            testID='discover-provider'
            showSingle
            onSource={props.store.categorySource}
            onNavigate={props.store.noteFocusIntent}
          />
          <If when={category.stale()}>
            <UiText role='meta' tone='muted'>
              {page.staleMessage()}
            </UiText>
          </If>
        </View>
      </View>
      <DesktopFilters store={props.store} page={page} />
      <If when={page.pending()}>
        <PosterGridSkeleton
          label={t('browse.loading')}
          testID='category-pending'
          rowGap={POSTER_PAGE_ROW_GAP}
        />
      </If>
      <If when={page.empty()}>
        <Empty testID='category-empty'>
          <EmptyHeader>
            <EmptyMedia variant='icon'>
              <Icon icon={SearchX} />
            </EmptyMedia>
            <EmptyTitle>{page.emptyTitle()}</EmptyTitle>
          </EmptyHeader>
          <If when={page.hasFilters()}>
            <EmptyContent>
              <Button
                variant='outline'
                testID='category-clear'
                onPress={clearFilters}
                accessibilityLabel={t('browse.clearFilters')}
              >
                {t('browse.clearFilters')}
              </Button>
            </EmptyContent>
          </If>
        </Empty>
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
        <PosterPage
          {...collection}
          frame={{ top: space('lg'), gap: space('md') }}
          scrollPagination={scroll}
        />
      )}
    />
  );
}
