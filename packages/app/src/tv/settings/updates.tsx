import { t } from 'nsh/i18n';
import { Button } from 'nsh-ui';
import { SettingsToggleRow, tvFocusClass } from '../../../../ui/src/tv';
import { updateStatusCopy } from '../../updates-flow';

import { cleanup, type ViewRef } from 'nsh';
import { useTvPresentation } from '../presentation';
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
      onChange={(checked) => props.store.settings.setAutoUpdate(checked)}
      error={props.store.settings.failedKey() === 'autoUpdate'
        ? props.store.settings.error()
        : undefined}
      onRetry={props.store.settings.retry}
      retryLabel={t('settings.action.retrySave')}
    />
  );
}

/** The TV entry uses the default remote-sized control; the dialog owns the whole flow. */
export function TvUpdateEntry(_props: { store: Store }) {
  const presentation = useTvPresentation();
  let entry: ViewRef | undefined;
  cleanup(() => {
    entry = undefined;
  });
  return (
    <Button
      class={tvFocusClass()}
      testID='settings-check-updates'
      ref={(ref) => {
        entry = ref;
      }}
      variant='ghost'
      onPress={() => presentation.openUpdateDialog(() => entry?.focus())}
      accessibilityLabel={t('settings.updates.check')}
    >
      {t('settings.updates.check')}
    </Button>
  );
}
