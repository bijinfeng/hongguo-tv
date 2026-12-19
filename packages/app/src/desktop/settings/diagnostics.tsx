import { t } from 'nsh/i18n';
import { SettingsSection, SettingsToggleRow } from '../../../../ui/src/index';
import { diagnosticsAvailable } from '../../diagnostics';

import type { Store } from '../../store';

/**
 * Diagnostics reporting is off until the user turns it on, and only hosts that can receive a
 * report show the row: elsewhere the switch would promise something nothing implements.
 */
export function SettingsDiagnostics(props: { store: Store }) {
  const settings = props.store.settings;
  return (
    <If when={diagnosticsAvailable()}>
      <SettingsSection title={t('settings.diagnostics.title')}>
        <SettingsToggleRow
          label={t('settings.diagnostics.send')}
          description={t('settings.diagnostics.sendDescription')}
          rowTestID='settings-diagnostics-row'
          testID='settings-diagnostics'
          checked={settings.diagnosticsReporting()}
          disabled={!settings.loaded()}
          tv={false}
          onChange={(checked) => {
            void settings.setDiagnosticsReporting(checked);
          }}
          error={settings.failedKey() === 'diagnosticsReporting' ? settings.error() : undefined}
        />
      </SettingsSection>
    </If>
  );
}
