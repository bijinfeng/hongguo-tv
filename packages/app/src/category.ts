import { batch, cleanup, effect, lifecycle, signal, untracked } from 'nsh';
import { windowVisible } from './window-visibility';
import { t } from 'nsh/i18n';
import type {
  captureRequest,
  CategoryFilterRow,
  CategoryResult,
} from '../../core-client/src/index';
import { errorMessage } from './error-messages';
import { reportFailure } from './diagnostics';
import { type LocalizedText, resolveText, text } from './i18n';
import { dramaIdentity, HONGGUO_PROVIDER_ID, providerId, validSeriesId } from './content-identity';

type Selection = { genre: string; category_dim_theme: string; sort: string };
export type CategoryChoice = { value: string; title: string };
export type CategoryDimension = keyof Selection;
const empty = (): Selection => ({ genre: '', category_dim_theme: '', sort: '' });
const dimensions: CategoryDimension[] = ['genre', 'category_dim_theme', 'sort'];

/** Page-owned, read-only category pages; hidden owners retain completed data, never pending work. */
export function createCategory(
  request: ReturnType<typeof captureRequest>,
  active: () => boolean,
  provider: () => string = () => HONGGUO_PROVIDER_ID,
  registerProviderSync: (sync: () => void) => void = () => {},
) {
  const selection = signal(empty());
  const data = signal<CategoryResult | undefined>(undefined);
  const dataKey = signal<string | undefined>(undefined);
  const rows = signal<CategoryFilterRow[]>([]);
  const loading = signal(false);
  const errorState = signal<LocalizedText | undefined>(undefined);
  const selected = signal('');
  const providerState = signal(provider());
  const snapshots = new Map<
    string,
    {
      selection: Selection;
      data?: CategoryResult;
      dataKey?: string;
      rows: CategoryFilterRow[];
      selected: string;
    }
  >();
  let abort: AbortController | undefined;
  let revision = 0;
  let disposed = false;
  const key = () => JSON.stringify([providerState(), selection()]);
  // `inactive` is visible (another window has focus), so it still reads: the reader is looking at
  // this page and must not sit on a skeleton until they click it. Only `background` cancels.
  const enabled = () => active() && windowVisible(lifecycle()) && !disposed;
  const cancel = () => {
    revision++;
    abort?.abort();
    abort = undefined;
    loading.set(false);
  };
  const syncProvider = () => {
    const next = provider();
    const current = providerState();
    if (next === current) return;
    snapshots.set(current, {
      selection: selection(),
      data: data(),
      dataKey: dataKey(),
      rows: rows(),
      selected: selected(),
    });
    const restored = snapshots.get(next);
    batch(() => {
      cancel();
      providerState.set(next);
      selection.set(restored?.selection ?? empty());
      data.set(restored?.data);
      dataKey.set(restored?.dataKey);
      rows.set(restored?.rows ?? []);
      selected.set(restored?.selected ?? '');
      errorState.set(undefined);
    });
  };
  registerProviderSync(syncProvider);
  const choices = (dimension: CategoryDimension): CategoryChoice[] => {
    const options = rows().find((row) => row.type === dimension)?.options ?? [];
    if (dimension === 'genre') {
      return [
        { value: '', title: t('category.filter.all') },
        ...options.flatMap((option) =>
          option.id === 'short_play'
            ? [{ value: option.id, title: t('category.genre.liveAction') }]
            : option.id === 'comic_series'
            ? [{ value: option.id, title: t('category.genre.comic') }]
            : []
        ),
      ];
    }
    if (dimension === 'sort') {
      return [
        { value: '', title: t('category.sort.comprehensive') },
        ...(['online_time', 'hot_score'] as const).flatMap((id) =>
          options.some((option) => option.id === id)
            ? [
              {
                value: id,
                title: id === 'online_time' ? t('category.sort.latest') : t('category.sort.hot'),
              },
            ]
            : []
        ),
      ];
    }
    return [
      { value: '', title: t('category.filter.all') },
      ...options.map((o) => ({ value: o.id, title: o.label })),
    ];
  };
  const read = async (more = false) => {
    if (!enabled() || loading() || (more && !data()?.has_more)) return;
    // A continuation pages from the page it started with. When the visible page answers an older
    // selection, paging from its cursor would merge old-filter cards into the new answer.
    if (more && data() !== undefined && dataKey() !== key()) return;
    const prior = more ? data() : undefined;
    const offset = prior?.next_offset ?? 0;
    if (more && (!Number.isInteger(offset) || offset < 1 || offset > 100000)) {
      errorState.set(text('category.error.invalidPage'));
      return;
    }
    const owner = ++revision;
    const controller = new AbortController();
    abort = controller;
    const owns = () => owner === revision && !controller.signal.aborted && enabled();
    const source = providerState();
    const params = new URLSearchParams({ ...selection(), selectors: more ? '0' : '1' });
    if (source !== HONGGUO_PROVIDER_ID) params.set('provider_id', source);
    const requestKey = key();
    if (prior) {
      params.set('offset', String(offset));
      params.set('session_id', prior.session_id);
      params.set(
        'shown',
        prior.items
          .slice(-128)
          .map((item) => item.series_id)
          .join(','),
      );
    }
    loading.set(true);
    errorState.set(undefined);
    try {
      const next = await request<CategoryResult>(`/api/v1/category?${params}`, controller.signal);
      if (!owns()) return;
      if (
        !Array.isArray(next?.items)
        || (next.filters !== undefined && !Array.isArray(next.filters))
        || typeof next.has_more !== 'boolean'
        || typeof next.session_id !== 'string'
        || !Number.isInteger(next.next_offset)
        || next.next_offset < 0
        || next.next_offset > 100000
        || (next.has_more && next.next_offset <= offset)
      ) {
        throw new Error('分类数据无效，请重试。');
      }
      const normalized = next.items.map((item) => ({
        ...item,
        provider_id: item.provider_id ?? source,
      }));
      if (
        normalized.some(
          (item) => providerId(item) !== source || !validSeriesId(source, item.series_id),
        )
      ) {
        throw new Error('分类来源与响应不一致，请重试。');
      }
      const seen = new Set(prior?.items.map(dramaIdentity));
      const added = normalized.filter((item) => {
        const identity = dramaIdentity(item);
        if (seen.has(identity)) return false;
        seen.add(identity);
        return true;
      });
      batch(() => {
        if (!more || next.filters?.length) {
          const retained = more
            ? rows()
            : rows().flatMap((row) => {
              const chosen = selection()[row.type as CategoryDimension];
              const option = row.options.find((o) => o.id === chosen);
              return option ? [{ ...row, options: [option] }] : [];
            });
          const merged = new Map(retained.map((row) => [row.type, row]));
          for (const row of next.filters ?? []) {
            const chosen = selection()[row.type as CategoryDimension];
            const priorOption = rows()
              .find((r) => r.type === row.type)
              ?.options.find((o) => o.id === chosen);
            merged.set(
              row.type,
              priorOption && !row.options.some((o) => o.id === chosen)
                ? { ...row, options: [...row.options, priorOption] }
                : row,
            );
          }
          rows.set([...merged.values()]);
        }
        data.set({ ...next, items: [...(prior?.items ?? []), ...added] });
        dataKey.set(requestKey);
      });
    } catch (failure) {
      if (owns()) {
        console.warn('分类加载失败', failure);
        reportFailure('catalog', '加载分类', failure);
        errorState.set(errorMessage(failure, 'errors.operation.load'));
      }
    } finally {
      if (owns()) {
        abort = undefined;
        loading.set(false);
      }
    }
  };
  effect(() => {
    const on = enabled();
    if (!on) {
      untracked(cancel);
      return;
    }
    // A first page, or a changed selection whose previous page stays visible until the new one lands.
    const behind = data() !== undefined && dataKey() !== key();
    const loaded = data() !== undefined;
    const busy = loading();
    const failed = errorState() !== undefined;
    if ((!loaded || behind) && !busy && !failed) untracked(() => void read());
  });
  cleanup(() => {
    disposed = true;
    cancel();
  });
  const select = (next: Selection) => {
    batch(() => {
      cancel();
      if (next.genre !== selection().genre) {
        rows.set(rows().filter((r) => r.type !== 'category_dim_theme'));
      }
      selection.set(next);
      // Keep the previous page visible while the new query loads; `dataKey` marks it stale.
      selected.set('');
      errorState.set(undefined);
    });
  };
  return {
    selection,
    provider: () => providerState(),
    data,
    loading,
    error: () => resolveText(errorState()),
    selected,
    key,
    /** True while the visible page still answers an earlier selection. */
    stale: () => data() !== undefined && dataKey() !== key(),
    choices,
    change(dimension: CategoryDimension, value: string) {
      if (
        !dimensions.includes(dimension)
        || !choices(dimension).some((o) => o.value === value)
        || selection()[dimension] === value
      ) {
        return;
      }
      select({
        ...selection(),
        [dimension]: value,
        ...(dimension === 'genre' ? { category_dim_theme: '' } : {}),
      });
    },
    clear() {
      select(empty());
    },
    retry() {
      // A failed continuation retries the same cursor; a failed selection change re-reads the first
      // page instead of paging from the stale offset.
      return read(data() !== undefined && dataKey() === key());
    },
    loadMore() {
      return read(true);
    },
  };
}
