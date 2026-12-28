import { t } from 'nsh/i18n';
import { Select } from 'nsh-ui';
import { SettingsDivider, SettingsRow, SettingsToggleRow } from '../../../../ui/src/index';
import { updateContentTimingOptions } from '../../pages/settings/content';
import { UpdateInlineFacts } from '../../pages/updates/UpdateInline';

import type { UpdateContentTiming } from '../../settings';
import type { Store } from '../../store';
import type { Updates } from '../../updates';

/** Update preferences and facts live inside the About section's single surface. */
export function SettingsUpdates(props: { store: Store; updates: Updates }) {
  const settings = props.store.settings;
  return (
    <>
      <SettingsRow
        label={t('settings.updates.contentTiming')}
        testID='settings-update-content-timing-row'
        error={settings.failedKey() === 'updateContentTiming' ? settings.error() : undefined}
        onRetry={settings.retry}
        retryLabel={t('settings.action.retrySave')}
      >
        <Select
          value={settings.updateContentTiming()}
          disabled={!settings.loaded()}
          onChange={(event) =>
            settings.setUpdateContentTiming((event.value as UpdateContentTiming) ?? 'after')}
          testID='settings-update-content-timing'
          style={{ minWidth: 200 }}
          accessibilityLabel={t('settings.updates.contentTiming')}
          items={updateContentTimingOptions().map((option) => ({
            value: option.value,
            title: option.label,
          }))}
        />
      </SettingsRow>
      <SettingsDivider testID='settings-update-content-timing-divider' />
      <SettingsToggleRow
        label={t('settings.updates.autoUpdate')}
        description={t('settings.updates.autoUpdateDescription')}
        rowTestID='settings-auto-updates-row'
        testID='settings-auto-updates'
        checked={settings.autoUpdate()}
        disabled={!settings.loaded()}
        tv={false}
        onChange={(checked) => settings.setAutoUpdate(checked)}
        error={settings.failedKey() === 'autoUpdate'
          ? settings.error()
          : undefined}
        onRetry={settings.retry}
        retryLabel={t('settings.action.retrySave')}
      />
      <UpdateInlineFacts updates={props.updates} />
    </>
  );
}
