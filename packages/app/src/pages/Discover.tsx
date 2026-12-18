import type { JSX } from 'nsh';
import { t } from 'nsh/i18n';
import { createDiscoverPageModel, type DiscoverPageModel } from './discover/model';

import type { CollectionProps } from './collection/state';
import type { Store } from '../store';

export { createDiscoverPageModel, discoverDimensions } from './discover/model';
export type { DiscoverPageModel } from './discover/model';

/** The collection wiring every discovery view consumes; geometry and scroll ownership stay target-owned. */
export interface DiscoverPageProps extends CollectionProps {
  testID: string;
  header: () => JSX.Element;
  footer: () => JSX.Element;
}

/**
 * Shared category result wiring. Desktop and TV provide their own poster page, filters and
 * scroll frame; this keeps one category selection and one source restoration path.
 */
export function DiscoverResults(props: {
  store: Store;
  page: DiscoverPageModel;
  header: () => JSX.Element;
  footer: () => JSX.Element;
  /** The target's poster page; the element stays mounted while its props update. */
  pageView: (page: DiscoverPageProps) => JSX.Element;
}) {
  const Page = props.pageView;
  const category = props.page.category;
  return (
    <Page
      onEmptyFocus={props.store.focusPrimary}
      active={props.store.activePage('discover')}
      testID="category-results"
      collection={category.key()}
      label={t('browse.collectionLabel')}
      items={category.data()?.items ?? []}
      selected={category.selected()}
      onNavigate={props.store.noteFocusIntent}
      onSource={props.store.categorySource}
      focusGuard={props.store.focusGuard}
      caption={(drama) =>
        drama.episode_count ? t('browse.episodes', { count: drama.episode_count }) : undefined
      }
      onOpen={(drama, restore) => {
        category.selected.set(drama.series_id);
        props.store.open(drama, restore);
      }}
      header={props.header}
      footer={props.footer}
    />
  );
}

/** Shared construction helper for target-owned discovery shells. */
export function createDiscoverPage(store: Store) {
  return createDiscoverPageModel(store);
}
