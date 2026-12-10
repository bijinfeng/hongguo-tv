import {
  View,
  cleanup,
  effect,
  fontScale,
  platform,
  signal,
  type JSX,
  type ScrollRef,
  type ViewRef,
} from 'nsh';
import {
  Button,
  ContentArrival,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Notice,
  UiText,
  controlMetrics,
  space,
  tvFocusClass,
  type ProductTarget,
} from '@hongguo/ui';
import { Icon } from 'nsh-icon';
import { BrowsePaginationTail } from '../LoadMore';
import { browsePagination, scrollPagination } from '../browse-pagination';
import { RankingsPending, RankingsList } from './rankings/RankingsList';
import { RankingsToolbar, RankingsToolbarSkeleton } from './rankings/RankingsToolbar';
import { PageScroll, TV_TOP } from '../shell/PageScroll';
import { ListOrdered } from 'nsh-icon-lucide';

import type { Drama } from '@hongguo/core-client';

import type { RankingsController } from '../rankings';

export type RankingsProps = {
  rankings: RankingsController;
  target: ProductTarget;
  active: boolean;
  onOpen: (drama: Drama, restore: () => void) => void;
  onActor: (id: string, title: string, restore: () => void) => void;
  onSource: (restore: () => void) => void;
  onNavigate: () => void;
  focusGuard: () => () => boolean;
  onPrimary: (ref: ViewRef) => void;
};

function OfficialRankings(props: RankingsProps) {
  const tv = props.target === 'tv';
  const availableHeight = signal(0);
  /** Collapsed by default: three rows cover the ranking, its sub-ranking and the first panel. */
  const filtersExpanded = signal(false);
  const selectorHeights = signal<Record<string, number>>({});
  // The ranking, its sub-ranking and its first filter stay visible before disclosure.
  const COLLAPSED_GROUPS = 3;
  const canExpand = () =>
    props.rankings
      .groups()
      .slice(COLLAPSED_GROUPS)
      .some((group) => group.options.length > 1);
  const filterGap = () => space('xxs');
  const rowHeight = () =>
    Math.max(
      controlMetrics('sm').height,
      ...props.rankings.groups().map((group) => selectorHeights()[group.id] ?? 0),
    ) + (props.target === 'tv' ? 4 : 8);
  const measureSelector = (id: string, height: number) => {
    const prior = selectorHeights();
    if (prior[id] === height) return;
    selectorHeights.set(
      Object.fromEntries(
        props.rankings
          .groups()
          .map((group) => [group.id, group.id === id ? height : (prior[group.id] ?? 0)]),
      ),
    );
  };
  /**
   * Keep overflowing filter groups in a bounded scroller even when every group has one
   * option and the disclosure is absent. Use whole measured rows when they fit the budget.
   */
  const filterHeight = () => {
    if (tv) return 0;
    const groups = props.rankings.groups();
    const shown = !filtersExpanded() && canExpand() ? groups.slice(0, COLLAPSED_GROUPS) : groups;
    const limit = 300;
    const budget = Math.min(limit, Math.floor((availableHeight() || limit) * 0.42));
    if (budget <= 0) return 0;
    const gap = filterGap();
    const padding = space('xs') * 2;
    let used = padding;
    for (const group of shown) {
      const measured = selectorHeights()[group.id] ?? 0;
      if (!measured) continue;
      const next = used === padding ? used + measured : used + gap + measured;
      if (next > budget) return used === padding ? budget : used;
      used = next;
    }
    return 0;
  };
  /**
   * Choices the reader made in the groups the collapsed view hides. The service marks a default
   * in every group it sends, so counting any selected value would report the server's own
   * defaults as the reader's choices; only an explicit selection counts.
   */
  const hiddenChoiceCount = () => {
    if (filtersExpanded()) return 0;
    return props.rankings
      .groups()
      .slice(COLLAPSED_GROUPS)
      .filter(
        (group) =>
          group.options.length > 1 &&
          group.value !== undefined &&
          group.value !== '' &&
          group.value !== group.options.find((option) => option.selected)?.id,
      ).length;
  };
  const selectedRank = () => {
    const root = props.rankings.groups().find((group) => group.dimension === 'rank');
    // An empty string is a legal upstream option ID, so only an absent value means "no choice".
    if (root?.value === undefined) return undefined;
    return root.options.find((option) => option.id === root.value);
  };
  /**
   * The heading names the ranking itself. Upstream calls its default root option "全部", which
   * says nothing as a page title, so that label is skipped and the concrete sub-ranking the root
   * narrows to is used instead — both are service labels, never invented names.
   */
  const rankLabel = () => {
    const root = selectedRank();
    if (!root) return '排行榜';
    const generic = ['全部', '总榜', '综合'].includes(root.label.trim());
    if (!generic) return root.label;
    const sub = props.rankings
      .groups()
      .find((group) => group.dimension === 'rank_sub' && group.value !== undefined);
    const chosen = sub?.options.find((option) => option.id === sub.value);
    return chosen?.label ?? '排行榜';
  };
  const unknown = () => !props.rankings.data() && !props.rankings.error();
  const paging = browsePagination(props.rankings, () => props.active);
  // Desktop scrolls the whole page, so its paging follows the page gesture rather than a list.
  const scroll = tv ? undefined : scrollPagination(paging);
  // A board change can leave the page's measured height unchanged, so the page layout never
  // re-reports it; re-check whether the new answer fills the viewport.
  let previousData = props.rankings.data();
  let checkFrame = 0;
  effect(() => {
    const data = props.rankings.data();
    if (data === previousData) return;
    previousData = data;
    cancelAnimationFrame(checkFrame);
    checkFrame = requestAnimationFrame(() => scroll?.check());
  });
  let primary: ViewRef | undefined;
  let page: ScrollRef | undefined;
  let capture: (() => void) | undefined;
  let disposed = false;
  let previousBoard = props.rankings.key();
  const primaryRef = (ref: ViewRef) => {
    primary = ref;
    props.onPrimary(ref);
  };
  const focusPrimary = () => {
    if (props.active && !disposed) primary?.focus();
  };
  effect(() => {
    const board = props.rankings.key();
    if (board === previousBoard) return;
    previousBoard = board;
    // A different board starts at its top. Desktop scrolls the page; TV's own lane resets in
    // RankingsList.
    if (!tv) page?.scrollTo({ y: 0, animated: false });
  });
  cleanup(() => {
    disposed = true;
    cancelAnimationFrame(checkFrame);
  });
  /** One press, one cursor: the same board switches to the other ranking and returns focus. */
  const switchBoard = () => {
    props.onNavigate();
    focusPrimary();
  };
  const staleMessage = () =>
    props.rankings.error() ? '榜单未切换，仍是上一次的结果' : '正在切换榜单…';
  const toolbar = () => (
    <If
      when={props.rankings.groups().length > 0}
      else={
        <If when={unknown()}>
          <RankingsToolbarSkeleton target={props.target} rowHeight={rowHeight()} />
        </If>
      }
    >
      <RankingsToolbar
        groups={props.rankings.groups()}
        collection={props.rankings.key()}
        target={props.target}
        active={props.active}
        height={filterHeight()}
        rowHeight={rowHeight()}
        gap={filterGap()}
        visible={COLLAPSED_GROUPS}
        canExpand={canExpand()}
        expanded={filtersExpanded()}
        hiddenChoices={hiddenChoiceCount()}
        onExpandedChange={(expanded) => filtersExpanded.set(expanded)}
        onChange={(group, value) => {
          // A different ranking brings an unrelated group set, so it starts collapsed again;
          // choosing an option inside an open group leaves that group open.
          const root =
            props.rankings.groups().find((candidate) => candidate.id === group)?.dimension ===
            'rank';
          if (root) filtersExpanded.set(false);
          props.rankings.change(group, value);
        }}
        onSource={props.onSource}
        onNavigate={props.onNavigate}
        onPrimary={primaryRef}
        onMeasureRow={measureSelector}
      />
    </If>
  );
  const state = () => (
    <>
      <If when={props.rankings.loading() && !props.rankings.data() && !props.rankings.error()}>
        <RankingsPending target={props.target} />
      </If>
      {/* A kept board answers the previous selection; say so, but never by adding a row that
      shifts the list under the reader's focus. */}
      <If when={tv && props.rankings.stale()}>
        <UiText role="meta" tone="muted">
          {staleMessage()}
        </UiText>
      </If>
      <If when={props.rankings.error() && !props.rankings.data()}>
        <Notice error message={props.rankings.error()} retry={props.rankings.retry} />
      </If>
      <If when={props.rankings.error() && !!props.rankings.data() && props.rankings.stale()}>
        <Notice error message={props.rankings.error()} retry={props.rankings.retry} />
      </If>
      <If when={props.rankings.data() && !props.rankings.data()!.items.length}>
        <If
          when={tv}
          else={
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Icon icon={ListOrdered} />
                </EmptyMedia>
                <EmptyTitle>这个榜单暂时没有内容</EmptyTitle>
                <If when={!!props.rankings.data()?.has_more}>
                  <EmptyDescription>本页暂无内容，可以继续浏览。</EmptyDescription>
                </If>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  variant="outline"
                  testID="ranking-empty-switch"
                  onPress={switchBoard}
                  accessibilityLabel="换个榜单"
                >
                  {'换个榜单'}
                </Button>
              </EmptyContent>
            </Empty>
          }
        >
          <View
            class="items-start rounded-xl bg-muted/50"
            style={{ gap: space('sm'), padding: space('md') }}
          >
            <UiText role="title">这个榜单暂时没有内容</UiText>
            <UiText role="meta" tone="muted" lines={2}>
              {props.rankings.data()?.has_more
                ? '本页暂无内容，可以继续浏览。'
                : '该榜单当前没有可展示的条目，换个榜单或稍后再看。'}
            </UiText>
            <Button
              class={tvFocusClass()}
              variant="ghost"
              testID="ranking-empty-switch"
              onPress={switchBoard}
              accessibilityLabel="换个榜单"
            >
              {'换个榜单'}
            </Button>
          </View>
        </If>
      </If>
    </>
  );
  const results = (footer: JSX.Element) => (
    <If when={props.rankings.data()}>
      <ContentArrival class={tv ? 'flex-1 min-h-0' : 'w-full'}>
        <RankingsList
          rankings={props.rankings}
          target={props.target}
          active={props.active}
          viewport={tv ? 'own' : 'parent'}
          onCapture={(captureScroll) => {
            capture = captureScroll;
          }}
          onOpen={props.onOpen}
          onActor={props.onActor}
          onSource={props.onSource}
          onNavigate={props.onNavigate}
          focusGuard={props.focusGuard}
          pagination={tv ? paging : undefined}
          footer={footer}
        />
      </ContentArrival>
    </If>
  );
  const tail = (
    <BrowsePaginationTail
      paging={paging}
      testID="ranking-more"
      tv={tv}
      focusGuard={props.focusGuard}
    />
  );
  if (!tv)
    return (
      <PageScroll
        target={props.target}
        testID="rankings-page"
        top={space('lg')}
        bottom={space('2xl')}
        gap={space('sm')}
        onViewportLayout={(height) => availableHeight.set(height)}
        // Only a settled gesture costs a layout read; the page owns the scroll.
        onScrollSettled={() => capture?.()}
        pagination={scroll}
        scrollRef={(ref) => {
          page = ref;
        }}
      >
        <View class="flex-row flex-wrap items-center justify-between" style={{ gap: space('xs') }}>
          <UiText role="page">{rankLabel()}</UiText>
          <If when={props.rankings.stale()}>
            <UiText role="meta" tone="muted">
              {staleMessage()}
            </UiText>
          </If>
        </View>
        {toolbar()}
        {state()}
        {results(tail)}
      </PageScroll>
    );
  return (
    <View
      testID="rankings-page"
      onLayout={({ bounds }) => availableHeight.set(bounds.size.height)}
      class="flex-1 min-h-0"
      style={{ gap: space('xs') }}
    >
      <View class="flex-1 min-h-0 flex-row" style={{ gap: space('md') }}>
        <View class="min-h-0" style={{ width: fontScale() >= 1.75 ? 184 : 144, flexShrink: 0 }}>
          {toolbar()}
        </View>
        <View class="flex-1 min-h-0" style={{ gap: 12 }}>
          {state()}
          {results(tail)}
        </View>
      </View>
    </View>
  );
}

export function Rankings(props: RankingsProps) {
  return (
    <View
      class="flex-1 min-h-0"
      style={
        props.target === 'tv'
          ? // SafeFrame owns the TV content insets; the page top is the shared one.
            {
              paddingTop: TV_TOP,
              paddingHorizontal: platform.os === 'web' ? space('xs') : undefined,
              gap: space('sm'),
            }
          : undefined
      }
    >
      <OfficialRankings {...props} />
    </View>
  );
}
