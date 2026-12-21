import { batch, cleanup, effect, signal, untracked } from 'nsh';
import { t } from 'nsh/i18n';
import {
  aggregateSearch,
  type AggregateSearchGroup,
  type captureRequest,
  continueAggregateSearch,
  CoreError,
  type Drama,
  type ProviderDescriptor,
  type SearchResult,
} from '../../core-client/src/index';
import { dramaIdentity, providerId } from './content-identity';
import { errorMessage } from './error-messages';
import { type LocalizedText, resolveText, text } from './i18n';
import { reportFailure } from './diagnostics';
import type { ProviderRegistryState } from './provider-registry';

export type SearchMode = 'legacy' | 'aggregate';
export type SearchGroupState = 'loading' | 'ok' | 'failed' | 'unsupported';

/** One source lane with its own cursor, failure and recovery. */
export interface SearchProviderGroup {
  providerId: string;
  displayName: string;
  routeId?: string;
  items: Drama[];
  cursor?: string;
  hasMore: boolean;
  state: SearchGroupState;
  error?: string;
  retryable: boolean;
  loading: boolean;
  loadingMore: boolean;
  moreError?: string;
}

type StoredSearchProviderGroup = Omit<SearchProviderGroup, 'error' | 'moreError'> & {
  error?: LocalizedText;
  moreError?: LocalizedText;
};

const fallbackProvider = { provider_id: 'hongguo', display_name: '红果' };

const hasUsableRoute = (provider: ProviderDescriptor) =>
  provider.routes.some((route) => route.enabled);

const normalizeItems = (provider: string, items: Drama[]) => {
  const seen = new Set<string>();
  const normalized: Drama[] = [];
  for (const item of items) {
    if (!item || typeof item.series_id !== 'string' || !item.series_id) continue;
    const value = item.provider_id ? item : { ...item, provider_id: provider };
    if (providerId(value) !== provider) continue;
    const identity = dramaIdentity(value);
    if (seen.has(identity)) continue;
    seen.add(identity);
    normalized.push(value);
  }
  return normalized;
};

const groupFailure = (): LocalizedText => text('search.groupFailed');

const validServerGroup = (
  group: AggregateSearchGroup,
  expected: ProviderDescriptor,
): StoredSearchProviderGroup => {
  if (
    !group
    || group.provider_id !== expected.provider_id
    || !Array.isArray(group.items)
    || typeof group.has_more !== 'boolean'
    || !['ok', 'unsupported', 'failed'].includes(group.state)
  ) {
    throw new CoreError('搜索来源数据无效，请重试。', 'SEARCH_GROUP_INVALID', 502);
  }
  const state: SearchGroupState = group.state;
  const cursor = group.has_more && typeof group.next_cursor === 'string' && group.next_cursor
    ? group.next_cursor
    : undefined;
  if (state === 'ok' && group.has_more && !cursor) {
    throw new CoreError('搜索分页数据无效，请重试。', 'SEARCH_PAGE_INVALID', 502);
  }
  return {
    providerId: group.provider_id,
    displayName: group.display_name?.trim() || expected.display_name,
    ...(group.route_id ? { routeId: group.route_id } : {}),
    items: normalizeItems(group.provider_id, group.items),
    cursor,
    hasMore: state === 'ok' && group.has_more && !!cursor,
    state,
    ...(state === 'ok' ? {} : { error: groupFailure() }),
    retryable: state === 'failed' && (group.error?.retryable ?? true),
    loading: false,
    loadingMore: false,
  };
};

const missingGroup = (expected: ProviderDescriptor): StoredSearchProviderGroup => ({
  providerId: expected.provider_id,
  displayName: expected.display_name,
  items: [],
  hasMore: false,
  state: 'failed',
  error: text('search.sourceNoStatus'),
  retryable: true,
  loading: false,
  loadingMore: false,
});

export function createProviderSearch(options: {
  request: ReturnType<typeof captureRequest>;
  query: () => string;
  providers: () => ProviderDescriptor[];
  registryState: () => ProviderRegistryState;
}) {
  const scope = signal('all');
  const scopeNotice = signal<LocalizedText | undefined>(undefined);
  const mode = signal<SearchMode>('legacy');
  const groups = signal<StoredSearchProviderGroup[]>([]);
  const single = signal<SearchResult | undefined>(undefined);
  const loading = signal(false);
  const globalError = signal<unknown>(undefined);
  const loadedKey = signal('');
  const committedKey = signal('');
  let generation = 0;
  let initialAbort: AbortController | undefined;
  const continuationAborts = new Map<string, AbortController>();
  let disposed = false;

  const searchable = () =>
    options
      .providers()
      .filter(
        (provider) => provider.enabled && provider.capabilities.search && hasUsableRoute(provider),
      );
  const effectiveScope = () => {
    const available = searchable();
    if (available.length <= 1) return 'all';
    const selected = scope();
    return selected === 'all' || available.some((provider) => provider.provider_id === selected)
      ? selected
      : 'all';
  };
  const key = () => {
    const available = searchable();
    if (available.length <= 1) {
      return `${options.query()}\u0000legacy\u0000${available[0]?.provider_id ?? ''}`;
    }
    // Source tabs only switch the visible slice of one aggregate answer; scope is not a query key.
    return `${options.query()}\u0000aggregate\u0000${
      available
        .map((provider) => provider.provider_id)
        .join(',')
    }`;
  };
  const clearCursors = () => {
    initialAbort?.abort();
    initialAbort = undefined;
    for (const abort of continuationAborts.values()) abort.abort();
    continuationAborts.clear();
  };
  const cancel = () => {
    generation++;
    clearCursors();
    loading.set(false);
  };
  const updateGroup = (
    provider: string,
    update: (group: StoredSearchProviderGroup) => StoredSearchProviderGroup,
  ) => {
    groups.set(groups().map((group) => (group.providerId === provider ? update(group) : group)));
  };
  const clearBusy = () => {
    if (!groups().some((group) => group.loading || group.loadingMore)) return;
    groups.set(
      groups().map((group) => ({
        ...group,
        loading: false,
        loadingMore: false,
      })),
    );
  };
  const resolveGroup = (group: StoredSearchProviderGroup): SearchProviderGroup => {
    const { error, moreError, ...rest } = group;
    return {
      ...rest,
      ...(error !== undefined ? { error: resolveText(error) } : {}),
      ...(moreError !== undefined ? { moreError: resolveText(moreError) } : {}),
    };
  };
  const allVisibleGroups = (): SearchProviderGroup[] => {
    const q = options.query();
    if (!q) return [];
    if (globalError() && committedKey() !== key()) return [];
    return groups().map(resolveGroup);
  };
  const visibleGroups = (): SearchProviderGroup[] => {
    const selected = effectiveScope();
    const all = allVisibleGroups();
    return selected === 'all' ? all : all.filter((group) => group.providerId === selected);
  };
  const resultItems = (): Drama[] => {
    if (!options.query()) return [];
    const current = visibleGroups();
    const rows = current.reduce((max, group) => Math.max(max, group.items.length), 0);
    const items: Drama[] = [];
    for (let index = 0; index < rows; index += 1) {
      for (const group of current) {
        const drama = group.items[index];
        if (drama) items.push(drama);
      }
    }
    return items;
  };
  const singleGroup = () =>
    visibleGroups().find((group) => group.providerId === singleProvider().provider_id);
  const singleProvider = (): Pick<ProviderDescriptor, 'provider_id' | 'display_name'> =>
    searchable()[0] ?? fallbackProvider;

  const validateLegacy = (
    value: SearchResult,
    expected: Pick<ProviderDescriptor, 'provider_id' | 'display_name'>,
    priorOffset = 0,
    continuation = false,
  ): SearchResult => {
    if (
      !value
      || !Array.isArray(value.items)
      || typeof value.has_more !== 'boolean'
      || (value.has_more && (typeof value.cursor !== 'string' || !value.cursor))
    ) {
      throw new CoreError('搜索分页数据无效，请重试。', 'SEARCH_PAGE_INVALID', 502);
    }
    const source = expected.provider_id === 'hongguo' ? 'app' : undefined;
    if (source && value.source !== source) {
      throw new CoreError('搜索分页数据无效，请重试。', 'SEARCH_PAGE_INVALID', 502);
    }
    if (value.provider_id && value.provider_id !== expected.provider_id) {
      throw new CoreError('搜索来源与响应不一致，请重试。', 'SEARCH_PROVIDER_MISMATCH', 502);
    }
    const offset = Number.isInteger(value.next_offset) ? value.next_offset : 0;
    if (
      offset < 0 || offset > 100000 || (continuation && value.has_more && offset <= priorOffset)
    ) {
      throw new CoreError('搜索分页数据无效，请重试。', 'SEARCH_PAGE_INVALID', 502);
    }
    return {
      ...value,
      provider_id: expected.provider_id,
      items: normalizeItems(expected.provider_id, value.items),
      next_offset: offset,
    };
  };

  const legacyRequest = async (
    term: string,
    expected: Pick<ProviderDescriptor, 'provider_id' | 'display_name'>,
    abort: AbortSignal,
    cursor?: string,
  ) => {
    const params = new URLSearchParams({ q: term });
    if (expected.provider_id === 'hongguo') params.set('source', 'app');
    else params.set('provider_id', expected.provider_id);
    if (cursor) params.set('cursor', cursor);
    const result = await options.request<SearchResult>(`/api/v1/search?${params}`, abort);
    return validateLegacy(result, expected, single()?.next_offset ?? 0, !!cursor);
  };

  const legacyGroup = (
    result: SearchResult,
    provider: Pick<ProviderDescriptor, 'provider_id' | 'display_name'>,
  ): StoredSearchProviderGroup => ({
    providerId: provider.provider_id,
    displayName: provider.display_name,
    items: result.items,
    ...(result.cursor ? { cursor: result.cursor } : {}),
    hasMore: result.has_more,
    state: 'ok',
    retryable: false,
    loading: false,
    loadingMore: false,
  });

  const start = async (term: string) => {
    const owner = ++generation;
    clearCursors();
    clearBusy();
    const available = searchable();
    const useAggregate = available.length > 1;
    const requestKey = key();
    loadedKey.set(requestKey);
    mode.set(useAggregate ? 'aggregate' : 'legacy');
    loading.set(true);
    globalError.set(undefined);
    single.set(useAggregate ? undefined : single());
    const controller = new AbortController();
    initialAbort = controller;
    try {
      if (useAggregate) {
        const selected = available;
        const result = await aggregateSearch(term, 'all', controller.signal);
        if (owner !== generation || controller.signal.aborted || disposed) return;
        if (
          !result
          || !Array.isArray(result.groups)
          || !['ok', 'partial', 'failed'].includes(result.state)
        ) {
          throw new CoreError('聚合搜索数据无效，请重试。', 'SEARCH_GROUP_INVALID', 502);
        }
        const byProvider = new Map(result.groups.map((group) => [group.provider_id, group]));
        if (byProvider.size !== result.groups.length) {
          throw new CoreError('聚合搜索数据无效，请重试。', 'SEARCH_GROUP_INVALID', 502);
        }
        const normalized = selected.map((provider) => {
          const group = byProvider.get(provider.provider_id);
          return group ? validServerGroup(group, provider) : missingGroup(provider);
        });
        batch(() => {
          groups.set(normalized);
          single.set(undefined);
          committedKey.set(requestKey);
        });
      } else {
        const provider = singleProvider();
        const result = await legacyRequest(term, provider, controller.signal);
        if (owner !== generation || controller.signal.aborted || disposed) return;
        batch(() => {
          single.set(result);
          groups.set([legacyGroup(result, provider)]);
          committedKey.set(requestKey);
        });
      }
    } catch (failure) {
      if (owner !== generation || controller.signal.aborted || disposed) return;
      console.warn('搜索失败', failure);
      reportFailure('catalog', '搜索', failure);
      globalError.set(failure);
    } finally {
      if (owner === generation && !disposed) {
        if (initialAbort === controller) initialAbort = undefined;
        loading.set(false);
      }
    }
  };

  effect(() => {
    const term = options.query();
    const keyNow = key();
    // Search waits for the host's source snapshot so the first query does not fire once for a
    // guessed default and again after the real Provider list arrives.
    const registryState = options.registryState();
    const alreadyLoaded = loadedKey() === keyNow;
    untracked(() => {
      if (!term) {
        cancel();
        loadedKey.set('');
        committedKey.set('');
        groups.set([]);
        single.set(undefined);
        globalError.set(undefined);
        return;
      }
      if (registryState === 'idle' || registryState === 'loading') {
        loading.set(true);
        return;
      }
      if (alreadyLoaded) return;
      void start(term);
    });
  });
  cleanup(() => {
    disposed = true;
    cancel();
  });

  const loadSingleMore = async () => {
    const current = single();
    const group = singleGroup();
    if (
      mode() !== 'legacy'
      || !current?.has_more
      || !group?.cursor
      || group.loadingMore
      || loading()
    ) {
      return;
    }
    const owner = generation;
    const requestKey = key();
    const controller = new AbortController();
    continuationAborts.set('legacy', controller);
    updateGroup(group.providerId, (value) => ({
      ...value,
      loadingMore: true,
      moreError: undefined,
    }));
    try {
      const next = await legacyRequest(
        options.query(),
        singleProvider(),
        controller.signal,
        group.cursor,
      );
      if (owner !== generation || controller.signal.aborted || disposed || requestKey !== key()) {
        return;
      }
      const seen = new Set(current.items.map(dramaIdentity));
      const added = next.items.filter((item) => {
        const identity = dramaIdentity(item);
        if (seen.has(identity)) return false;
        seen.add(identity);
        return true;
      });
      const hasMore = next.has_more && added.length > 0;
      const merged: SearchResult = {
        ...next,
        items: [...current.items, ...added],
        has_more: hasMore,
        cursor: hasMore ? next.cursor : undefined,
      };
      batch(() => {
        single.set(merged);
        updateGroup(group.providerId, (value) => ({
          ...value,
          items: merged.items,
          cursor: merged.cursor,
          hasMore,
          loadingMore: false,
          moreError: undefined,
        }));
      });
    } catch (failure) {
      if (owner === generation && !controller.signal.aborted && !disposed) {
        console.warn('搜索追加失败', failure);
        updateGroup(group.providerId, (value) => ({
          ...value,
          loadingMore: false,
          moreError: errorMessage(failure, 'errors.operation.load'),
        }));
      }
    } finally {
      if (continuationAborts.get('legacy') === controller) continuationAborts.delete('legacy');
    }
  };

  const loadGroupPage = async (provider: string) => {
    const group = groups().find((value) => value.providerId === provider);
    if (
      mode() !== 'aggregate'
      || !group
      || group.loading
      || group.loadingMore
      || !group.hasMore
      || !group.cursor
    ) {
      return;
    }
    const owner = generation;
    const requestKey = key();
    const controller = new AbortController();
    continuationAborts.set(provider, controller);
    updateGroup(provider, (value) => ({ ...value, loadingMore: true, moreError: undefined }));
    try {
      const next = await continueAggregateSearch(
        options.query(),
        provider,
        group.cursor,
        controller.signal,
      );
      if (owner !== generation || controller.signal.aborted || disposed || requestKey !== key()) {
        return;
      }
      const descriptor = searchable().find((value) => value.provider_id === provider) ?? {
        provider_id: provider,
        display_name: group.displayName,
      };
      const normalized = validServerGroup(next, descriptor as ProviderDescriptor);
      if (normalized.state !== 'ok') {
        updateGroup(provider, (value) => ({
          ...value,
          loadingMore: false,
          moreError: normalized.error ?? text('search.groupFailed'),
        }));
        return;
      }
      const seen = new Set(group.items.map(dramaIdentity));
      const added = normalized.items.filter((item) => {
        const identity = dramaIdentity(item);
        if (seen.has(identity)) return false;
        seen.add(identity);
        return true;
      });
      const hasMore = normalized.hasMore && added.length > 0;
      updateGroup(provider, (value) => ({
        ...value,
        items: [...value.items, ...added],
        cursor: hasMore ? normalized.cursor : undefined,
        hasMore,
        loadingMore: false,
        moreError: undefined,
      }));
    } catch (failure) {
      if (owner === generation && !controller.signal.aborted && !disposed) {
        console.warn('搜索来源续页失败', failure);
        updateGroup(provider, (value) => ({
          ...value,
          loadingMore: false,
          moreError: errorMessage(failure, 'errors.operation.load'),
        }));
      }
    } finally {
      if (continuationAborts.get(provider) === controller) continuationAborts.delete(provider);
    }
  };

  const retryInitialGroup = async (provider: string) => {
    const expected = searchable().find((value) => value.provider_id === provider);
    if (!expected || mode() !== 'aggregate' || loading()) return;
    const owner = generation;
    const requestKey = key();
    const controller = new AbortController();
    continuationAborts.set(provider, controller);
    updateGroup(provider, (value) => ({
      ...value,
      loading: true,
      error: undefined,
      moreError: undefined,
    }));
    try {
      const result = await aggregateSearch(options.query(), [provider], controller.signal);
      if (owner !== generation || controller.signal.aborted || disposed || requestKey !== key()) {
        return;
      }
      if (!result || !Array.isArray(result.groups) || !result.groups.length) {
        throw new CoreError('搜索来源数据无效，请重试。', 'SEARCH_GROUP_INVALID', 502);
      }
      updateGroup(provider, () => validServerGroup(result.groups[0], expected));
    } catch (failure) {
      if (owner === generation && !controller.signal.aborted && !disposed) {
        updateGroup(provider, (value) => ({
          ...value,
          loading: false,
          state: 'failed',
          error: errorMessage(failure, 'errors.operation.search'),
          retryable: true,
        }));
      }
    } finally {
      if (continuationAborts.get(provider) === controller) continuationAborts.delete(provider);
    }
  };

  const providerOptions = () => [
    { value: 'all', title: t('search.allSourcesShort') },
    ...searchable().map((provider) => ({
      value: provider.provider_id,
      title: provider.display_name,
    })),
  ];

  return {
    scope: () => effectiveScope(),
    setScope(value: string) {
      const allowed = value === 'all'
        || searchable().some((provider) => provider.provider_id === value);
      if (!allowed || effectiveScope() === value) return;
      scopeNotice.set(undefined);
      scope.set(value);
    },
    scopeNotice: () => resolveText(scopeNotice()),
    providerOptions,
    mode: () => mode(),
    grouped: () => mode() === 'aggregate',
    groups: visibleGroups,
    setScopeReset(providerName?: string) {
      if (providerName) {
        scopeNotice.set(text('search.sourceFallback', { provider: providerName }));
      }
      scope.set('all');
    },
    allFailed: () => {
      const current = visibleGroups();
      return (
        options.query() !== ''
        && mode() === 'aggregate'
        && !loading()
        && current.length > 0
        && current.every((group) => group.state !== 'ok')
      );
    },
    state: () => {
      if (!options.query()) return 'idle' as const;
      if (globalError()) return 'error' as const;
      if (loading()) return 'loading' as const;
      if (visibleGroups().length) return 'ready' as const;
      return 'loading' as const;
    },
    loading: () => loading(),
    error: () => globalError(),
    stale: () => !!committedKey() && committedKey() !== key(),
    catalog: () => {
      const current = visibleGroups();
      return current.length
        ? {
          provider_id: current[0]?.providerId,
          items: resultItems(),
          has_more: current.some((group) => group.hasMore),
          next_offset: single()?.next_offset ?? 0,
          ...(single()?.cursor ? { cursor: single()!.cursor } : {}),
        }
        : undefined;
    },
    single: () => single(),
    loadMore: () => {
      if (mode() !== 'aggregate') return loadSingleMore();
      const pending = visibleGroups()
        .filter((group) => group.hasMore && !!group.cursor && !group.loadingMore)
        .map((group) => loadGroupPage(group.providerId));
      return Promise.all(pending).then(() => undefined);
    },
    loadingMore: () => visibleGroups().some((group) => group.loadingMore),
    moreError: () => {
      if (mode() === 'legacy') return singleGroup()?.moreError ?? '';
      const failed = visibleGroups().filter((group) => !!group.moreError);
      return failed
        .map((group) =>
          t('search.sourceErrorLine', {
            provider: group.displayName,
            message: group.moreError ?? '',
          })
        )
        .join(' ');
    },
    loadGroupPage,
    retryGroup(provider: string) {
      const group = groups().find((value) => value.providerId === provider);
      if (!group) return;
      if (group.moreError || (group.hasMore && group.cursor)) {
        void loadGroupPage(provider);
        return;
      }
      void retryInitialGroup(provider);
    },
    refetch() {
      if (!options.query()) return;
      loadedKey.set('');
    },
  };
}

export type ProviderSearch = ReturnType<typeof createProviderSearch>;
