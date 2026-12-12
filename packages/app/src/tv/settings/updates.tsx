import { Button, SettingsRow, SettingsSection, SettingsToggleRow } from '@hongguo/ui';
import { updateStatusCopy } from '../../updates-flow';

import type { ViewRef } from 'nsh';
import type { Store } from '../../store';
import type { Updates } from '../../updates';

/** TV updates: the compact row opens the shared dialog, which owns the whole flow. */
export function SettingsUpdates(props: { store: Store; updates: Updates }) {
  const versionText = () => {
    const version = props.updates.version();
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
        tv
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
        <TvUpdateEntry store={props.store} />
      </SettingsRow>
    </SettingsSection>
  );
}

/** The TV entry keeps the compact row; the dialog owns the whole flow. */
function TvUpdateEntry(props: { store: Store }) {
  let entry: ViewRef | undefined;
  return (
    <Button
      testID="settings-check-updates"
      ref={(ref) => {
        entry = ref;
      }}

      variant="ghost"
      size="sm"
      onPress={() => props.store.openUpdateDialog(() => entry?.focus())}
      accessibilityLabel="检查更新"
    >
      {'检查更新'}
    </Button>
  );
}
