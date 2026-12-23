import { View } from 'nsh';
import { t } from 'nsh/i18n';
import { ToggleGroup, ToggleGroupItem } from 'nsh-longbridge';
import {
  SettingsDivider,
  SettingsRow,
  SettingsSection,
  SettingsToggleRow,
  tvFocusClass,
  tvSpace,
} from '../../../../ui/src/index';
import { playbackRateOptions } from '../../pages/settings/content';
import { PlaybackShortcuts } from '../../pages/settings/playback-shortcuts';

import type { Store } from '../../store';
import type { PlaybackRate } from '../../settings';

/** TV playback: row-sized switches and rates; quiet watching belongs to the desktop window. */
export function SettingsPlayback(props: { store: Store }) {
  const settings = props.store.settings;
  /** Only a write failure is this row's; a read failure stays in the page notice. */
  const rowError = (key: 'autoplayNext' | 'rememberPosition' | 'defaultRate') =>
    settings.failedKey() === key ? settings.error() : undefined;
  return (
    <View style={{ gap: tvSpace('section') }}>
      <SettingsSection title={t('settings.playback.title')}>
        <SettingsToggleRow
          label={t('settings.playback.autoplayNext')}
          rowTestID='settings-autoplay-row'
          testID='settings-autoplay'
          checked={settings.autoplayNext()}
          disabled={!settings.loaded()}
          tv
          onChange={(checked) => settings.setAutoplayNext(checked)}
          error={rowError('autoplayNext')}
          onRetry={settings.retry}
          retryLabel={t('settings.action.retrySave')}
        />
        <SettingsDivider testID='settings-autoplay-divider' />
        <SettingsToggleRow
          label={t('settings.playback.rememberPosition')}
          rowTestID='settings-remember-row'
          testID='settings-remember'
          checked={settings.rememberPosition()}
          disabled={!settings.loaded()}
          tv
          onChange={(checked) => settings.setRememberPosition(checked)}
          error={rowError('rememberPosition')}
          onRetry={settings.retry}
          retryLabel={t('settings.action.retrySave')}
        />
        <SettingsDivider testID='settings-remember-divider' />
        <SettingsRow
          label={t('settings.playback.defaultRate')}
          testID='settings-rate-row'
          error={rowError('defaultRate')}
          onRetry={settings.retry}
          retryLabel={t('settings.action.retrySave')}
        >
          <ToggleGroup
            value={[settings.defaultRate()]}
            onChange={({ value }) => {
              if (value[0] !== undefined) settings.setDefaultRate(value[0] as PlaybackRate);
            }}
            accessibilityLabel={t('settings.playback.defaultRate')}
            disabled={!settings.loaded()}
            testID='settings-rate'
          >
            <Each of={playbackRateOptions()} key={(option) => option.value}>
              {(option) => (
                <ToggleGroupItem
                  class={tvFocusClass('chip')}
                  value={option().value}
                  disabled={!settings.loaded()}
                  testID={`settings-rate-${option().value}`}
                >
                  {option().label}
                </ToggleGroupItem>
              )}
            </Each>
          </ToggleGroup>
        </SettingsRow>
      </SettingsSection>
      <PlaybackShortcuts store={props.store} />
    </View>
  );
}
