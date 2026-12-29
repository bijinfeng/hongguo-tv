import { t } from 'nsh/i18n';

import type { Drama } from '../../../../core-client/src/index';
import type { SourceRestore } from '../../shared/page-contract';
import type { Store } from '../../store';

export const homePosterTestIDPrefix = 'home-poster';

/** The neutral catalog projection shared by target home pages; layout and failure UI are target-owned. */
export function createHomeCatalogSection(store: Pick<Store, 'homeCatalog' | 'open'>) {
  const catalog = store.homeCatalog;
  const data = () => catalog.data();
  const items = () => data()?.items ?? [];
  const unresolved = () => !data() && !catalog.error();
  const failed = () => !!catalog.error() && (!data() || catalog.stale());
  const blank = () => unresolved() || (catalog.stale() && items().length === 0);
  // While a filter settles, the previous nonempty page remains visible.
  const settledContent = () => !blank() && !failed();
  return {
    catalog,
    items,
    collection: () => `home:${catalog.key()}`,
    filtersPending: unresolved,
    filtersReady: () => !!data(),
    failed,
    blank,
    hasPosters: () => settledContent() && items().length > 0,
    empty: () => settledContent() && items().length === 0,
    countLabel: () => {
      if (failed() || items().length === 0) return '';
      return catalog.loading() && catalog.stale()
        ? t('home.catalog.updating')
        : t('home.catalog.count', { count: items().length });
    },
    failure: () => catalog.error(),
    emptyMessage: () =>
      catalog.selection().category_dim_theme || catalog.selection().genre
        ? t('home.catalog.emptyFiltered')
        : t('home.catalog.emptyUpdating'),
    retry: () => catalog.retry(),
    reset: () => catalog.clear(),
    cover: (drama: Drama) => drama.cover_fallback || drama.cover,
    caption: (drama: Drama) =>
      drama.episode_count ? t('home.catalog.episodes', { count: drama.episode_count }) : undefined,
    open: (drama: Drama, restore: SourceRestore) => store.open(drama, restore),
  };
}

export type HomeCatalogSection = ReturnType<typeof createHomeCatalogSection>;
