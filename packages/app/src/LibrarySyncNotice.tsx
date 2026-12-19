import { t } from 'nsh/i18n';
import { Notice } from '../../ui/src/index';
import { observeAccountLibraryState } from './account-library-observer';

import type { Store } from './store';

/** A committed local membership never implies a completed cloud round. */
export function LibrarySyncNotice(props: { store: Store; active: boolean; testID: string }) {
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
  return (
    <If when={visible()}>
      <Notice
        testID={props.testID}
        message={message()}
        error={sync()?.state === 'error'}
        retryLabel={t('library.sync.view')}
        retry={() => {
          props.store.accountPage();
          props.store.restoreFocus();
        }}
      />
    </If>
  );
}
