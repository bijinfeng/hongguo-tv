import { t } from 'nsh/i18n';
import { View } from 'nsh';
import { SettingsSection, SettingsToggleRow, tvSpace } from '../../../../ui/src/index';
import { diagnosticsAvailable } from '../../diagnostics';
import { SettingsPlaybackDiagnostics } from '../../pages/settings/playback-diagnostics';

import type { Store } from '../../store';

/**
 * Diagnostics reporting is off until the user turns it on, and only hosts that can receive a
 * report show the row: elsewhere the switch would promise something nothing implements.
 */
export function SettingsDiagnostics(props: { store: Store }) {
  const settings = props.store.settings;
  return (
    <View style={{ gap: tvSpace('section') }}>
      <If when={diagnosticsAvailable()}>
        <SettingsSection title={t('settings.diagnostics.title')}>
          <SettingsToggleRow
            label={t('settings.diagnostics.send')}
            description={t('settings.diagnostics.sendDescription')}
            rowTestID='settings-diagnostics-row'
            testID='settings-diagnostics'
            checked={settings.diagnosticsReporting()}
            disabled={!settings.loaded()}
            tv
            onChange={(checked) => {
              void settings.setDiagnosticsReporting(checked);
            }}
            error={settings.failedKey() === 'diagnosticsReporting' ? settings.error() : undefined}
          />
        </SettingsSection>
      </If>
      <SettingsPlaybackDiagnostics store={props.store} />
    </View>
  );
}
