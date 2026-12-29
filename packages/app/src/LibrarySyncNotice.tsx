import { t } from 'nsh/i18n';
import { observeAccountLibraryState } from './account-library-observer';
import type { Store } from './store';

/** Shared committed sync status only; each target owns feedback and its navigation action. */
export function createLibrarySyncNotice(props: { store: Store; active: boolean }) {
  observeAccountLibraryState(props.store, () => props.active);
  const sync = () => props.store.account()?.sync;
  const visible = () =>
    props.store.account()?.logged_in
    && (sync()?.state === 'error'
      || sync()?.state === 'syncing'
      || sync()?.state === 'pending'
      || !!sync()?.pending);
  const message = () =>
    sync()?.state === 'error'
      ? t('library.sync.failedNotice')
      : sync()?.pending
      ? t('library.sync.pendingNotice', { count: sync()?.pending ?? 0 })
      : t('library.sync.inProgress');
  return { visible, message, error: () => sync()?.state === 'error' };
}
