import { t } from 'nsh/i18n';
import { Skeleton } from 'nsh-longbridge';
import { cleanup, effect, type JSX, List, type ListRef, signal, View, type ViewRef } from 'nsh';
import { collectionTargetVisible } from '../../collection-visibility';
import {
  CardControls,
  PosterCardSkeleton,
  RankingCard,
  SkeletonRegion,
  space,
} from '../../../../ui/src/index';
import { rankingIdentity, type RankingsController, rankingTestID } from '../../rankings';
import type { BrowsePagination } from '../../browse-pagination';
import { RANKING_ROW_SAFE } from './layout';
import { actorName, dramaTitle } from '../../content-labels';
import { tvColumns } from '../../shell/tv-layout';

import type { Drama, RankItem } from '../../../../core-client/src/index';

/** TV rows pad the ring gutter on both sides, so the lane fits that much fewer columns. */
export const rankingColumns = (width: number) => tvColumns('ranking', width - RANKING_ROW_SAFE * 2);
/** The gutter a TV card yields to its row's ring padding; desktop's list widens by it instead. */
export const rankingGutter = (target: 'poster' | 'rows') =>
  target === 'poster' ? RANKING_ROW_SAFE : 0;
export const rankingCardWidth = (width: number, columns: number, gutter: number) =>
  Math.max(1, (width - gutter * 2 - space('md') * (columns - 1)) / columns);

/** The target-owned ranking row/poster geometry; ranks and sources stay shared. */
export interface RankingsListLayout {
  columns: (width: number) => number;
  columnWidth: (width: number, columns: number) => number;
  cardWidth: (columnWidth: number) => number;
  listStyle: { width: '100%' } | { marginHorizontal: number };
  estimatedRow: (columnWidth: number) => number;
  contentGap: number;
  controlsClass: string;
  controlsGap?: number;
  slotClass: string;
  presentation: 'poster' | 'row';
  actionPlacement: 'none' | 'trailing';
  surface?: 'card';
  /** Pending rows keep the same geometry while the first answer is unknown. */
  pending: 'poster' | 'rows';
}

export interface RankingsListProps {
  rankings: RankingsController;
  layout: RankingsListLayout;
  active: boolean;
  /** Which scroll owner the list answers to. `own` keeps its own scrolling frame (TV); `parent`
   * lays it out in full inside the page's `Scroll`, so the page chrome travels with the rows. */
  viewport?: 'own' | 'parent';
  /** Receives the anchor capture, so the page that owns the gesture can call it when scrolling
   * settles. A parent-viewport list never hears its own scroll events. */
  onCapture?: (capture: () => void) => void;
  /** Continuation control that belongs to the rows, so it scrolls with them. */
  footer?: JSX.Element;
  pagination?: BrowsePagination;
  onOpen: (drama: Drama, restore: () => void) => void;
  onActor: (id: string, title: string, restore: () => void, providerId: string) => void;
  onSource: (restore: () => void) => void;
  onNavigate: () => void;
  focusGuard: () => () => boolean;
}

/** Ranked rows / poster grid share kind:id source anchors and continuation ownership. */
export function RankingsList(props: RankingsListProps) {
  const width = signal(0);
  const items = () => props.rankings.data()?.items ?? [];
  /** Keep the rank column only when the board actually uses it; a rankless board starts at the edge. */
  const ranked = () => items().some((item) => Number.isInteger(item.rank) && (item.rank ?? 0) > 0);
  /**
   * Source rows can be filtered or deduplicated, so a visible list position is not an official
   * rank. When the board supplies no ranks at all, number its current order instead; once any row
   * has a real rank, keep only those values rather than mixing derived and supplied positions.
   */
  const rankFor = (item: RankItem, index: number) => (ranked() ? item.rank : index + 1);
  const columns = () => props.layout.columns(width());
  const cardWidth = () => props.layout.columnWidth(width(), columns());
  const renderWidth = () => props.layout.cardWidth(cardWidth());
  const parent = () => (props.viewport ?? 'own') === 'parent';
  const refs = new Map<string, ViewRef>();
  let list: ListRef | undefined;
  let anchor: { id: string; offset: number } | undefined;
  let frame = 0;
  let cardFrame = 0;
  let cardIntent:
    | { key: string; id: string; owns: () => boolean; restorePosition: boolean; checked: boolean }
    | undefined;
  let disposed = false;
  let measurement = 0;
  const owns = () => !disposed && props.active;
  /** Records where the reader is from the list's content position. Runs on a settled scroll
   * whichever view owns the gesture, so the page-level capture calls the same function. */
  const captureScroll = () => {
    if (!owns()) return;
    const current = ++measurement;
    const key = props.rankings.key();
    const focus = props.focusGuard();
    const data = props.rankings.data();
    const snapshot = data?.items;
    const rowSize = columns();
    void list?.measureScrollPosition().then((position) => {
      if (
        !owns()
        || current !== measurement
        || !focus()
        || key !== props.rankings.key()
        || rowSize !== columns()
        || snapshot !== props.rankings.data()?.items
        || !position
      ) {
        return;
      }
      const first = snapshot?.[position.index * rowSize];
      if (first) anchor = { id: rankingIdentity(first), offset: position.offset };
    });
  };
  effect(() => {
    props.onCapture?.(captureScroll);
  });
  const restoreScroll = (source: string | undefined, focus: () => boolean, key: string) => {
    if (!owns() || !focus() || key !== props.rankings.key()) return;
    const rowSize = columns();
    const index = items().findIndex((item) => rankingIdentity(item) === (source ?? anchor?.id));
    if (index >= 0) {
      list?.scrollToIndex({
        index: Math.floor(index / rowSize),
        viewPosition: source ? 0.5 : 0,
        viewOffset: source ? 0 : -(anchor?.offset ?? 0),
        animated: false,
      });
    }
  };
  const restoreCard = () => {
    cancelAnimationFrame(cardFrame);
    cardFrame = requestAnimationFrame(() => {
      const intent = cardIntent;
      if (!intent) return;
      if (!owns() || !intent.owns() || intent.key !== props.rankings.key()) {
        cardIntent = undefined;
        return;
      }
      if (intent.restorePosition) {
        intent.restorePosition = false;
        restoreScroll(undefined, intent.owns, intent.key);
        restoreCard();
        return;
      }
      const ref = refs.get(intent.id);
      if (!ref) {
        restoreScroll(intent.id, intent.owns, intent.key);
        return;
      }
      void Promise.all([ref.measure(), list?.measure()]).then(([card, viewport]) => {
        if (
          cardIntent !== intent
          || !owns()
          || !intent.owns()
          || intent.key !== props.rankings.key()
          || refs.get(intent.id) !== ref
        ) {
          return;
        }
        const inset = RANKING_ROW_SAFE;
        if (
          !card
          || !viewport
          || !collectionTargetVisible(
            card.pagePosition.y,
            card.bounds.size.height,
            viewport.pagePosition.y,
            viewport.bounds.size.height,
            inset,
          )
        ) {
          if (!intent.checked) {
            intent.checked = true;
            restoreScroll(intent.id, intent.owns, intent.key);
            restoreCard();
          }
          // Ref/layout notifications resume unsettled geometry; never loop or focus a clipped row.
          return;
        }
        ref.focus();
      });
    });
  };
  let previousCollection = props.rankings.key();
  effect(() => {
    const next = props.rankings.key();
    const data = props.rankings.data();
    if (next === previousCollection) return;
    previousCollection = next;
    // A root ranking replaces the visible board and starts at its top. A sub-ranking or panel keeps
    // the old board stale while it loads, so its reading anchor remains valid until the new answer.
    const replacesBoard = !data;
    if (replacesBoard) anchor = undefined;
    cardIntent = undefined;
    // The page scrolls a parent-viewport list, so the page returns to the top instead.
    if (replacesBoard && !parent()) list?.scrollToOffset({ offset: 0, animated: false });
  });
  effect(() => {
    const key = props.rankings.key();
    const focus = props.focusGuard();
    measurement++;
    if (!props.active) {
      cardIntent = undefined;
      return;
    }
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => restoreScroll(undefined, focus, key));
  });
  cleanup(() => {
    disposed = true;
    cancelAnimationFrame(frame);
    cancelAnimationFrame(cardFrame);
  });
  const source = (item: RankItem) => {
    const id = rankingIdentity(item);
    const collection = props.rankings.key();
    return () => {
      if (
        !owns()
        || props.rankings.key() !== collection
        || !items().some((candidate) => rankingIdentity(candidate) === id)
      ) {
        return;
      }
      cardIntent = {
        key: collection,
        id,
        owns: props.focusGuard(),
        restorePosition: true,
        checked: false,
      };
      restoreCard();
    };
  };
  const title = (item: RankItem) =>
    item.entry.kind === 'drama'
      ? dramaTitle(item.entry.drama.title)
      : actorName(item.entry.actor.name);
  const subtitle = (item: RankItem) =>
    item.entry.kind === 'drama' ? item.entry.drama.intro : item.entry.actor.description;
  const cover = (item: RankItem) =>
    item.entry.kind === 'drama'
      ? item.entry.drama.cover_fallback || item.entry.drama.cover
      : item.entry.actor.avatar;
  const metadata = (item: RankItem) => {
    const tags = item.entry.kind === 'drama' ? item.entry.drama.tags : item.entry.tags;
    return [item.badge, item.heat, ...(tags ?? [])].filter(Boolean).join(' · ');
  };
  return (
    <List
      ref={(ref) => {
        list = ref;
      }}
      testID='ranking-results'
      class={parent() ? 'w-full' : 'flex-1'}
      viewport={parent() ? 'parent' : 'own'}
      // Desktop rows span the page column. The page scroll owns the gesture, so the list wraps
      // the same gutter the rows pad with: the cards keep the band's edges and a focused row's
      // outline still stays inside the scroll viewport instead of being clipped.
      style={props.layout.listStyle}
      onLayout={({ bounds }) => {
        if (bounds.size.width > 0) width.set(bounds.size.width);
        if (cardIntent) restoreCard();
      }}
      // A parent-viewport list is scrolled by the page around it and ignores its own scroll
      // events, so the anchor is captured from the page's settled scroll instead.
      onScroll={parent() ? undefined : captureScroll}
      each={Array.from({ length: Math.ceil(items().length / columns()) }, (_, index) => ({
        id: rankingIdentity(items()[index * columns()]),
        items: items().slice(index * columns(), (index + 1) * columns()),
      }))}
      keyExtractor={(row) => row.id}
      footer={props.footer}
      onLoadMore={props.pagination?.append}
      loadMoreThreshold={0.35}
      estimatedItemSize={props.layout.estimatedRow(cardWidth())}
      contentStyle={{ gap: props.layout.contentGap }}
    >
      {(row, index) => (
        // Each row carries the ring gutter itself: this list is its own scroller and clips its own
        // content, so the outline needs the room inside the row's box. On desktop the list widens
        // by that same gutter, so the rows' padding walks back to the filter band's edges.
        <View
          style={{
            paddingVertical: RANKING_ROW_SAFE,
            paddingHorizontal: RANKING_ROW_SAFE,
          }}
        >
          <CardControls
            label={t('rankings.list.label')}
            class={props.layout.controlsClass}
            onNavigate={props.onNavigate}
            gap={props.layout.controlsGap}
          >
            <Each of={Array.from({ length: columns() }, (_, index) => index)}>
              {(slot) => (
                <View class={props.layout.slotClass}>
                  <If when={row().items[slot()]}>
                    {(item) => {
                      let ref: ViewRef | undefined;
                      effect(() => {
                        const id = rankingIdentity(item());
                        if (ref) refs.set(id, ref);
                        if (cardIntent?.id === id) restoreCard();
                        cleanup(() => {
                          if (refs.get(id) === ref) refs.delete(id);
                        });
                      });
                      return (
                        <RankingCard
                          presentation={props.layout.presentation}
                          width={renderWidth()}
                          kind={item().entry.kind}
                          title={title(item())}
                          cover={cover(item())}
                          subtitle={subtitle(item())}
                          metadata={metadata(item())}
                          rank={rankFor(item(), index() * columns() + slot())}
                          reserveRankLane={ranked()}
                          actionLabel={item().entry.kind === 'drama'
                            ? t('rankings.action.drama')
                            : t('rankings.action.actor')}
                          actionPlacement={props.layout.actionPlacement}
                          density='compact'
                          surface={props.layout.surface}
                          testID={rankingTestID(item())}
                          selected={props.rankings.selected() === rankingIdentity(item())}
                          buttonRef={(node) => {
                            ref = node;
                            refs.set(rankingIdentity(item()), node);
                            if (cardIntent?.id === rankingIdentity(item())) restoreCard();
                          }}
                          onFocus={() => {
                            if (cardIntent?.id === rankingIdentity(item())) cardIntent = undefined;
                            const restore = source(item());
                            props.onSource(restore);
                            props.pagination?.onCardFocus(
                              items().length - 1 - index() * columns() - slot(),
                              columns() * 2,
                              restore,
                            );
                          }}
                          onPress={() => {
                            props.onNavigate();
                            props.rankings.selected.set(rankingIdentity(item()));
                            const restore = source(item());
                            props.onSource(restore);
                            const entry = item().entry;
                            if (entry.kind === 'drama') props.onOpen(entry.drama, restore);
                            else {
                              props.onActor(
                                entry.actor.id,
                                entry.actor.name,
                                restore,
                                entry.actor.provider_id ?? 'hongguo',
                              );
                            }
                          }}
                        />
                      );
                    }}
                  </If>
                </View>
              )}
            </Each>
          </CardControls>
        </View>
      )}
    </List>
  );
}

/** First-paint rows that keep the approved ranking row geometry; no shimmer or entrance. */
export function RankingsPending(props: { layout: RankingsListLayout }) {
  const width = signal(0);
  const columns = () => props.layout.columns(width());
  const cardWidth = () => props.layout.columnWidth(width(), columns());
  const renderWidth = () => props.layout.cardWidth(cardWidth());
  if (props.layout.pending === 'poster') {
    return (
      <SkeletonRegion label={t('rankings.loading')} testID='ranking-pending' class='flex-1'>
        <View
          class='flex-row'
          style={{ gap: space('md'), padding: RANKING_ROW_SAFE }}
          onLayout={({ bounds }) => width.set(bounds.size.width)}
        >
          <Each of={Array.from({ length: width() > 0 ? columns() : 0 }, (_, index) => index)}>
            {(slot) => (
              <View class='flex-1 min-w-0'>
                <View style={{ width: renderWidth() }}>
                  <PosterCardSkeleton width={renderWidth()} testID={`ranking-pending-${slot()}`} />
                </View>
              </View>
            )}
          </Each>
        </View>
      </SkeletonRegion>
    );
  }
  const cover = { width: 70, height: 94 };
  return (
    <SkeletonRegion label={t('rankings.loading')} testID='ranking-pending' class='flex-1'>
      {/* Mirrors the loaded list: the rows carry the same gutter, and the surrounding view reaches
          past the column by it, so the rounded rows land on the filter band's edges. */}
      <View style={{ marginHorizontal: -RANKING_ROW_SAFE }}>
        <Each of={[0, 1, 2, 3, 4]}>
          {(slot) => (
            <View
              style={{ paddingVertical: RANKING_ROW_SAFE, paddingHorizontal: RANKING_ROW_SAFE }}
            >
              <View
                style={{
                  paddingVertical: space('sm'),
                  paddingHorizontal: space('md'),
                  gap: space('sm'),
                  flexDirection: 'row',
                  alignItems: 'center',
                }}
                class='rounded-xl bg-surface-subtle'
              >
                <Skeleton style={{ width: 36, height: space('lg') }} />
                <Skeleton style={{ width: cover.width, height: cover.height }} />
                <View style={{ flex: 1, gap: space('xs') }}>
                  <Skeleton style={{ width: slot() % 2 ? '52%' : '38%', height: 20 }} />
                  <Skeleton style={{ width: '82%', height: space('md') }} />
                  <Skeleton style={{ width: '64%', height: space('md') }} />
                </View>
              </View>
            </View>
          )}
        </Each>
      </View>
    </SkeletonRegion>
  );
}
