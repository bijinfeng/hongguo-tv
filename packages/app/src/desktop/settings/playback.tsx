import { View } from 'nsh';
import { t } from 'nsh/i18n';
import { Select, Switch } from 'nsh-longbridge';
import {
  SettingsDivider,
  SettingsRow,
  SettingsSection,
  SettingsToggleRow,
  space,
} from '../../../../ui/src/index';
import { playbackRateOptions } from '../../pages/settings/content';
import { PlaybackShortcuts } from '../../pages/settings/playback-shortcuts';

import type { Store } from '../../store';
import type { PlaybackRate } from '../../settings';

/** Desktop playback: switches, a compact rate select and the desktop-only quiet row. */
export function SettingsPlayback(props: { store: Store }) {
  const settings = props.store.settings;
  /** Only a write failure is this row's; a read failure stays in the page notice. */
  const rowError = (key: 'autoplayNext' | 'rememberPosition' | 'defaultRate' | 'quietWatching') =>
    settings.failedKey() === key ? settings.error() : undefined;
  return (
    <View style={{ gap: space('sm') }}>
      <SettingsSection title={t('settings.playback.title')}>
        <SettingsToggleRow
          label={t('settings.playback.autoplayNext')}
          rowTestID='settings-autoplay-row'
          testID='settings-autoplay'
          checked={settings.autoplayNext()}
          disabled={!settings.loaded()}
          tv={false}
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
          tv={false}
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
          <Select
            value={settings.defaultRate()}
            disabled={!settings.loaded()}
            onChange={(event) => settings.setDefaultRate((event.value as PlaybackRate) ?? '1')}
            testID='settings-rate'
            style={{ minWidth: 200 }}
            accessibilityLabel={t('settings.playback.defaultRate')}
            items={playbackRateOptions().map((option) => ({
              value: option.value,
              title: option.label,
            }))}
          />
        </SettingsRow>
        <SettingsDivider testID='settings-rate-divider' />
        <SettingsRow
          label={t('settings.playback.quietWatching')}
          description={t('settings.playback.quietWatchingDescription')}
          testID='settings-quiet-row'
          error={rowError('quietWatching')}
          onRetry={settings.retry}
          retryLabel={t('settings.action.retrySave')}
        >
          <Switch
            checked={settings.quietWatching()}
            disabled={!settings.loaded()}
            onChange={(event) => settings.setQuietWatching(event.checked)}
            testID='settings-quiet'
            accessibilityLabel={t('settings.playback.quietWatching')}
          ></Switch>
        </SettingsRow>
      </SettingsSection>
      <PlaybackShortcuts store={props.store} />
    </View>
  );
}
