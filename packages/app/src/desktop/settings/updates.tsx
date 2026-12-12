import { SettingsRow, SettingsSection, SettingsToggleRow } from '@hongguo/ui';
import { isUpdateBusy, updateStatusCopy } from '../../updates-flow';
import { UpdateInlineFacts, UpdatePrimaryButton } from '../../pages/updates/UpdateInline';

import type { Store } from '../../store';
import type { Updates } from '../../updates';

/** Desktop updates: the whole flow completes inline in this section. */
export function SettingsUpdates(props: { store: Store; updates: Updates }) {
  const busy = () => isUpdateBusy(props.updates.phase());
  const versionText = () => {
    const version = props.updates.version();
    // While an operation runs, its title lives on the action button; the row keeps only the version.
    if (busy()) return version;
    return [version, updateStatusCopy(props.updates)].filter(Boolean).join(' · ');
  };
  return (
    <SettingsSection title="应用更新">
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
      <SettingsRow label="应用版本" value={versionText()} testID="settings-version-row">
        <UpdatePrimaryButton updates={props.updates} focusGuard={props.store.focusGuard} />
      </SettingsRow>
      <UpdateInlineFacts updates={props.updates} />
    </SettingsSection>
  );
}
