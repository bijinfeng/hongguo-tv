import { Tabs, TabsList, TabsTrigger } from '@hongguo/ui';
import {
  View,
  cleanup,
  effect,
  fontScale,
  platform,
  signal,
  untracked,
  type JSX,
  type ViewRef,
} from 'nsh';
import {
  Button,
  ChoiceList,
  ContentArrival,
  Empty,
  Notice,
  UiText,
  controlMetrics,
  space,
  tvFocusClass,
  type ProductTarget,
} from '@hongguo/ui';
import { BrowsePaginationTail, LoadMore } from '../LoadMore';
import { browsePagination } from '../browse-pagination';
import { Radar, type RadarProps } from './Radar';
import { RankingsPending, RankingsList } from './rankings/RankingsList';
import { RankingsToolbar, RankingsToolbarSkeleton } from './rankings/RankingsToolbar';
import { desktopContentFrame } from '../shell/ContentColumn';
import { TV_TOP } from '../shell/PageScroll';
import { ListOrdered } from 'nsh-icon-lucide';

import type { Drama } from '@hongguo/core-client';

import type { RankingsController } from '../rankings';
import type { RadarController } from '../radar';

export type RankingsProps = {
  rankings: RankingsController;
  radar?: RadarController;
  view?: 'official' | 'radar';
  onView?: (view: 'official' | 'radar') => void;
  target: ProductTarget;
  active: boolean;
  onOpen: (drama: Drama, restore: () => void) => void;
  onActor: (id: string, title: string, restore: () => void) => void;
  onSource: (restore: () => void) => void;
  onNavigate: () => void;
  focusGuard: () => () => boolean;
  onPrimary: (ref: ViewRef) => void;
  radarRenderer?: (props: RadarProps) => JSX.Element;
};

type OfficialProps = Omit<RankingsProps, 'radar' | 'view' | 'onView'>;

function OfficialRankings(props: OfficialProps) {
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
  let primary: ViewRef | undefined;
  let more: ViewRef | undefined;
  let disposed = false;
  let moreFrame = 0;
  let moreIntent: { key: string; owns: () => boolean } | undefined;
  const primaryRef = (ref: ViewRef) => {
    primary = ref;
    props.onPrimary(ref);
  };
  const focusPrimary = () => {
    if (props.active && !disposed) primary?.focus();
  };
  effect(() => {
    if (props.rankings.loading()) return;
    const intent = moreIntent;
    moreIntent = undefined;
    if (!intent) return;
    cancelAnimationFrame(moreFrame);
    moreFrame = requestAnimationFrame(() => {
      if (disposed || !props.active || intent.key !== props.rankings.key() || !intent.owns())
        return;
      if (props.rankings.data()?.has_more) more?.focus();
      else focusPrimary();
    });
  });
  cleanup(() => {
    disposed = true;
    cancelAnimationFrame(moreFrame);
  });
  const terminalFocus = () => {
    if (props.active && !props.rankings.data()?.has_more && !props.rankings.error())
      primary?.focus();
  };
  const moreSource = () => {
    const key = props.rankings.key();
    props.onSource(() => {
      if (!props.active || key !== props.rankings.key()) return;
      if (props.rankings.data()?.has_more) more?.focus();
      else primary?.focus();
    });
  };
  /** One press, one cursor: the same board appends its next page or retries the failed one. */
  const page = (load: () => void) => {
    props.onNavigate();
    more?.focus();
    moreSource();
    moreIntent = { key: props.rankings.key(), owns: props.focusGuard() };
    load();
  };
  const append = () => page(() => props.rankings.loadMore());
  const retryMore = () => page(() => props.rankings.retry());
  const switchBoard = () => {
    props.onNavigate();
    focusPrimary();
  };
  const staleMessage = () =>
    props.rankings.error() ? '榜单未切换，仍是上一次的结果' : '正在切换榜单…';
  return (
    <View
      testID="rankings-page"
      onLayout={({ bounds }) => availableHeight.set(bounds.size.height)}
      class="flex-1 min-h-0"
      style={{ gap: space(tv ? 'xs' : 'sm') }}
    >
      <If when={!tv}>
        <View class="flex-row flex-wrap items-center justify-between" style={{ gap: space('xs') }}>
          <UiText role="page">{rankLabel()}</UiText>
          <If when={props.rankings.stale()}>
            <UiText role="meta" tone="muted">
              {staleMessage()}
            </UiText>
          </If>
        </View>
      </If>
      <View
        class={props.target === 'tv' ? 'flex-1 min-h-0 flex-row' : 'flex-1 min-h-0'}
        style={{ gap: space(tv ? 'md' : 'sm') }}
      >
        <View
          class={props.target === 'tv' ? 'min-h-0' : undefined}
          style={
            props.target === 'tv'
              ? { width: fontScale() >= 1.75 ? 184 : 144, flexShrink: 0 }
              : undefined
          }
        >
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
        </View>
        <View class="flex-1 min-h-0" style={{ gap: props.target === 'tv' ? 12 : 20 }}>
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
                <Empty
                  icon={ListOrdered}
                  title="这个榜单暂时没有内容"
                  description={
                    props.rankings.data()?.has_more ? '本页暂无内容，可以继续浏览。' : undefined
                  }
                  action={{
                    label: '换个榜单',
                    testID: 'ranking-empty-switch',
                    onPress: switchBoard,
                  }}
                />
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
          <If when={props.rankings.data()}>
            <ContentArrival class={props.target === 'tv' ? 'flex-1 min-h-0' : 'flex-1'}>
              <RankingsList
                rankings={props.rankings}
                target={props.target}
                active={props.active}
                onOpen={props.onOpen}
                onActor={props.onActor}
                onSource={props.onSource}
                onNavigate={props.onNavigate}
                focusGuard={props.focusGuard}
                pagination={tv ? paging : undefined}
                footer={
                  tv ? (
                    <BrowsePaginationTail
                      paging={paging}
                      testID="ranking-more"
                      tv
                      focusGuard={props.focusGuard}
                    />
                  ) : (
                    // A board or sub-board change keeps the previous rows on screen; its cursor
                    // belongs to that list, so paging stays closed until the new one answers. The
                    // page-level notice above owns that failure.
                    <If when={props.rankings.data()?.has_more && !props.rankings.stale()}>
                      <LoadMore
                        buttonClass={tv ? tvFocusClass() : undefined}
                        testID="ranking-more"
                        inlineError={!tv}
                        style={{ paddingVertical: space('sm') }}
                        buttonRef={(ref) => {
                          more = ref;
                        }}
                        onFocus={moreSource}
                        pending={props.rankings.loading()}
                        error={props.rankings.error()}
                        onLoadMore={append}
                        onRetry={retryMore}
                        onFocusedRemoval={platform.os === 'macos' ? terminalFocus : undefined}
                      />
                    </If>
                  )
                }
              />
            </ContentArrival>
          </If>
        </View>
      </View>
    </View>
  );
}

export function Rankings(props: RankingsProps) {
  let disposed = false;
  cleanup(() => {
    disposed = true;
  });
  const ownsSource = (view: 'official' | 'radar') =>
    !disposed && props.active && (props.view ?? 'official') === view;
  const rememberSource = (view: 'official' | 'radar', restore: () => void) => {
    if (!ownsSource(view)) return;
    props.onSource(() => {
      if (ownsSource(view)) restore();
    });
  };
  const primaries = signal<Partial<Record<'official' | 'radar', ViewRef>>>({});
  const rememberPrimary = (view: 'official' | 'radar', ref: ViewRef) =>
    untracked(() => primaries.update((prior) => ({ ...prior, [view]: ref })));
  effect(() => {
    const ref = primaries()[props.view ?? 'official'];
    if (props.active && ref) props.onPrimary(ref);
  });
  const sources = [
    { value: 'official', title: '红果榜' },
    { value: 'radar', title: '榜单雷达' },
  ];
  const changeSource = (value: string | undefined) => {
    if (value !== 'official' && value !== 'radar') return;
    props.onNavigate();
    props.onView?.(value);
  };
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
          : desktopContentFrame({ gap: space('md') })
      }
    >
      <If when={props.radar}>
        {props.target === 'tv' ? (
          <ChoiceList
            target="tv"
            label="榜单来源"
            testID="ranking-view"
            value={props.view ?? 'official'}
            items={sources}
            onChange={changeSource}
          />
        ) : (
          <Tabs
            value={props.view ?? 'official'}
            onChange={({ value }) => changeSource(value)}
            testID="ranking-view"
          >
            <TabsList accessibilityLabel="榜单来源">
              <Each of={sources} key={(option) => option.value}>
                {(option) => (
                  <TabsTrigger value={option().value} testID={`ranking-view-${option().value}`}>
                    {option().title}
                  </TabsTrigger>
                )}
              </Each>
            </TabsList>
          </Tabs>
        )}
      </If>
      {/* The selected tab already names the view, and a second 32px heading pushed the table
          below the fold at 1180×780. The radar toolbar names its own branch instead. */}
      <View
        class={props.view === 'radar' ? 'hidden' : 'flex-1 min-h-0'}
        disabled={props.view === 'radar'}
        accessibilityElementsHidden={props.view === 'radar'}
      >
        <OfficialRankings
          {...props}
          active={props.active && props.view !== 'radar'}
          onSource={(restore) => rememberSource('official', restore)}
          onPrimary={(ref) => rememberPrimary('official', ref)}
        />
      </View>
      <If when={props.radar && props.view === 'radar'}>
        {(props.radarRenderer ?? ((radarProps) => <Radar {...radarProps} />))({
          radar: props.radar!,
          target: props.target,
          active: props.active && props.view === 'radar',
          onOpen: props.onOpen,
          onSource: (restore) => rememberSource('radar', restore),
          onNavigate: props.onNavigate,
          focusGuard: props.focusGuard,
          onPrimary: (ref) => rememberPrimary('radar', ref),
        })}
      </If>
    </View>
  );
}
