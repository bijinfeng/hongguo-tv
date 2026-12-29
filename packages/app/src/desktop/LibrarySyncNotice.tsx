import { t } from 'nsh/i18n';
import { Notice } from '../../../ui/src/desktop';
import { createLibrarySyncNotice } from '../LibrarySyncNotice';
import type { Store } from '../store';

export function LibrarySyncNotice(props: { store: Store; active: boolean; testID: string }) {
  const notice = createLibrarySyncNotice(props);
  return (
    <If when={notice.visible()}>
      <Notice
        testID={props.testID}
        message={notice.message()}
        error={notice.error()}
        retryLabel={t('library.sync.view')}
        retry={() => {
          props.store.accountPage();
          props.store.restoreFocus();
        }}
      />
    </If>
  );
}
