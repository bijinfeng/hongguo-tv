import { t } from 'nsh/i18n';
import { createBrowseCursor } from '../../browse-pagination';

import type { CategoryDimension } from '../../category';
import type { Store } from '../../store';

export const discoverDimensions: { key: CategoryDimension; label: string }[] = [
  {
    key: 'genre',
    get label() {
      return t('category.dimension.genre');
    },
  },
  {
    key: 'category_dim_theme',
    get label() {
      return t('category.dimension.theme');
    },
  },
  {
    key: 'sort',
    get label() {
      return t('category.dimension.sort');
    },
  },
];

/**
 * Discovery owns no second filter controller. This projection keeps the category resource and its
 * cursor action together while target pages decide how the filters and result lane are laid out.
 */
export function createDiscoverPageModel(store: Store) {
  const category = store.category;
  // The shared model owns one domain cursor; target pages bind their own loading and feedback UI.
  const paging = createBrowseCursor(category, () => store.activePage('discover'));
  const hasFilters = () => Object.values(category.selection()).some(Boolean);
  const clearFilters = () => category.clear();
  const pending = () => category.loading() && !category.data();
  const empty = () => category.data() && !category.data()!.items.length && !category.loading();
  const emptyTitle = () =>
    category.data()?.has_more ? t('browse.emptyPage') : t('browse.emptyTitle');
  const staleMessage = () => (category.error() ? t('browse.staleError') : t('browse.applying'));

  return {
    category,
    paging,
    hasFilters,
    clearFilters,
    pending,
    empty,
    emptyTitle,
    staleMessage,
  };
}

export type DiscoverPageModel = ReturnType<typeof createDiscoverPageModel>;
