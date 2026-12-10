import { Icon } from 'nsh-icon';
import { Skeleton } from '@hongguo/ui';
import {
  Button,
  controlMetrics,
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  FilterChoices,
  LabeledChoiceList,
  Notice,
  SkeletonRegion,
  UiText,
  space,
  textLineHeight,
  textSize,
  tvFocusClass,
} from '@hongguo/ui';
import { Scroll, Text, View, fontScale, platform, signal } from 'nsh';
import { BrowsePaginationTail } from '../LoadMore';
import { browsePagination, scrollPagination } from '../browse-pagination';
import { POSTER_PAGE_ROW_GAP, PosterPage } from './PosterPage';
import { PosterGridSkeleton } from '../shell/PosterGridSkeleton';
import { CalendarDays, SearchX } from 'nsh-icon-lucide';
import { tvColumns } from '../shell/tv-layout';

import type { Store } from '../store';
import type { CategoryDimension } from '../category';

const dimensions: { key: CategoryDimension; label: string }[] = [
  { key: 'genre', label: '类型' },
  { key: 'category_dim_theme', label: '题材' },
  { key: 'sort', label: '排序' },
];

/**
 * Room for an option's focus outline: 2 units wide at a 4-unit offset.
 */
const RING_RESERVE = 6;

export function Discover(props: { store: Store; layout: 'desktop' | 'tv' }) {
  const category = props.store.category;
  const desktop = props.layout === 'desktop';
  const tvGridWidth = signal(0);
  const tvCount = () => tvColumns('collection', tvGridWidth());
  const tvCardWidth = () =>
    Math.min(132, Math.max(0, (tvGridWidth() - space('md') * (tvCount() - 1)) / tvCount()));
  const hasFilters = () => Object.values(category.selection()).some(Boolean);
  const clearFilters = () => {
    props.store.noteFocusIntent();
    category.clear();
    props.store.focusPrimary();
  };
  const pending = () => category.loading() && !category.data();
  const empty = () => category.data() && !category.data()!.items.length && !category.loading();
  const emptyTitle = () =>
    category.data()?.has_more ? '本页暂无内容，可以继续浏览' : '没有找到相关短剧';
  const staleMessage = () =>
    category.error() ? '筛选未生效，仍是上一次的结果' : '正在套用新筛选…';
  const paging = browsePagination(category, () => props.store.activePage('discover'));
  const scroll = desktop ? scrollPagination(paging) : undefined;
  /**
   * One labelled row per dimension on both targets. The name column stays after a choice, so a
   * reader who comes back to the page still knows what each row changes, and a remote chooses in
   * one press instead of opening a list it must then walk.
   *
   * TV gives each dimension an equal third of the width instead of the width its own words need.
   * The remote scores candidates by squared distance, so a short chip row loses to the header from
   * every poster column past its right edge — Up from the fifth or sixth column reached 我的 rather
   * than the filters. Three equal columns put a filter above every poster column, so Up means one
   * thing across the row. Three stacked full-width rows were the alternative and they cost 156 of
   * the 540-point canvas, leaving the six-column grid less than a poster's own height.
   *
   * A service theme row can still run to 128 options; that column scrolls inside its own ceiling
   * instead of pushing the grid off the page.
   */
  const filterGroup = (key: CategoryDimension, label: string) => (
    <LabeledChoiceList
      target="tv"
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
  const topicVisibleRows = () => (fontScale() >= 1.75 ? 3 : fontScale() >= 1.25 ? 2 : 1);
  const filterRows = () => (
    <If
      when={props.layout === 'tv'}
      else={
        <View
          testID="category-filters"
          class="rounded-xl bg-muted/50"
          style={{ paddingHorizontal: space('md'), paddingVertical: space('xs') }}
        >
          <Each of={dimensions} key={(dimension) => dimension.key}>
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
      }
    >
      <View
        testID="category-tv-filters"
        class="flex-row items-start rounded-xl bg-muted/50"
        style={{ gap: space('sm'), paddingHorizontal: space('md'), paddingVertical: space('xs') }}
      >
        <View class="flex-1 min-w-0">{filterGroup('genre', '类型')}</View>
        <View class="flex-1 min-w-0">{filterGroup('sort', '排序')}</View>
        <View class="flex-1 min-w-0">
          <Scroll
            testID="discover-theme-filters"
            style={{
              height:
                controlMetrics('sm').height * topicVisibleRows() +
                RING_RESERVE * 2 +
                space('xs') * (topicVisibleRows() - 1),
              flexGrow: 0,
            }}
            contentStyle={{ paddingHorizontal: RING_RESERVE }}
          >
            {filterGroup('category_dim_theme', '题材')}
          </Scroll>
        </View>
        <View class="shrink-0" style={{ paddingTop: RING_RESERVE }}>
          <Button
            testID="discover-calendar"
            class={tvFocusClass()}
            size="sm"
            variant="outline"
            onPress={() => props.store.navigate('calendar')}
            accessibilityLabel="新剧"
          >
            <Icon icon={CalendarDays} size={controlMetrics('sm').iconSize} />
            {'新剧'}
          </Button>
        </View>
      </View>
    </If>
  );
  const header = () => (
    <View style={{ gap: space('md') }}>
      {/* TV names the destination in the header bar and lights it up there; repeating the word
          as a 22-point heading under it cost 43 points of a 540-point canvas and said the same
          thing twice on one screen. The reference clients do not do it either: 飞牛's library puts
          the path inside its nav row and starts the grid, and 小电视's channel page opens on the
          channel strip. Desktop keeps its heading: the sidebar lights the destination and a
          1660-wide column needs a name at its top. */}
      <If when={desktop}>
        <View class="flex-row flex-wrap items-center justify-between" style={{ gap: space('xs') }}>
          <UiText role="page">找剧</UiText>
          <If when={category.stale()}>
            <UiText role="meta" tone="muted">
              {staleMessage()}
            </UiText>
          </If>
        </View>
      </If>
      {filterRows()}
      {/* Stated beside the filters that caused it, so the kept grid never shifts down a row.
          A live region announces the swap on TV and screen readers. */}
      <If when={!desktop && category.stale()}>
        <Text
          class="text-muted-foreground"
          android={{ accessibilityLiveRegion: 'polite' }}
          style={{
            fontSize: textSize('meta'),
            lineHeight: textLineHeight('meta'),
            alignSelf: 'center',
          }}
        >
          {staleMessage()}
        </Text>
      </If>
      <If when={!desktop && pending()}>
        <View onLayout={({ bounds }) => tvGridWidth.set(bounds.size.width)}>
          <SkeletonRegion
            label="正在找剧"
            testID="category-pending"
            class="flex-row"
            style={{ gap: space('md'), paddingVertical: space('xs') }}
          >
            <Each of={Array.from({ length: tvCount() }, (_, index) => index)}>
              {() => (
                <View accessibilityElementsHidden class="flex-1" style={{ gap: space('sm') }}>
                  <Skeleton style={{ width: tvCardWidth(), height: tvCardWidth() * 1.35 }} />
                  <Skeleton style={{ width: '70%', height: textLineHeight('content-title') }} />
                  <Skeleton style={{ width: '40%', height: textLineHeight('meta') }} />
                </View>
              )}
            </Each>
          </SkeletonRegion>
        </View>
      </If>
      <If when={!desktop && empty()}>
        <View class="items-start gap-4">
          <UiText role="body">
            {category.data()?.has_more ? emptyTitle() : '没有找到相关短剧，试试其他筛选。'}
          </UiText>
          <If when={hasFilters()}>
            <Button
              testID="category-clear"
              class={tvFocusClass()}
              variant="ghost"

              onPress={clearFilters}
              accessibilityLabel="清除筛选"
            >
              {'清除筛选'}
            </Button>
          </If>
        </View>
      </If>
      {/* A first load and a failed filter change own this notice and its retry. A continuation
          keeps the grid and states its failure next to the action that retries the same cursor. */}
      <If when={category.error() && (!category.data() || category.stale())}>
        <Notice error message={category.error()} retry={category.retry} />
      </If>
    </View>
  );
  const beforeGrid = () => (
    <>
      {header()}
      <If when={pending()}>
        <PosterGridSkeleton
          label="正在找剧"
          testID="category-pending"
          rowGap={POSTER_PAGE_ROW_GAP}
        />
      </If>
      <If when={empty()}>
        <Empty testID="category-empty">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Icon icon={SearchX} />
            </EmptyMedia>
            <EmptyTitle>{emptyTitle()}</EmptyTitle>
          </EmptyHeader>
          <If when={hasFilters()}>
            <EmptyContent>
              <Button
                variant="outline"
                testID="category-clear"
                onPress={clearFilters}
                accessibilityLabel="清除筛选"
              >
                {'清除筛选'}
              </Button>
            </EmptyContent>
          </If>
        </Empty>
      </If>
    </>
  );
  const footer = () => (
    <BrowsePaginationTail
      paging={paging}
      testID="category-more"
      tv={!desktop}
      focusGuard={props.store.focusGuard}
    />
  );
  return (
    <PosterPage
      target={props.layout}
      onEmptyFocus={props.store.focusPrimary}
      active={props.store.activePage('discover')}
      testID="category-results"
      collection={category.key()}
      label="分类短剧"
      items={category.data()?.items ?? []}
      selected={category.selected()}
      onNavigate={props.store.noteFocusIntent}
      onSource={props.store.categorySource}
      focusGuard={props.store.focusGuard}
      frame={{ top: space('lg'), gap: space('md') }}
      // The top is the shared TV page inset; only the lane gap is this page's own.
      tvFrame={{ gap: space('md'), inset: platform.os === 'web' ? space('xs') : undefined }}
      caption={(drama) => (drama.episode_count ? `${drama.episode_count} 集` : undefined)}
      onOpen={(drama, restore) => {
        category.selected.set(drama.series_id);
        props.store.open(drama, restore);
      }}
      header={desktop ? beforeGrid : header}
      footer={footer}
      scrollPagination={scroll}
      pagination={paging}
    />
  );
}
