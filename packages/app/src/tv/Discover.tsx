import { Icon } from 'nsh-icon';
import { CalendarDays } from 'nsh-icon-lucide';
import { Scroll, Text, View, fontScale, platform, signal } from 'nsh';
import { Button, Skeleton } from 'nsh-longbridge';
import {
  compactPosterWidth,
  controlMetrics,
  LabeledChoiceList,
  Notice,
  posterCoverHeight,
  ProviderFilter,
  SkeletonRegion,
  UiText,
  space,
  textLineHeight,
  textSize,
  tvFocusClass,
} from '@hongguo/ui';
import { DiscoverResults, createDiscoverPage } from '../pages/Discover';
import { PosterPage } from './PosterPage';
import { BrowsePaginationTail } from '../LoadMore';
import { tvColumns } from '../shell/tv-layout';

import type { CategoryDimension } from '../category';
import type { Store } from '../store';

const RING_RESERVE = 6;

function TvFilters(props: { store: Store; page: ReturnType<typeof createDiscoverPage> }) {
  const category = props.page.category;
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
  return (
    <View
      testID="category-tv-filters"
      class="flex-row items-start rounded-xl bg-surface-subtle"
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
  );
}

/** TV owns the three-column filters, live feedback and bounded shelf chrome. */
export function Discover(props: { store: Store }) {
  const page = createDiscoverPage(props.store);
  const category = page.category;
  const tvGridWidth = signal(0);
  const tvCount = () => tvColumns('collection', tvGridWidth());
  const tvCardWidth = () =>
    compactPosterWidth(Math.max(0, (tvGridWidth() - space('md') * (tvCount() - 1)) / tvCount()));
  const header = () => (
    <View style={{ gap: space('md') }}>
      <ProviderFilter
        target="tv"
        value={category.provider()}
        items={props.store.pageProviderOptions('discover')}
        onChange={(value) => props.store.setPageProvider('discover', value)}
        testID="discover-provider"
        onSource={props.store.categorySource}
        onNavigate={props.store.noteFocusIntent}
      />
      <TvFilters store={props.store} page={page} />
      <If when={category.stale()}>
        <Text
          class="text-muted-foreground"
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
            label="正在找剧"
            testID="category-pending"
            class="flex-row"
            style={{ gap: space('md'), paddingVertical: space('xs') }}
          >
            <Each of={Array.from({ length: tvCount() }, (_, index) => index)}>
              {() => (
                <View accessibilityElementsHidden class="flex-1" style={{ gap: space('sm') }}>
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
        <View class="items-start gap-4">
          <UiText role="body">
            {category.data()?.has_more ? page.emptyTitle() : '没有找到相关短剧，试试其他筛选。'}
          </UiText>
          <If when={page.hasFilters()}>
            <Button
              testID="category-clear"
              class={tvFocusClass()}
              variant="ghost"
              onPress={page.clearFilters}
              accessibilityLabel="清除筛选"
            >
              {'清除筛选'}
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
      paging={page.paging}
      testID="category-more"
      tv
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
          tvFrame={{ gap: space('md'), inset: platform.os === 'web' ? space('xs') : undefined }}
          pagination={page.paging}
        />
      )}
    />
  );
}
