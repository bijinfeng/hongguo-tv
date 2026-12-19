import { cleanup, effect, type JSX, type ScrollRef, signal, View, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import {
  Button,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from 'nsh-longbridge';
import {
  ContentArrival,
  controlMetrics,
  Notice,
  space,
  tvFocusClass,
  UiText,
} from '../../../ui/src/index';
import { Icon } from 'nsh-icon';
import { BrowsePaginationTail } from '../LoadMore';
import { browsePagination, scrollPagination } from '../browse-pagination';
import { RankingsList, type RankingsListLayout, RankingsPending } from './rankings/RankingsList';
import {
  RankingsToolbar,
  type RankingsToolbarLayout,
  RankingsToolbarSkeleton,
} from './rankings/RankingsToolbar';
import { ListOrdered } from 'nsh-icon-lucide';

import type { Drama } from '../../../core-client/src/index';

import type { RankingsController } from '../rankings';

export type RankingsProps = {
  rankings: RankingsController;
  layout: RankingsLayout;
  active: boolean;
  onOpen: (drama: Drama, restore: () => void) => void;
  onActor: (id: string, title: string, restore: () => void, providerId: string) => void;
  onSource: (restore: () => void) => void;
  onNavigate: () => void;
  focusGuard: () => () => boolean;
  onPrimary: (ref: ViewRef) => void;
  sourceFilter?: JSX.Element;
};

export interface RankingsFrameProps {
  title: JSX.Element;
  toolbar: JSX.Element;
  state: JSX.Element;
  results: JSX.Element;
  capture: () => void;
  scroll: ReturnType<typeof scrollPagination> | undefined;
  pageRef: (ref: ScrollRef) => void;
  onHeight: (height: number) => void;
}

/** The target-owned page frame and row/toolbar geometry around the shared ranking model. */
export interface RankingsLayout {
  bounded: boolean;
  rowExtra: number;
  list: RankingsListLayout;
  toolbar: RankingsToolbarLayout;
  frame: (props: RankingsFrameProps) => JSX.Element;
}

/** Upstream labels that name the whole ranking rather than a specific board. */
const genericRankLabels = ['\u5168\u90e8', '\u603b\u699c', '\u7efc\u5408'];

function OfficialRankings(props: RankingsProps) {
  const tv = props.layout.bounded;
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
    ) + props.layout.rowExtra;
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
          group.options.length > 1
          && group.value !== undefined
          && group.value !== ''
          && group.value !== group.options.find((option) => option.selected)?.id,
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
    if (!root) return t('rankings.title');
    const generic = genericRankLabels.includes(root.label.trim());
    if (!generic) return root.label;
    const sub = props.rankings
      .groups()
      .find((group) => group.dimension === 'rank_sub' && group.value !== undefined);
    const chosen = sub?.options.find((option) => option.id === sub.value);
    return chosen?.label ?? t('rankings.title');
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
    const data = props.rankings.data();
    if (board === previousBoard) return;
    previousBoard = board;
    // A root ranking replaces the visible board and starts at its top. Sub-ranking and panel
    // choices keep the previous board stale while they load, so their page anchor stays put.
    if (!tv && !data) page?.scrollTo({ y: 0, animated: false });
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
    props.rankings.error() ? t('rankings.staleError') : t('rankings.switching');
  const toolbar = () => (
    <If
      when={props.rankings.groups().length > 0}
      else={
        <If when={unknown()}>
          <RankingsToolbarSkeleton layout={props.layout.toolbar} rowHeight={rowHeight()} />
        </If>
      }
    >
      <RankingsToolbar
        groups={props.rankings.groups()}
        collection={props.rankings.key()}
        layout={props.layout.toolbar}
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
            props.rankings.groups().find((candidate) => candidate.id === group)?.dimension
            === 'rank';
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
        <RankingsPending layout={props.layout.list} />
      </If>
      {/* A kept board answers the previous selection; say so, but never by adding a row that
      shifts the list under the reader's focus. */}
      <If when={tv && props.rankings.stale()}>
        <UiText role='meta' tone='muted'>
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
                <EmptyMedia variant='icon'>
                  <Icon icon={ListOrdered} />
                </EmptyMedia>
                <EmptyTitle>{t('rankings.emptyTitle')}</EmptyTitle>
                <If when={!!props.rankings.data()?.has_more}>
                  <EmptyDescription>{t('rankings.emptyPage')}</EmptyDescription>
                </If>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  variant='outline'
                  testID='ranking-empty-switch'
                  onPress={switchBoard}
                  accessibilityLabel={t('rankings.switch')}
                >
                  {t('rankings.switch')}
                </Button>
              </EmptyContent>
            </Empty>
          }
        >
          <View
            class='items-start rounded-xl bg-surface-subtle'
            style={{ gap: space('sm'), padding: space('md') }}
          >
            <UiText role='title'>{t('rankings.emptyTitle')}</UiText>
            <UiText role='meta' tone='muted' lines={2}>
              {props.rankings.data()?.has_more
                ? t('rankings.emptyPage')
                : t('rankings.emptyDetail')}
            </UiText>
            <Button
              class={tvFocusClass()}
              variant='ghost'
              testID='ranking-empty-switch'
              onPress={switchBoard}
              accessibilityLabel={t('rankings.switch')}
            >
              {t('rankings.switch')}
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
          layout={props.layout.list}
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
      testID='ranking-more'
      tv={tv}
      focusGuard={props.focusGuard}
    />
  );
  return props.layout.frame({
    title: (
      <View class='flex-row flex-wrap items-center justify-between' style={{ gap: space('xs') }}>
        <UiText role='page'>{rankLabel()}</UiText>
        <View class='flex-row flex-wrap items-center' style={{ gap: space('sm') }}>
          {props.sourceFilter}
          <If when={props.rankings.stale()}>
            <UiText role='meta' tone='muted'>
              {staleMessage()}
            </UiText>
          </If>
        </View>
      </View>
    ),
    toolbar: toolbar(),
    state: state(),
    results: results(tail),
    capture: () => capture?.(),
    scroll,
    pageRef: (ref) => {
      page = ref;
    },
    onHeight: (height) => availableHeight.set(height),
  });
}

export function Rankings(props: RankingsProps) {
  return <OfficialRankings {...props} />;
}
