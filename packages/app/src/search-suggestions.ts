import { cleanup, effect, locale, signal, untracked } from 'nsh';
import { t } from 'nsh/i18n';
import {
  type captureRequest,
  type SearchSuggestion,
  type SearchSuggestions,
} from '../../core-client/src/index';
import { suggestionInput } from './search-input';
import { type LocalizedText, resolveText, text } from './i18n';
import { HONGGUO_PROVIDER_ID, validActorId, validSeriesId } from './content-identity';
import { reportFailure } from './diagnostics';

const itemProvider = (item: SearchSuggestion) => item.provider_id ?? HONGGUO_PROVIDER_ID;
export const suggestionAction = (item: SearchSuggestion) =>
  item.kind === 'short_play_actor' && validActorId(itemProvider(item), item.actor_id)
    ? 'actor'
    : item.kind === 'short_play_name'
        && item.drama
        && validSeriesId(itemProvider(item), item.drama.series_id)
    ? 'drama'
    : 'query';
export const suggestionIdentity = (item: SearchSuggestion) => {
  const action = suggestionAction(item);
  return `${itemProvider(item)}:${action}:${
    action === 'actor' ? item.actor_id : action === 'drama' ? item.drama!.series_id : item.name
  }`;
};
/** Hongguo keeps the established handle; another source qualifies the same native value. */
export const suggestionTestID = (item: SearchSuggestion) => {
  const action = suggestionAction(item);
  const native = action === 'actor'
    ? item.actor_id
    : action === 'drama'
    ? item.drama!.series_id
    : item.name;
  const value = `suggestion-${action}:${native}`;
  return itemProvider(item) === HONGGUO_PROVIDER_ID
    ? value
    : `suggestion-${itemProvider(item)}-${action}:${native}`;
};

/** Upstream metadata plus the localized episode count; whole phrases stay in the catalog. */
export function suggestionMeta(item: SearchSuggestion): string | undefined {
  const meta = item.meta?.trim();
  const count = item.episode_count;
  if (count === undefined) return meta || undefined;
  const episodes = t('search.suggestions.episodeCount', {
    count: new Intl.NumberFormat(locale()).format(count),
  });
  return meta ? t('search.suggestions.metaWithEpisodes', { meta, episodes }) : episodes;
}

/** One input interaction; a response can act only while it still owns the current draft. */
export function createSearchSuggestions(
  request: ReturnType<typeof captureRequest>,
  draft: () => string,
  active: () => boolean,
  provider: () => string | undefined = () => undefined,
) {
  const engaged = signal(false);
  const composing = signal(false);
  const data = signal<SearchSuggestions | undefined>(undefined);
  const loading = signal(false);
  const errorState = signal<LocalizedText | undefined>(undefined);
  const refresh = signal(0);
  let cached: { query: string; provider?: string; data: SearchSuggestions } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort: AbortController | undefined;
  let generation = 0;
  let disposed = false;
  const eligible = () => active() && engaged() && !composing() && !!suggestionInput(draft());
  const cancel = () => {
    generation++;
    clearTimeout(timer);
    timer = undefined;
    abort?.abort();
    abort = undefined;
    loading.set(false);
  };
  effect(() => {
    const raw = draft();
    const query = suggestionInput(raw);
    const providerId = provider();
    const available = active();
    const enabled = engaged();
    const marked = composing();
    void refresh();
    untracked(() => {
      cancel();
      if (cached?.query !== query || cached.provider !== providerId) {
        cached = undefined;
        data.set(undefined);
        errorState.set(undefined);
      }
      if (!available) engaged.set(false);
      if (!available || !enabled || marked || !query) return;
      if (cached) {
        data.set(cached.data);
        return;
      }
      const owned = generation;
      timer = setTimeout(async () => {
        timer = undefined;
        const controller = new AbortController();
        abort = controller;
        const owns = () =>
          !disposed
          && owned === generation
          && !controller.signal.aborted
          && raw === draft()
          && providerId === provider()
          && eligible();
        loading.set(true);
        errorState.set(undefined);
        try {
          const result = await request<SearchSuggestions>(
            `/api/v1/search/suggestions?q=${encodeURIComponent(query)}${
              providerId ? `&provider_id=${encodeURIComponent(providerId)}` : ''
            }`,
            controller.signal,
          );
          if (!owns()) return;
          const seen = new Set<string>();
          const current = {
            items: result.items.filter((item) => {
              const identity = suggestionIdentity(item);
              if (seen.has(identity)) return false;
              seen.add(identity);
              return true;
            }),
          };
          cached = { query, ...(providerId ? { provider: providerId } : {}), data: current };
          data.set(current);
        } catch (cause) {
          if (owns()) {
            console.warn('建议加载失败', cause);
            reportFailure('catalog', '加载搜索建议', cause);
            errorState.set(text('search.suggestions.loadError'));
          }
        } finally {
          if (owns()) {
            loading.set(false);
            abort = undefined;
          }
        }
      }, 240);
    });
  });
  cleanup(() => {
    disposed = true;
    cancel();
  });
  return {
    composing,
    loading,
    error: () => resolveText(errorState()),
    items: () => data()?.items ?? [],
    open: () => eligible() && (data() !== undefined || loading() || !!errorState()),
    focus() {
      engaged.set(true);
    },
    dismiss() {
      cancel();
      engaged.set(false);
    },
    composition(value: boolean) {
      if (value) cancel();
      composing.set(value);
    },
    retry() {
      cached = undefined;
      data.set(undefined);
      engaged.set(true);
      refresh.update((n) => n + 1);
    },
    owns: (item: SearchSuggestion) =>
      eligible() && !loading() && (data()?.items.includes(item) ?? false),
  };
}
