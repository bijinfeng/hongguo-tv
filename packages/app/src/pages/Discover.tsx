import { Icon } from 'nsh-icon';
import { Skeleton } from '@hongguo/ui';
import {
  Button,
  Empty,
  FilterChoices,
  LabeledChoiceList,
  Notice,
  SkeletonRegion,
  UiText,
  space,
  textLineHeight,
  textSize,
} from '@hongguo/ui';
import { Scroll, Text, View, cleanup, effect, platform, type ViewRef } from 'nsh';
import { LoadMore } from '../LoadMore';
import { POSTER_PAGE_ROW_GAP, PosterPage } from './PosterPage';
import { PosterGridSkeleton } from '../shell/PosterGridSkeleton';
import { CalendarDays, SearchX } from 'nsh-icon-lucide';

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
  let more: ViewRef | undefined;
  const moreSource = () =>
    props.store.categorySource(() => {
      if (category.data()?.has_more) more?.focus();
      else props.store.focusPrimary();
    });
  const terminalFocus = () => {
    if (props.store.activePage('discover') && !category.data()?.has_more && !category.error())
      props.store.focusPrimary();
  };
  let moreFrame = 0;
  let moreIntent: { key: string; owns: () => boolean } | undefined;
  effect(() => {
    // A pending append takes the button's focus; once the page lands, the intent set on the press
    // decides whether the reader keeps paging or is done with this filter.
    if (category.loading()) return;
    const intent = moreIntent;
    moreIntent = undefined;
    if (!intent) return;
    cancelAnimationFrame(moreFrame);
    moreFrame = requestAnimationFrame(() => {
      if (!props.store.activePage('discover') || intent.key !== category.key() || !intent.owns())
        return;
      if (category.data()?.has_more) more?.focus();
      else props.store.focusPrimary();
    });
  });
  cleanup(() => cancelAnimationFrame(moreFrame));
  /** One press, one cursor: the same filter appends its next page or retries the failed one. */
  const page = (load: () => void) => {
    moreSource();
    moreIntent = { key: category.key(), owns: props.store.focusGuard() };
    load();
  };
  const append = () => page(() => category.loadMore());
  const retryMore = () => page(() => category.retry());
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
  const TV_FILTER_LINE = 52;
  const filterGroup = (keys: CategoryDimension[]) => (
    <Each of={keys} key={(key) => key}>
      {(key) => {
        const dimension = dimensions.find((item) => item.key === key())!;
        return (
          <LabeledChoiceList
            title={dimension.label}
            onSource={props.store.categorySource}
            onNavigate={props.store.noteFocusIntent}
            label={dimension.label}
            testID={`filter-${dimension.key}`}
            value={category.selection()[dimension.key]}
            items={category.choices(dimension.key)}
            onChange={(value) => {
              props.store.noteFocusIntent();
              category.change(dimension.key, value);
            }}
          />
        );
      }}
    </Each>
  );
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
      {/*
        The grid below runs edge to edge of the content column: `PosterCollection` cancels its own
        6-unit inset with a -6 margin, so the filter block takes the same negative margin and the
        two share one left edge.

        Three equal thirds, so a filter sits above every poster column. The theme column is the one
        that can outgrow its third; it scrolls in place rather than widening over its neighbours.
      */}
      <View
        class="flex-row items-start"
        style={{ gap: space('md'), marginHorizontal: -RING_RESERVE }}
      >
        <View class="flex-1 min-w-0">{filterGroup(['genre'])}</View>
        <View class="flex-1 min-w-0">{filterGroup(['sort'])}</View>
        <View class="flex-1 min-w-0">
          <Scroll
            testID="discover-theme-filters"
            style={{ height: TV_FILTER_LINE, flexGrow: 0 }}
            contentStyle={{ padding: RING_RESERVE }}
          >
            {filterGroup(['category_dim_theme'])}
          </Scroll>
        </View>
      </View>
    </If>
  );
  const header = () => (
    <View style={{ gap: desktop ? space('md') : 14 }}>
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
      <If when={props.layout === 'tv'}>
        <View class="flex-row items-center justify-end">
          <Button
            testID="discover-calendar"

            variant="ghost"
            onPress={() => props.store.navigate('calendar')}
            accessibilityLabel="新剧"
          >
            <Icon icon={CalendarDays} />
            {'新剧'}
          </Button>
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
        <SkeletonRegion
          label="正在找剧"
          testID="category-pending"
          class="flex-row flex-wrap"
          style={{ gap: space('sm') }}
        >
          <Each of={[0, 1, 2, 3, 4, 5, 6, 7]}>
            {() => (
              <View
                accessibilityElementsHidden
                class="flex-1"
                style={{ minWidth: 150, maxWidth: '23%', gap: space('sm') }}
              >
                <Skeleton style={{ width: '100%', height: 200 }} />
                <Skeleton style={{ width: '70%', height: 14 }} />
                <Skeleton style={{ width: '40%', height: 12 }} />
              </View>
            )}
          </Each>
        </SkeletonRegion>
      </If>
      <If when={!desktop && empty()}>
        <View class="items-start gap-4">
          <UiText role="body">
            {category.data()?.has_more ? emptyTitle() : '没有找到相关短剧，试试其他筛选。'}
          </UiText>
          <If when={hasFilters()}>
            <Button
              testID="category-clear"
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
        <Empty
          testID="category-empty"
          icon={SearchX}
          title={emptyTitle()}
          action={
            hasFilters()
              ? { label: '清除筛选', testID: 'category-clear', onPress: clearFilters }
              : undefined
          }
        />
      </If>
    </>
  );
  const footer = () => (
    // Paging belongs to the page that owns the cursor: while a new filter is pending or has
    // failed, this button would merge old-filter cards into the new answer.
    <If when={category.data()?.has_more && !category.stale()}>
      <LoadMore
        testID="category-more"
        inlineError={desktop}
        buttonRef={(ref) => {
          more = ref;
        }}
        onFocus={moreSource}
        pending={category.loading()}
        error={category.error()}
        onLoadMore={append}
        onRetry={retryMore}
        onFocusedRemoval={platform.os === 'macos' ? terminalFocus : undefined}
      />
    </If>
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
      tvFrame={{ gap: space('md') }}
      caption={(drama) => (drama.episode_count ? `${drama.episode_count} 集` : undefined)}
      onOpen={(drama, restore) => {
        category.selected.set(drama.series_id);
        props.store.open(drama, restore);
      }}
      header={desktop ? beforeGrid : header}
      footer={footer}
    />
  );
}
