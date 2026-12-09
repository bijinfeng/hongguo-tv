import {
  List,
  View,
  signal,
  effect,
  cleanup,
  fontScale,
  type JSX,
  type ListRef,
  type ViewRef,
} from 'nsh';
import { CardControls, PosterCard, textLineHeight, space, type ProductTarget } from '@hongguo/ui';
import { tvColumns } from './shell/tv-layout';
import { posterGap, posterGrid } from './shell/poster-grid';
import { collectionTargetVisible } from './collection-visibility';
import type { BrowsePagination } from './browse-pagination';

import type { Drama } from '@hongguo/core-client';

export interface PosterCollectionProps {
  target: ProductTarget;
  active: boolean;
  density?: 'collection' | 'search';
  layout?: 'grid' | 'shelf';
  items: Drama[];
  collection: string;
  label: string;
  testID?: string;
  /** Which scroll owner the grid answers to. `own` (the default) keeps the grid in a scrolling
   * frame of its own; `parent` lays it out at full length inside the page's `Scroll`, so the page
   * chrome travels with the cards. */
  viewport?: 'own' | 'parent';
  itemTestIDPrefix?: string;
  selected: string;
  onNavigate: () => void;
  focusGuard: () => () => boolean;
  caption: (drama: Drama) => string | undefined;
  onOpen: (drama: Drama, restore: () => void) => void;
  onSource?: (restore: () => void) => void;
  onEmptyFocus?: () => void;
  /** Receives the anchor capture, so a page whose `Scroll` owns the gesture can call it when the
   * scroll settles. A parent-viewport list never hears its own scroll events. */
  onCapture?: (capture: () => void) => void;
  /** Content after the rows that scrolls with them: the paging action is the grid's own tail. */
  footer?: () => JSX.Element;
  pagination?: BrowsePagination;
}

/** A different collection owns a fresh viewport; the same collection retains its return anchor. */
export function PosterCollection(props: PosterCollectionProps) {
  return (
    <Each of={[props.collection]} key={(identity) => identity}>
      {() => <Collection {...props} />}
    </Each>
  );
}

/** Shared stable-slot grid / TV shelf, with identity-based return anchors. */
function Collection(props: PosterCollectionProps) {
  const width = signal(0);
  const height = signal(0);
  const shelf = () => props.layout === 'shelf';
  /** Laid out at full length inside the page's scroll; its own scroll events do not fire. */
  const parent = () => (props.viewport ?? 'own') === 'parent';
  /** Records where the reader is, from the list's content position. Runs on a settled scroll
   * whichever view owns the scrolling, so a page-level capture calls the same function. */
  const captureScroll = () => {
    if (!props.active) return;
    const collection = props.collection;
    const revision = ++scrollRevision;
    const count = rowSize();
    void list?.measureScrollPosition().then((position) => {
      if (
        !disposed &&
        props.active &&
        collection === props.collection &&
        revision === scrollRevision &&
        count === rowSize() &&
        position
      ) {
        const item = props.items[position.index * count];
        if (item) anchor = { id: item.series_id, offset: position.offset };
      }
    });
  };
  // Desktop takes the page grid's own column count and card width, so a search result lands in the
  // same column as the home and 找剧 grids it sits one click away from. It used to hard-code four
  // columns here, which made the same poster 27% wider and shifted both edges.
  const columns = () =>
    props.target === 'tv' ? tvColumns(props.density ?? 'collection', width() - 12) : grid().columns;
  const grid = () => posterGrid();
  const cardWidth = () => {
    if (props.target !== 'tv') return grid().cardWidth;
    const gap = 16;
    const padding = 12;
    return Math.max(1, (width() - padding - gap * Math.max(0, columns() - 1)) / columns());
  };
  const rowSize = () => (shelf() ? 1 : columns());
  const axis = () => (shelf() ? 'x' : 'y');
  const dimension = () => (shelf() ? 'width' : 'height');
  const shelfHeight = () =>
    Math.min(132, cardWidth()) * 1.35 +
    (textLineHeight('content-title') * 2 + textLineHeight('meta') * 2) * fontScale() +
    space('sm') +
    space('xxs') +
    32;
  const refs = new Map<string, ViewRef>();
  let list: ListRef | undefined;
  let anchor: { id: string; offset: number } | undefined;
  let frame = 0;
  let focusFrame = 0;
  let scrollRevision = 0;
  let intent:
    | {
        id: string;
        collection: string;
        owns: () => boolean;
        restorePosition: boolean;
        checked: boolean;
      }
    | undefined;
  const validIntent = () =>
    intent && !disposed && props.active && intent.collection === props.collection && intent.owns();
  const focusSource = () => {
    cancelAnimationFrame(focusFrame);
    focusFrame = requestAnimationFrame(() => {
      const owned = intent;
      if (!owned || !validIntent()) {
        intent = undefined;
        return;
      }
      if (owned.restorePosition) {
        owned.restorePosition = false;
        restore();
        focusSource();
        return;
      }
      const index = props.items.findIndex((item) => item.series_id === owned.id);
      if (index < 0) {
        intent = undefined;
        return;
      }
      const reveal = () =>
        list?.scrollToIndex({
          index: Math.floor(index / rowSize()),
          viewPosition: 0.5,
          animated: false,
        });
      const ref = refs.get(owned.id);
      if (!ref) {
        reveal();
        return;
      }
      void Promise.all([ref.measure(), list?.measure(), list?.measureScrollPosition()]).then(
        ([card, viewport, position]) => {
          if (intent !== owned || !validIntent() || refs.get(owned.id) !== ref) return;
          if (
            !card ||
            !viewport ||
            !collectionTargetVisible(
              card.pagePosition[axis()],
              card.bounds.size[dimension()],
              viewport.pagePosition[axis()],
              viewport.bounds.size[dimension()],
              6,
            )
          ) {
            if (!owned.checked) {
              owned.checked = true;
              if (card && viewport && position) {
                // Center this card within the List, whose row may be taller than its siblings.
                const offset =
                  position.offset +
                  card.pagePosition[axis()] -
                  viewport.pagePosition[axis()] -
                  (viewport.bounds.size[dimension()] - card.bounds.size[dimension()]) / 2;
                list?.scrollToIndex({
                  index: position.index,
                  viewOffset: -offset,
                  animated: false,
                });
              } else reveal();
              focusSource();
            }
            return;
          }
          intent = undefined;
          ref.focus();
        },
      );
    });
  };
  let disposed = false;
  effect(() => {
    props.onCapture?.(captureScroll);
  });
  const restore = () => {
    if (!anchor || disposed || !props.active) return;
    const index = props.items.findIndex((item) => item.series_id === anchor!.id);
    if (index >= 0)
      list?.scrollToIndex({
        index: Math.floor(index / rowSize()),
        viewOffset: -anchor.offset,
        animated: false,
      });
  };
  let previousColumns = 0;
  let wasActive = false;
  effect(() => {
    const columns = rowSize();
    if (!props.active) {
      intent = undefined;
      wasActive = false;
      return;
    }
    if (!wasActive || columns !== previousColumns) {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(restore);
    }
    previousColumns = columns;
    wasActive = true;
  });
  cleanup(() => {
    disposed = true;
    cancelAnimationFrame(frame);
    cancelAnimationFrame(focusFrame);
  });
  return (
    <List
      ref={(ref) => {
        list = ref;
      }}
      testID={props.testID}
      horizontal={shelf()}
      viewport={props.viewport ?? 'own'}
      // A parent-viewport list is scrolled by the page around it and ignores its own scroll
      // events, so the anchor is captured from the page's settled scroll instead (see `capture`).
      onScroll={parent() ? undefined : captureScroll}
      onLoadMore={props.pagination?.append}
      loadMoreThreshold={0.35}
      onLayout={({ bounds }) => {
        if (bounds.size.width > 0) width.set(bounds.size.width);
        if (bounds.size.height > 0) height.set(bounds.size.height);
        if (intent) focusSource();
      }}
      each={Array.from({ length: Math.ceil(props.items.length / rowSize()) }, (_, i) => ({
        id: props.items[i * rowSize()].series_id,
        items: props.items.slice(i * rowSize(), (i + 1) * rowSize()),
      }))}
      keyExtractor={(row) => row.id}
      // The paging action is the grid's own tail: it scrolls with the rows instead of sitting in a
      // fixed band under a window that scrolls on its own.
      footer={props.footer}
      estimatedItemSize={shelf() ? cardWidth() + 16 : cardWidth() * 1.35 + 52}
      // A parent-viewport list takes its full content height in the page scroll, so it must not
      // also claim the leftover height of a flex column: that pair collapses it to nothing. The
      // own-viewport (TV) lane is the opposite case: `flex-1` without `min-h-0` lets a tall card
      // push the list past its parent instead of scrolling inside it, which is how the filter
      // rows above it started clipping the first poster row.
      class={shelf() ? 'shrink-0' : parent() ? 'w-full' : 'flex-1 min-h-0'}
      style={{
        // Desktop fills the page column the caller already inset, so the list's own edges match the
        // heading above it. The 1100 cap this used to carry pulled the grid 8 units inboard of every
        // other page and left its right edge short of the column it claimed to fill.
        ...(props.target === 'desktop' ? { width: '100%' } : { marginHorizontal: -6 }),
        ...(shelf() ? { height: shelfHeight() } : {}),
      }}
      contentStyle={{
        gap: props.target === 'tv' ? space('md') : posterGap(),
        // Desktop rows span the page column like the heading above them; the TV scroller keeps its
        // own inset for a focused card's ring.
        paddingHorizontal: props.target === 'tv' ? 6 : undefined,
        paddingVertical: props.target === 'tv' ? 4 : 0,
      }}
    >
      {(row, index) => (
        <View
          style={
            shelf()
              ? { width: cardWidth(), paddingVertical: space('xs') }
              : props.target === 'tv'
                ? { width: '100%', paddingVertical: space('xs') }
                : { paddingVertical: space('xs') }
          }
        >
          <CardControls
            onNavigate={props.onNavigate}
            label={props.label}
            class="w-full"
            gap={props.target === 'tv' ? space('md') : posterGap()}
          >
            <Each of={Array.from({ length: rowSize() }, (_, i) => i)}>
              {(slot) => (
                <View class="flex-1">
                  <If when={row().items[slot()]}>
                    {(drama) => {
                      let ref: ViewRef | undefined;
                      effect(() => {
                        const id = drama().series_id;
                        if (ref) refs.set(id, ref);
                        if (intent?.id === id) focusSource();
                        cleanup(() => {
                          if (refs.get(id) === ref) refs.delete(id);
                        });
                      });
                      const source = () => {
                        const id = drama().series_id;
                        const position = props.items.findIndex((item) => item.series_id === id);
                        const collection = props.collection;
                        return () => {
                          if (disposed || !props.active || props.collection !== collection) return;
                          const target =
                            props.items.find((item) => item.series_id === id) ??
                            props.items[Math.min(position, props.items.length - 1)];
                          if (!target) {
                            props.onEmptyFocus?.();
                            return;
                          }
                          intent = {
                            id: target.series_id,
                            collection,
                            owns: props.focusGuard(),
                            restorePosition: true,
                            checked: false,
                          };
                          focusSource();
                        };
                      };
                      return (
                        <PosterCard
                          density={props.target === 'tv' ? 'compact' : undefined}
                          buttonRef={(node) => {
                            ref = node;
                            refs.set(drama().series_id, node);
                            if (intent?.id === drama().series_id) focusSource();
                          }}
                          testID={`${props.itemTestIDPrefix ?? 'drama'}-${drama().series_id}`}
                          // A page scroll never caps a cover: the card keeps its ratio and the
                          // reader scrolls to see the rest. Only a bounded frame has to fit the
                          // grid into the height it was given.
                          availableHeight={
                            (props.viewport ?? 'own') === 'parent'
                              ? undefined
                              : Math.max(0, height() - (props.target === 'tv' ? 16 : 32))
                          }
                          width={props.target === 'tv' ? Math.min(132, cardWidth()) : cardWidth()}
                          title={drama().title}
                          cover={drama().cover_fallback || drama().cover}
                          caption={props.caption(drama())}
                          selected={props.selected === drama().series_id}
                          onFocus={() => {
                            if (intent?.id === drama().series_id) intent = undefined;
                            const restore = source();
                            props.onSource?.(restore);
                            props.pagination?.onCardFocus(
                              props.items.length - 1 - index() * rowSize() - slot(),
                              shelf() ? 3 : rowSize() * 2,
                              restore,
                            );
                          }}
                          onPress={() => {
                            const restore = source();
                            props.onSource?.(restore);
                            props.onOpen(drama(), restore);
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
