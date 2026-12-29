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
} from 'nsh-ui';
import { ContentArrival, controlMetrics, Notice, space, UiText } from '../../../ui/src/desktop';
import { Icon } from 'nsh-icon';
import { ListOrdered } from 'nsh-icon-lucide';
import type { Drama } from '../../../core-client/src/index';
import type { RankingsController } from '../rankings';
import { rankingTitle } from '../pages/rankings/model';
import { browsePagination, scrollPagination } from './browse-pagination';
import { BrowsePaginationTail } from './LoadMore';
import { RankingsList, RankingsPending } from './RankingsList';
import { RankingsToolbar, RankingsToolbarSkeleton } from './RankingsToolbar';
import { PageScroll } from './PageScroll';

export type RankingsContentProps = {
  rankings: RankingsController;
  active: boolean;
  onOpen: (drama: Drama, restore: () => void) => void;
  onActor: (id: string, title: string, restore: () => void, providerId: string) => void;
  onSource: (restore: () => void) => void;
  onNavigate: () => void;
  focusGuard: () => () => boolean;
  onPrimary: (ref: ViewRef) => void;
  sourceFilter?: JSX.Element;
};

/** Desktop owns filter disclosure, measurements, its page scroll and source return. */
export function RankingsContent(props: RankingsContentProps) {
  const availableHeight = signal(0);
  const filtersExpanded = signal(false);
  const selectorHeights = signal<Record<string, number>>({});
  const COLLAPSED_GROUPS = 3;
  const canExpand = () =>
    props.rankings.groups().slice(COLLAPSED_GROUPS).some((group) => group.options.length > 1);
  const filterGap = () => space('xxs');
  const rowHeight = () =>
    Math.max(
      controlMetrics('sm').height,
      ...props.rankings.groups().map((group) => selectorHeights()[group.id] ?? 0),
    ) + 8;
  const measureSelector = (id: string, height: number) => {
    const prior = selectorHeights();
    if (prior[id] === height) return;
    selectorHeights.set(
      Object.fromEntries(
        props.rankings.groups().map((
          group,
        ) => [group.id, group.id === id ? height : (prior[group.id] ?? 0)]),
      ),
    );
  };
  // Measure whole rows against the page budget even when every group has one option.
  const filterHeight = () => {
    const groups = props.rankings.groups();
    const shown = !filtersExpanded() && canExpand() ? groups.slice(0, COLLAPSED_GROUPS) : groups;
    const limit = 300;
    const budget = Math.min(limit, Math.floor((availableHeight() || limit) * 0.42));
    if (budget <= 0) return 0;
    const padding = space('xs') * 2;
    let used = padding;
    for (const group of shown) {
      const measured = selectorHeights()[group.id] ?? 0;
      if (!measured) continue;
      const next = used === padding ? used + measured : used + filterGap() + measured;
      if (next > budget) return used === padding ? budget : used;
      used = next;
    }
    return 0;
  };
  const hiddenChoiceCount = () =>
    filtersExpanded() ? 0 : props.rankings.groups()
      .slice(COLLAPSED_GROUPS)
      .filter((group) =>
        group.options.length > 1
        && group.value !== undefined
        && group.value !== ''
        && group.value !== group.options.find((option) => option.selected)?.id
      ).length;
  const unknown = () => !props.rankings.data() && !props.rankings.error();
  const paging = browsePagination(props.rankings, () => props.active);
  const scroll = scrollPagination(paging);
  let previousData = props.rankings.data();
  let checkFrame = 0;
  effect(() => {
    const data = props.rankings.data();
    if (data === previousData) return;
    previousData = data;
    cancelAnimationFrame(checkFrame);
    checkFrame = requestAnimationFrame(() => scroll.check());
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
    // Sub-ranking and panel reads leave the stale board and its reading anchor in place.
    if (!data) page?.scrollTo({ y: 0, animated: false });
  });
  cleanup(() => {
    disposed = true;
    cancelAnimationFrame(checkFrame);
  });
  const switchBoard = () => {
    props.onNavigate();
    focusPrimary();
  };
  return (
    <PageScroll
      testID='rankings-page'
      top={space('lg')}
      bottom={space('2xl')}
      gap={space('sm')}
      onViewportLayout={(height) => availableHeight.set(height)}
      onScrollSettled={() => capture?.()}
      pagination={scroll}
      scrollRef={(ref) => {
        page = ref;
      }}
    >
      <View class='flex-row flex-wrap items-center justify-between' style={{ gap: space('xs') }}>
        <UiText role='page'>{rankingTitle(props.rankings)}</UiText>
        <View class='flex-row flex-wrap items-center' style={{ gap: space('sm') }}>
          {props.sourceFilter}
          <If when={props.rankings.stale()}>
            <UiText role='meta' tone='muted'>
              {props.rankings.error() ? t('rankings.staleError') : t('rankings.switching')}
            </UiText>
          </If>
        </View>
      </View>
      <If
        when={props.rankings.groups().length > 0}
        else={
          <If when={unknown()}>
            <RankingsToolbarSkeleton rowHeight={rowHeight()} />
          </If>
        }
      >
        <RankingsToolbar
          groups={props.rankings.groups()}
          collection={props.rankings.key()}
          active={props.active}
          height={filterHeight()}
          gap={filterGap()}
          visible={COLLAPSED_GROUPS}
          canExpand={canExpand()}
          expanded={filtersExpanded()}
          hiddenChoices={hiddenChoiceCount()}
          onExpandedChange={(expanded) => filtersExpanded.set(expanded)}
          onChange={(group, value) => {
            if (
              props.rankings.groups().find((candidate) => candidate.id === group)?.dimension
              === 'rank'
            ) {
              filtersExpanded.set(false);
            }
            props.rankings.change(group, value);
          }}
          onSource={props.onSource}
          onNavigate={props.onNavigate}
          onPrimary={primaryRef}
          onMeasureRow={measureSelector}
        />
      </If>
      <If when={props.rankings.loading() && !props.rankings.data() && !props.rankings.error()}>
        <RankingsPending />
      </If>
      <If when={props.rankings.error() && (!props.rankings.data() || props.rankings.stale())}>
        <Notice error message={props.rankings.error()} retry={props.rankings.retry} />
      </If>
      <If when={props.rankings.data() && !props.rankings.data()!.items.length}>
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
      </If>
      <If when={props.rankings.data()}>
        <ContentArrival class='w-full'>
          <RankingsList
            rankings={props.rankings}
            active={props.active}
            onCapture={(captureScroll) => {
              capture = captureScroll;
            }}
            onOpen={props.onOpen}
            onActor={props.onActor}
            onSource={props.onSource}
            onNavigate={props.onNavigate}
            focusGuard={props.focusGuard}
            footer={
              <BrowsePaginationTail
                paging={paging}
                testID='ranking-more'
                focusGuard={props.focusGuard}
              />
            }
          />
        </ContentArrival>
      </If>
    </PageScroll>
  );
}
