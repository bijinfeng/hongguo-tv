import { t } from 'nsh/i18n';
import { historyProgress, playbackTime } from '../../format';
import { dramaIdentity } from '../../content-identity';
import { dramaTitle } from '../../content-labels';
import { libraryProviderView } from '../../library-providers';

import type { FavoriteEntry, Library, LibraryKind } from '../../../../core-client/src/index';
import type { Store } from '../../store';

type Entry = Library['entries'][number];
export type LibraryItem = Entry | FavoriteEntry;
export const libraryIdentity = (entry: LibraryItem) => dramaIdentity(entry.drama);

/** Legacy hongguo rows keep their old IDs; another source qualifies the same native ID. */
export const historyItemTestID = (entry: LibraryItem, prefix = 'history') => {
  const provider = entry.drama.provider_id ?? 'hongguo';
  return provider === 'hongguo'
    ? `${prefix}-${entry.drama.series_id}`
    : `${prefix}-${provider}-${entry.drama.series_id}`;
};

export const historyLabel = (entry: LibraryItem, provider?: string) => {
  const body = (() => {
    if ('favorite_at' in entry) {
      return t('history.label.favorite', { title: dramaTitle(entry.drama.title) });
    }
    const title = dramaTitle(entry.drama.title);
    const episode = entry.episode ?? 0;
    if (episode > 0) {
      return entry.completed
        ? t('history.label.completedEpisode', { title, episode })
        : t('history.label.watchingEpisode', {
          title,
          episode,
          time: playbackTime(entry.position),
        });
    }
    return entry.completed
      ? t('history.label.completed', { title })
      : t('history.label.watching', { title, time: playbackTime(entry.position) });
  })();
  return provider ? `${provider} · ${body}` : body;
};

export const libraryTabs = () => [
  { value: 'history', title: t('history.title') },
  { value: 'favorites', title: t('favorites.title') },
];

type HistorySource = Pick<
  Store,
  | 'libraryKind'
  | 'setLibraryKind'
  | 'library'
  | 'account'
  | 'entries'
  | 'favorites'
  | 'historyManagement'
  | 'favoritesManagement'
  | 'providerName'
  | 'providerAvailable'
  | 'settingsPage'
>;

/**
 * Read-only history/favorites projections and explicit commands over the Store's committed owner.
 * The caller supplies the source filter; no selection, confirmation, route lifetime or return
 * policy is retained here. Store controllers remain the only owners of requests and write jobs.
 */
export function createHistoryPageModel(props: { store: HistorySource }) {
  const category = () => props.store.libraryKind();
  const favorites = () => category() === 'favorites';
  const allEntries = (): LibraryItem[] =>
    favorites() ? props.store.favorites() : props.store.entries();
  const owner = () => props.store.library()?.owner_id ?? '';
  const ownerReady = () =>
    !!props.store.library()
    && !!props.store.account()
    && (props.store.account()?.owner_id ?? '') === owner();
  const management = () =>
    favorites() ? props.store.favoritesManagement : props.store.historyManagement;
  const operation = () => {
    const job = management().operation();
    return job?.ownerId === owner() ? job : undefined;
  };
  const busy = () =>
    [props.store.historyManagement.operation(), props.store.favoritesManagement.operation()]
      .some((job) => job?.ownerId === owner() && job?.status !== 'complete');
  const otherBusy = () => busy() && (!operation() || operation()?.status === 'complete');
  const retryLabel = () =>
    operation()?.status === 'unresolved'
      ? favorites() ? t('favorites.operation.confirmResult') : t('history.operation.confirmResult')
      : t('library.operation.retryRemaining', { count: operation()?.remainingIds.length ?? 0 });
  const operationMessage = () => {
    const job = operation();
    if (!job || job.status === 'complete') return '';
    if (job.status === 'pending') {
      return favorites()
        ? t('favorites.operation.pending', {
          completed: job.completedIds.length,
          total: job.ids.length,
        })
        : t('history.operation.pending', {
          completed: job.completedIds.length,
          total: job.ids.length,
        });
    }
    if (job.status === 'unresolved') {
      return favorites() ? t('favorites.operation.unresolved') : t('history.operation.unresolved');
    }
    return favorites()
      ? t('favorites.operation.partial', {
        completed: job.completedIds.length,
        remaining: job.remainingIds.length,
      })
      : t('history.operation.partial', {
        completed: job.completedIds.length,
        remaining: job.remainingIds.length,
      });
  };
  return {
    category,
    favorites,
    allEntries,
    providerView: (source: string) =>
      libraryProviderView(allEntries(), source, (id) => props.store.providerName(id)),
    owner,
    ownerReady,
    operation,
    busy,
    otherBusy,
    retryLabel,
    operationMessage,
    identity: libraryIdentity,
    providerName: (entry: LibraryItem) => props.store.providerName(entry.drama.provider_id),
    sourceAvailable: (entry: LibraryItem) => props.store.providerAvailable(entry.drama.provider_id),
    openSourceSettings: () => props.store.settingsPage(),
    changeKind: (kind: LibraryKind) => props.store.setLibraryKind(kind),
    removeRecords: (ids: readonly string[]) => management().remove(ids),
    clearRecords: () => management().clear(),
    retryOperation: (jobId: number) => management().retry(jobId),
  };
}

export type HistoryPageModel = ReturnType<typeof createHistoryPageModel>;

/** What a record says: its title, saved position and, when known, how far in it is. */
export function historyRowSummaryValues(entry: LibraryItem) {
  const progress = 'favorite_at' in entry ? undefined : entry;
  return {
    title: dramaTitle(entry.drama.title),
    progress,
    progressLabel: progress ? historyProgress(progress) : undefined,
  };
}
