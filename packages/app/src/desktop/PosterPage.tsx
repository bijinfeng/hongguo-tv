import type { JSX } from 'nsh';
import { PageScroll } from './PageScroll';
import { PosterCollection } from './PosterCollection';

import type { scrollPagination } from '../browse-pagination';
import type { CollectionProps } from '../pages/collection/state';

/** Space between the rows of a page grid: narrower than the gap between the cards in a row. */
export const POSTER_PAGE_ROW_GAP = 12;
/** What a page-grid row holds beyond its cover before it measures: two text lines and the room
 * the page gives a row. */
const ESTIMATED_ROW_EXTRA = 84;

export interface DesktopPosterPageProps extends Omit<CollectionProps, 'footer' | 'onCapture'> {
  /** The grid's test id; the page's own is `pageTestID` when a page needs both. */
  testID?: string;
  pageTestID?: string;
  /** Page chrome: heading, filters, pending and failure states. */
  header?: () => JSX.Element;
  /** Content after the grid, travelling with the cards: the paging action. */
  footer?: () => JSX.Element;
  scrollPagination?: ReturnType<typeof scrollPagination>;
  /** Desktop content frame, matching the shared content column. */
  frame?: { top?: number; bottom?: number; gap?: number };
}

/**
 * A Desktop poster page: one page scroll, as NSH documents for "one page scroll containing page
 * chrome and one or more long lists". The heading, filters and paging action travel with the
 * cards, and the list still recycles rows near the page's viewport.
 *
 * The page owns the scroll and every scroll setting. The grid reports and restores its reading
 * position through the list's own `measureScrollPosition` / `scrollToIndex`, which still resolve
 * against the list's content inside a parent viewport, and both run once, when a gesture settles.
 */
export function PosterPage(props: DesktopPosterPageProps) {
  let captureGrid: (() => void) | undefined;
  return (
    <PageScroll
      testID={props.pageTestID ?? props.testID}
      top={props.frame?.top}
      bottom={props.frame?.bottom}
      gap={props.frame?.gap}
      // The grid starts over with a new collection; the page scroll is what returns to the top.
      resetKey={props.collection}
      // The page reports the reader's position once a gesture settles: one layout read per drag,
      // not one per frame.
      onScrollSettled={() => captureGrid?.()}
      pagination={props.scrollPagination}
    >
      {props.header?.()}
      <PosterCollection
        active={props.active}
        items={props.items}
        collection={props.collection}
        label={props.label}
        testID={props.testID ? `${props.testID}-grid` : undefined}
        itemTestIDPrefix={props.itemTestIDPrefix}
        selected={props.selected}
        onNavigate={props.onNavigate}
        focusGuard={props.focusGuard}
        caption={props.caption}
        onOpen={props.onOpen}
        onSource={props.onSource}
        onEmptyFocus={props.onEmptyFocus}
        onCapture={(capture) => {
          captureGrid = capture;
        }}
        rowGap={POSTER_PAGE_ROW_GAP}
        estimatedRowExtra={ESTIMATED_ROW_EXTRA}
      />
      {props.footer?.()}
    </PageScroll>
  );
}
