import type { JSX } from 'nsh';
import { PageFrame } from './PageFrame';
import { tvSpace } from '../../../ui/src/index';
import { PosterCollection } from './PosterCollection';

import type { BrowsePagination } from '../browse-pagination';
import type { CollectionProps } from '../pages/collection/state';

export interface TvPosterPageProps extends CollectionProps {
  /** The lane's test id; the page's own is `pageTestID` when a page needs both. */
  testID?: string;
  pageTestID?: string;
  /** Page chrome above the lane: heading, filters, pending and failure states. */
  header?: () => JSX.Element;
  /** The lane's frame; only the gap between chrome and lane is the page's own. */
  tvFrame?: { top?: number; bottom?: number; gap?: number; inset?: number };
  /** The cursor owner the lane asks for the next page. */
  pagination?: BrowsePagination;
}

/**
 * A TV poster page: the chrome sits above a lane that scrolls on its own. With a cursor, the
 * paging action is the lane's tail and travels with its cards; without one, the footer follows
 * the lane as the page's own last entry.
 */
export function PosterPage(props: TvPosterPageProps) {
  return (
    <PageFrame
      testID={props.pageTestID}
      top={props.tvFrame?.top}
      bottom={props.tvFrame?.bottom}
      inset={props.tvFrame?.inset}
      gap={props.tvFrame?.gap ?? tvSpace('page')}
    >
      {props.header?.()}
      <PosterCollection
        active={props.active}
        items={props.items}
        collection={props.collection}
        label={props.label}
        testID={props.testID}
        itemTestIDPrefix={props.itemTestIDPrefix}
        selected={props.selected}
        onNavigate={props.onNavigate}
        focusGuard={props.focusGuard}
        caption={props.caption}
        onOpen={props.onOpen}
        onSource={props.onSource}
        onEmptyFocus={props.onEmptyFocus}
        pagination={props.pagination}
        footer={props.pagination && props.items.length > 0 ? props.footer : undefined}
      />
      <If when={!props.pagination || props.items.length === 0}>{props.footer?.()}</If>
    </PageFrame>
  );
}
