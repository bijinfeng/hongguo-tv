import { Select, Switch } from 'nsh-longbridge';
import { SettingsDivider, SettingsRow, SettingsSection, SettingsToggleRow } from '@hongguo/ui';
import { playbackRateOptions } from '../../pages/settings/content';

import type { Store } from '../../store';
import type { PlaybackRate } from '../../settings';

/** Desktop playback: switches, a compact rate select and the desktop-only quiet row. */
export function SettingsPlayback(props: { store: Store }) {
  const settings = props.store.settings;
  /** Only a write failure is this row's; a read failure stays in the page notice. */
  const rowError = (key: 'autoplayNext' | 'rememberPosition' | 'defaultRate' | 'quietWatching') =>
    settings.failedKey() === key ? settings.error() : undefined;
  return (
    <SettingsSection title="播放">
      <SettingsToggleRow
        label="自动播放下一集"
        rowTestID="settings-autoplay-row"
        testID="settings-autoplay"
        checked={settings.autoplayNext()}
        disabled={!settings.loaded()}
        tv={false}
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
        tv={false}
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
        <Select
          value={settings.defaultRate()}

          disabled={!settings.loaded()}
          onChange={(event) => settings.setDefaultRate((event.value as PlaybackRate) ?? '1')}
          testID="settings-rate"
          style={{ minWidth: 200 }}
          accessibilityLabel="默认倍速"
          items={playbackRateOptions.map((option) => ({
            value: option.value,
            title: option.label,
          }))}
        />
      </SettingsRow>
      <SettingsDivider testID="settings-rate-divider" />
      <SettingsRow
        label="安静观看"
        description="播放时收起侧栏与顶栏，只保留画面和播放控件。"
        testID="settings-quiet-row"
        error={rowError('quietWatching')}
        onRetry={settings.retry}
        retryLabel="重试保存"
      >
        <Switch
          checked={settings.quietWatching()}
          disabled={!settings.loaded()}
          onChange={(event) => settings.setQuietWatching(event.checked)}
          testID="settings-quiet"
          accessibilityLabel="安静观看"
        ></Switch>
      </SettingsRow>
    </SettingsSection>
  );
}
