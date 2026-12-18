import { ToggleGroup, ToggleGroupItem } from 'nsh-longbridge';
import { SettingsDivider, SettingsRow, SettingsSection, SettingsToggleRow } from '@hongguo/ui';
import { playbackRateOptions } from '../../pages/settings/content';

import type { Store } from '../../store';
import type { PlaybackRate } from '../../settings';

/** TV playback: row-sized switches and rates; quiet watching belongs to the desktop window. */
export function SettingsPlayback(props: { store: Store }) {
  const settings = props.store.settings;
  /** Only a write failure is this row's; a read failure stays in the page notice. */
  const rowError = (key: 'autoplayNext' | 'rememberPosition' | 'defaultRate') =>
    settings.failedKey() === key ? settings.error() : undefined;
  return (
    <SettingsSection title="播放">
      <SettingsToggleRow
        label="自动播放下一集"
        rowTestID="settings-autoplay-row"
        testID="settings-autoplay"
        checked={settings.autoplayNext()}
        disabled={!settings.loaded()}
        tv
        onChange={(checked) => settings.setAutoplayNext(checked)}
        error={rowError('autoplayNext')}
        onRetry={settings.retry}
        retryLabel="重试保存"
      />
      <SettingsDivider testID="settings-autoplay-divider" />
      <SettingsToggleRow
        label="记住播放位置"
        rowTestID="settings-remember-row"
        testID="settings-remember"
        checked={settings.rememberPosition()}
        disabled={!settings.loaded()}
        tv
        onChange={(checked) => settings.setRememberPosition(checked)}
        error={rowError('rememberPosition')}
        onRetry={settings.retry}
        retryLabel="重试保存"
      />
      <SettingsDivider testID="settings-remember-divider" />
      <SettingsRow
        label="默认倍速"
        testID="settings-rate-row"
        error={rowError('defaultRate')}
        onRetry={settings.retry}
        retryLabel="重试保存"
      >
        <ToggleGroup
          value={[settings.defaultRate()]}
          onChange={({ value }) => {
            if (value[0] !== undefined) settings.setDefaultRate(value[0] as PlaybackRate);
          }}
          accessibilityLabel="默认倍速"
          disabled={!settings.loaded()}
          testID="settings-rate"
        >
          <Each of={playbackRateOptions} key={(option) => option.value}>
            {(option) => (
              <ToggleGroupItem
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
  );
}
