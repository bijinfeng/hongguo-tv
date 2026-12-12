import { browsePagination } from '../../browse-pagination';

import type { CategoryDimension } from '../../category';
import type { Store } from '../../store';

export const discoverDimensions: { key: CategoryDimension; label: string }[] = [
  { key: 'genre', label: '类型' },
  { key: 'category_dim_theme', label: '题材' },
  { key: 'sort', label: '排序' },
];

/**
 * Discovery owns no second filter controller. This projection keeps the category resource and its
 * cursor action together while target pages decide how the filters and result lane are laid out.
 */
export function createDiscoverPageModel(store: Store) {
  const category = store.category;
  const paging = browsePagination(category, () => store.activePage('discover'));
  const hasFilters = () => Object.values(category.selection()).some(Boolean);
  const clearFilters = () => {
    store.noteFocusIntent();
    category.clear();
    store.focusPrimary();
  };
  const pending = () => category.loading() && !category.data();
  const empty = () => category.data() && !category.data()!.items.length && !category.loading();
  const emptyTitle = () =>
    category.data()?.has_more ? '本页暂无内容，可以继续浏览' : '没有找到相关短剧';
  const staleMessage = () =>
    category.error() ? '筛选未生效，仍是上一次的结果' : '正在套用新筛选…';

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
