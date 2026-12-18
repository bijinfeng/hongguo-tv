import { t } from 'nsh/i18n';
import { SettingsToggleRow } from '@hongguo/ui';
import { UpdateInlineFacts } from '../../pages/updates/UpdateInline';

import type { Store } from '../../store';
import type { Updates } from '../../updates';

/** Update preferences and facts live inside the About section's single surface. */
export function SettingsUpdates(props: { store: Store; updates: Updates }) {
  return (
    <>
      <SettingsToggleRow
        label={t('settings.updates.autoUpdate')}
        description={t('settings.updates.autoUpdateDescription')}
        rowTestID="settings-auto-updates-row"
        testID="settings-auto-updates"
        checked={props.store.settings.autoUpdate()}
        disabled={!props.store.settings.loaded()}
        tv={false}
        onChange={(checked) => props.store.settings.setAutoUpdate(checked)}
        error={
          props.store.settings.failedKey() === 'autoUpdate'
            ? props.store.settings.error()
            : undefined
        }
        onRetry={props.store.settings.retry}
        retryLabel={t('settings.action.retrySave')}
      />
      <UpdateInlineFacts updates={props.updates} />
    </>
  );
}
