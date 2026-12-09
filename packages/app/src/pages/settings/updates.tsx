import { Button, SettingsRow, SettingsSection, SettingsToggleRow } from '@hongguo/ui';
import { isUpdateBusy, updateStatusCopy } from '../../updates-flow';
import { UpdateInlineFacts, UpdatePrimaryButton } from '../updates/UpdateInline';

import type { ViewRef } from 'nsh';
import type { Store } from '../../store';
import type { Updates } from '../../updates';

/**
 * Update preference and the existing update flow; only hosts with an update service get it.
 * Desktop completes every operation inline in this section; TV opens the shared dialog.
 */
export function SettingsUpdates(props: { store: Store; updates: Updates; tv: boolean }) {
  const busy = () => isUpdateBusy(props.updates.phase());
  const versionText = () => {
    const version = props.updates.version();
    // While an operation runs, its title lives on the action button; the row keeps only the version.
    if (!props.tv && busy()) return version;
    return [version, updateStatusCopy(props.updates)].filter(Boolean).join(' · ');
  };
  return (
    <SettingsSection title="应用更新">
      <SettingsToggleRow
        label="自动检查更新"
        description="打开应用后检查是否有新的安装包。"
        rowTestID="settings-auto-updates-row"
        testID="settings-auto-updates"
        checked={props.store.settings.autoCheckUpdates()}
        disabled={!props.store.settings.loaded()}
        tv={props.tv}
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
        <If
          when={props.tv}
          else={<UpdatePrimaryButton updates={props.updates} focusGuard={props.store.focusGuard} />}
        >
          {() => <TvUpdateEntry store={props.store} />}
        </If>
      </SettingsRow>
      <If when={!props.tv}>
        <UpdateInlineFacts updates={props.updates} />
      </If>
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
