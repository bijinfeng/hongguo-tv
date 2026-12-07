import { Select, Switch, ToggleGroup, ToggleGroupItem } from '@hongguo/ui';
import { SettingsRow, SettingsSection } from '@hongguo/ui';
import { PLAYBACK_RATES, type PlaybackRate } from '../../settings';

import type { Store } from '../../store';

const rateOptions = PLAYBACK_RATES.map((rate) => ({ value: rate, label: `${rate}×` }));

/** Playback preferences that the player reads when it opens or finishes an episode. */
export function SettingsPlayback(props: { store: Store; tv: boolean }) {
  const settings = props.store.settings;
  /** Only a write failure is this row's; a read failure stays in the page notice. */
  const rowError = (key: 'autoplayNext' | 'rememberPosition' | 'defaultRate' | 'quietWatching') =>
    settings.failedKey() === key ? settings.error() : undefined;
  return (
    <SettingsSection title="播放">
      <SettingsRow
        label="自动播放下一集"
        testID="settings-autoplay-row"
        error={rowError('autoplayNext')}
        onRetry={settings.retry}
        retryLabel="重试保存"
      >
        <Switch
          checked={settings.autoplayNext()}
          disabled={!settings.loaded()}
          onChange={(event) => settings.setAutoplayNext(event.checked)}
          testID="settings-autoplay"
          accessibilityLabel="自动播放下一集"
        ></Switch>
      </SettingsRow>
      <SettingsRow
        label="记住播放位置"
        description="重新打开剧集时从上次观看的位置继续。"
        testID="settings-remember-row"
        error={rowError('rememberPosition')}
        onRetry={settings.retry}
        retryLabel="重试保存"
      >
        <Switch
          checked={settings.rememberPosition()}
          disabled={!settings.loaded()}
          onChange={(event) => settings.setRememberPosition(event.checked)}
          testID="settings-remember"
          accessibilityLabel="记住播放位置"
        ></Switch>
      </SettingsRow>
      <SettingsRow
        label="默认倍速"
        description="进入播放器时使用的初始速度。"
        testID="settings-rate-row"
        error={rowError('defaultRate')}
        onRetry={settings.retry}
        retryLabel="重试保存"
      >
        {/* TV lays the five short rates on the row itself; desktops keep the compact select. */}
        <If
          when={props.tv}
          else={
            <Select
              value={settings.defaultRate()}

              disabled={!settings.loaded()}
              onChange={(event) => settings.setDefaultRate((event.value as PlaybackRate) ?? '1')}
              testID="settings-rate"
              style={{ minWidth: 200 }}
              accessibilityLabel="默认倍速"
              items={rateOptions.map((option) => ({
                value: option.value,
                title: option.label,
                disabled: 'disabled' in option ? !!option.disabled : undefined,
              }))}
            />
          }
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
            <Each of={rateOptions} key={(option) => option.value}>
              {(option) => (
                <ToggleGroupItem
                  value={option().value}
                  disabled={!settings.loaded() || (option() as { disabled?: boolean }).disabled}
                  testID={`${'settings-rate'}-${option().value}`}
                >
                  {option().label}
                </ToggleGroupItem>
              )}
            </Each>
          </ToggleGroup>
        </If>
      </SettingsRow>
      <If when={!props.tv}>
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
      </If>
    </SettingsSection>
  );
}
