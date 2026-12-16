import { Button } from 'nsh-longbridge';
import { SettingsToggleRow } from '@hongguo/ui';
import { updateStatusCopy } from '../../updates-flow';

import type { ViewRef } from 'nsh';
import type { Store } from '../../store';
import type { Updates } from '../../updates';

/** The About row carries the compact state while the shared dialog owns the whole flow. */
export function updateVersionText(updates: Updates): string {
  const version = updates.version();
  return [version, updateStatusCopy(updates)].filter(Boolean).join(' · ');
}

export function SettingsUpdates(props: { store: Store }) {
  return (
    <SettingsToggleRow
      label="自动更新"
      description="新版本会自动下载并交给系统安装，系统授权或重启时由你确认。"
      rowTestID="settings-auto-updates-row"
      testID="settings-auto-updates"
      checked={props.store.settings.autoUpdate()}
      disabled={!props.store.settings.loaded()}
      tv
      onChange={(checked) => props.store.settings.setAutoUpdate(checked)}
      error={
        props.store.settings.failedKey() === 'autoUpdate' ? props.store.settings.error() : undefined
      }
      onRetry={props.store.settings.retry}
      retryLabel="重试保存"
    />
  );
}

/** The TV entry keeps the compact row; the dialog owns the whole flow. */
export function TvUpdateEntry(props: { store: Store }) {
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
