import { List, View, fontScale, signal } from 'nsh';
import { compactPosterWidth, posterCoverHeight, space, textLineHeight } from '@hongguo/ui';
import { tvColumns } from '../shell/tv-layout';
import { measureLaneTarget } from '../pages/collection/lane-target';
import {
  CollectionRow,
  CollectionViewport,
  createCollectionState,
  type CollectionProps,
} from '../pages/collection/state';

import type { BrowsePagination } from '../browse-pagination';

export interface TvPosterCollectionProps extends CollectionProps {
  /** TV lays more results in fewer, wider cards so an answer stays readable across the room. */
  density?: 'collection' | 'search';
  /** `grid` fills a bounded lane with columns; `shelf` is one horizontal row; `page` is a
   * vertical grid inside the page's own scroll, without a second vertical scroller. Defaults to
   * `grid`. */
  layout?: 'grid' | 'shelf' | 'page';
  testID?: string;
  /** The cursor owner the lane asks for the next page as focus nears its end. */
  pagination?: BrowsePagination;
}

/**
 * TV's own scrolling lane: a poster grid or a horizontal shelf that the remote scrolls inside its
 * frame, so the chrome above it stays put. Identity, the reading anchor and focus recovery are
 * the shared collection's; this view owns the lane's geometry, its scrolling and its cursor.
 */
export function PosterCollection(props: TvPosterCollectionProps) {
  return (
    <CollectionViewport collection={props.collection}>
      <Lane {...props} />
    </CollectionViewport>
  );
}

function Lane(props: TvPosterCollectionProps) {
  const width = signal(0);
  const height = signal(0);
  const shelf = () => props.layout === 'shelf';
  const page = () => props.layout === 'page';
  const columns = () => tvColumns(props.density ?? 'collection', width() - 12);
  const cardWidth = () => Math.max(1, (width() - 12 - 16 * Math.max(0, columns() - 1)) / columns());
  const rowSize = () => (shelf() ? 1 : columns());
  const axis = () => (shelf() ? 'x' : 'y');
  const shelfHeight = () =>
    posterCoverHeight(compactPosterWidth(cardWidth())) +
    (textLineHeight('content-title') * 2 + textLineHeight('meta') * 2) * fontScale() +
    space('sm') +
    space('xxs') +
    32;
  const state = createCollectionState(
    props,
    page()
      ? { rowSize }
      : {
          rowSize,
          layout: axis,
          measureTarget: (card, list) => measureLaneTarget(card, list, axis()),
        },
  );
  // The lane only reports proximity. The page's cursor still decides whether to append.
  const onCardFocus = (remaining: number, restore: () => void) =>
    props.pagination?.onCardFocus(remaining, shelf() ? 3 : rowSize() * 2, restore);
  return (
    <List
      ref={state.attachList}
      testID={props.testID}
      horizontal={shelf()}
      viewport={page() ? 'parent' : 'own'}
      onScroll={page() ? undefined : state.capture}
      onLoadMore={props.pagination?.append}
      loadMoreThreshold={0.35}
      onLayout={({ bounds }) => {
        if (bounds.size.width > 0) width.set(bounds.size.width);
        if (bounds.size.height > 0) height.set(bounds.size.height);
        state.laidOut();
      }}
      each={state.rows()}
      keyExtractor={state.rowKey}
      // The paging action is the lane's own tail: it scrolls with the rows instead of sitting in
      // a fixed band under a window that scrolls on its own.
      footer={props.footer}
      estimatedItemSize={shelf() ? cardWidth() + 16 : posterCoverHeight(cardWidth()) + 52}
      // `flex-1` without `min-h-0` lets a tall card push the list past its parent instead of
      // scrolling inside it, which is how the filter rows above it started clipping the first
      // poster row.
      class={shelf() ? 'shrink-0' : page() ? 'w-full' : 'flex-1 min-h-0'}
      style={{ marginHorizontal: -6, ...(shelf() ? { height: shelfHeight() } : {}) }}
      // The scroller keeps its own inset for a focused card's ring.
      contentStyle={{ gap: space('md'), paddingHorizontal: 6, paddingVertical: 4 }}
    >
      {(row) => (
        <View
          style={
            shelf()
              ? { width: cardWidth(), paddingVertical: space('xs') }
              : { width: '100%', paddingVertical: space('xs') }
          }
        >
          <CollectionRow
            page={props}
            state={state}
            row={row}
            onCardFocus={onCardFocus}
            gap={space('md')}
            card={() => ({
              width: page() ? cardWidth() : compactPosterWidth(cardWidth()),
              density: 'compact',
              // Only a bounded frame has to fit the grid into the height it was given.
              availableHeight: page() ? undefined : Math.max(0, height() - 16),
            })}
          />
        </View>
      )}
    </List>
  );
}
