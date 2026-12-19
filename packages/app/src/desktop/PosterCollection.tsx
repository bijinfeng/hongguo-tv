import { List, View } from 'nsh';
import { posterCoverHeight, space } from '../../../ui/src/index';
import { posterGap, posterGrid } from '../shell/poster-grid';
import {
  type CollectionProps,
  CollectionRow,
  CollectionViewport,
  createCollectionState,
} from '../pages/collection/state';

export interface DesktopPosterCollectionProps extends CollectionProps {
  testID?: string;
  /** Space between rows. A grid on its own keeps its column gap; a page grid has its own. */
  rowGap?: number;
  /** What a row holds beyond its cover before it measures, for rows the page has not laid out:
   * its text lines and the room around them. */
  estimatedRowExtra?: number;
}

/**
 * Desktop's grid inside the page's own scroll. The heading, filters and paging action travel
 * with the cards, so the reader scrolls content rather than a short window cut out below the
 * chrome; the list still recycles rows near the page's viewport. The page is the only scroll
 * owner: it reports the reading position through `onCapture`, and paging is its own.
 *
 * Identity, the reading anchor and focus recovery are the shared collection's.
 */
export function PosterCollection(props: DesktopPosterCollectionProps) {
  return (
    <CollectionViewport collection={props.collection}>
      <Grid {...props} />
    </CollectionViewport>
  );
}

function Grid(props: DesktopPosterCollectionProps) {
  // The page grid takes the page column's own card width, so a result lands in the same column
  // as every other grid it sits one click away from.
  const grid = () => posterGrid();
  const state = createCollectionState(props, { rowSize: () => grid().columns });
  return (
    <List
      ref={state.attachList}
      testID={props.testID}
      viewport='parent'
      onLayout={state.laidOut}
      each={state.rows()}
      keyExtractor={state.rowKey}
      footer={props.footer}
      estimatedItemSize={posterCoverHeight(grid().cardWidth) + (props.estimatedRowExtra ?? 52)}
      // A parent-viewport list takes its full content height in the page scroll, so it must not
      // also claim the leftover height of a flex column: that pair collapses it to nothing.
      class='w-full'
      // The grid fills the page column the caller already inset, so its edges match the heading
      // above it.
      style={{ width: '100%' }}
      contentStyle={{ gap: props.rowGap ?? posterGap() }}
    >
      {(row) => (
        <View style={{ paddingVertical: space('xs') }}>
          <CollectionRow
            page={props}
            state={state}
            row={row}
            gap={posterGap()}
            card={() => ({ width: grid().cardWidth })}
          />
        </View>
      )}
    </List>
  );
}
