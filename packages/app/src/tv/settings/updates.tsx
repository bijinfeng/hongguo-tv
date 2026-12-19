import { t } from 'nsh/i18n';
import { Button } from 'nsh-longbridge';
import { focusClass, SettingsToggleRow } from '../../../../ui/src/index';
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
      label={t('settings.updates.autoUpdate')}
      description={t('settings.updates.autoUpdateDescriptionTv')}
      rowTestID='settings-auto-updates-row'
      testID='settings-auto-updates'
      checked={props.store.settings.autoUpdate()}
      disabled={!props.store.settings.loaded()}
      tv
      onChange={(checked) => props.store.settings.setAutoUpdate(checked)}
      error={props.store.settings.failedKey() === 'autoUpdate'
        ? props.store.settings.error()
        : undefined}
      onRetry={props.store.settings.retry}
      retryLabel={t('settings.action.retrySave')}
    />
  );
}

/** The TV entry keeps the compact row; the dialog owns the whole flow. */
export function TvUpdateEntry(props: { store: Store }) {
  let entry: ViewRef | undefined;
  return (
    <Button
      class={focusClass()}
      testID='settings-check-updates'
      ref={(ref) => {
        entry = ref;
      }}
      variant='ghost'
      size='sm'
      onPress={() => props.store.openUpdateDialog(() => entry?.focus())}
      accessibilityLabel={t('settings.updates.check')}
    >
      {t('settings.updates.check')}
    </Button>
  );
}
