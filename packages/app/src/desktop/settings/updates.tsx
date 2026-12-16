import { SettingsToggleRow } from '@hongguo/ui';
import { UpdateInlineFacts } from '../../pages/updates/UpdateInline';

import type { Store } from '../../store';
import type { Updates } from '../../updates';

/** Update preferences and facts live inside the About section's single surface. */
export function SettingsUpdates(props: { store: Store; updates: Updates }) {
  return (
    <>
      <SettingsToggleRow
        label="自动检查更新"
        rowTestID="settings-auto-updates-row"
        testID="settings-auto-updates"
        checked={props.store.settings.autoCheckUpdates()}
        disabled={!props.store.settings.loaded()}
        tv={false}
        onChange={(checked) => props.store.settings.setAutoCheckUpdates(checked)}
        error={
          props.store.settings.failedKey() === 'autoCheckUpdates'
            ? props.store.settings.error()
            : undefined
        }
        onRetry={props.store.settings.retry}
        retryLabel="重试保存"
      />
      <UpdateInlineFacts updates={props.updates} />
    </>
  );
}
