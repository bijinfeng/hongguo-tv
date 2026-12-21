import { t } from 'nsh/i18n';
import { cleanup, effect, signal, untracked } from 'nsh';
import {
  captureRequest,
  type SearchHistory,
  type SearchHistoryChange,
} from '../../core-client/src/index';
import { errorMessage } from './error-messages';
import { type LocalizedText, resolveText } from './i18n';
import { reportFailure } from './diagnostics';

/** One mounted installation's keyword reads and ordered committed writes. */
export function createRecentSearches(
  request: ReturnType<typeof captureRequest>,
  active: () => boolean,
) {
  const data = signal<SearchHistory | undefined>(undefined);
  const loading = signal(false);
  const saving = signal(false);
  const errorState = signal<LocalizedText | undefined>(undefined);
  let revision = 0;
  let disposed = false;
  let abort: AbortController | undefined;
  let latest: SearchHistoryChange | undefined;
  const failed = signal<SearchHistoryChange | undefined>(undefined);
  let writes = Promise.resolve();
  const cancelRead = () => {
    abort?.abort();
    abort = undefined;
    loading.set(false);
  };
  const load = async () => {
    cancelRead();
    const owned = revision;
    const controller = new AbortController();
    abort = controller;
    const owns = () => !disposed && owned === revision && !controller.signal.aborted;
    loading.set(true);
    try {
      await writes;
      if (!owns()) return;
      const next = await request<SearchHistory>('/api/v1/search/history', controller.signal);
      if (owns()) {
        data.set(next);
        if (!failed()) errorState.set(undefined);
      }
    } catch (cause) {
      if (owns()) {
        console.warn('搜索记录加载失败', cause);
        reportFailure('storage', '读取搜索记录', cause);
        errorState.set(errorMessage(cause, 'errors.operation.searchHistoryLoad'));
      }
    } finally {
      if (owns()) loading.set(false);
    }
  };
  const change = (action: SearchHistoryChange) => {
    revision++;
    cancelRead();
    const owned = revision;
    failed.set(undefined);
    latest = action;
    errorState.set(undefined);
    saving.set(true);
    writes = writes.then(async () => {
      try {
        const next = await request<SearchHistory>('/api/v1/search/history', undefined, action);
        // Serialized successful commits remain usable even if the following intent fails.
        if (!disposed) data.set(next);
        if (!disposed && owned === revision) errorState.set(undefined);
      } catch (cause) {
        if (!disposed && owned === revision) {
          failed.set(action);
          console.warn('搜索记录写入失败', cause);
          reportFailure('storage', '保存搜索记录', cause);
          errorState.set(
            errorMessage(
              cause,
              action.action === 'clear'
                ? 'search.history.operationClear'
                : 'search.history.operationSave',
            ),
          );
        }
      } finally {
        if (!disposed && owned === revision) saving.set(false);
      }
    });
    return writes;
  };
  effect(() => {
    const on = active();
    untracked(() => {
      if (on) void load();
      else cancelRead();
    });
  });
  cleanup(() => {
    disposed = true;
    cancelRead();
  });
  return {
    items: () => data()?.items ?? [],
    ready: () => data() !== undefined,
    loading,
    saving,
    clearing: () => saving() && latest?.action === 'clear',
    clearError: () => (failed()?.action === 'clear' ? resolveText(errorState()) : ''),
    error: () => resolveText(errorState()),
    add: (query: string) => change({ action: 'add', query }),
    clear: () => change({ action: 'clear' }),
    retryLabel: () =>
      failed()?.action === 'clear'
        ? t('search.history.retryClear')
        : failed()
        ? t('search.history.retrySave')
        : t('search.history.retryLoad'),
    retry: () => (failed() ? change(failed()!) : load()),
    drain: () => writes,
  };
}
