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
import {
  playbackQualityOptions,
  playbackRateOptions,
  playbackSeekStepOptions,
} from '../../pages/settings/content';
import { PlaybackShortcuts } from '../../pages/settings/playback-shortcuts';
import { desktopPlaybackCapabilities } from '../playback-capabilities';

import type { Store } from '../../store';
import {
  defaultPreferences,
  PLAYBACK_SEEK_STEPS,
  type PlaybackQuality,
  type PlaybackRate,
  type PlaybackSeekStep,
} from '../../settings';

/** Desktop playback: switches, compact selects and the desktop-only quiet row. */
export function SettingsPlayback(props: { store: Store }) {
  const settings = props.store.settings;
  /** Only a write failure is this row's; a read failure stays in the page notice. */
  const rowError = (
    key:
      | 'autoplayNext'
      | 'autoplayNextSeason'
      | 'backgroundPlayback'
      | 'rememberPosition'
      | 'defaultQuality'
      | 'defaultRate'
      | 'seekStep'
      | 'rememberVolume'
      | 'quietWatching',
  ) => settings.failedKey() === key ? settings.error() : undefined;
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
          label={t('settings.playback.autoplayNextSeason')}
          rowTestID='settings-autoplay-season-row'
          testID='settings-autoplay-season'
          checked={settings.autoplayNextSeason()}
          disabled={!settings.loaded()}
          tv={false}
          onChange={(checked) => settings.setAutoplayNextSeason(checked)}
          error={rowError('autoplayNextSeason')}
          onRetry={settings.retry}
          retryLabel={t('settings.action.retrySave')}
        />
        <SettingsDivider testID='settings-autoplay-season-divider' />
        <SettingsRow
          label={t('settings.playback.backgroundPlayback')}
          description={t(
            desktopPlaybackCapabilities.backgroundPlayback
              ? 'settings.playback.backgroundPlaybackDescription'
              : 'settings.playback.backgroundPlaybackUnavailable',
          )}
          testID='settings-background-playback-row'
          error={rowError('backgroundPlayback')}
          onRetry={settings.retry}
          retryLabel={t('settings.action.retrySave')}
        >
          <Switch
            checked={desktopPlaybackCapabilities.backgroundPlayback
              && settings.backgroundPlayback()}
            disabled={!settings.loaded() || !desktopPlaybackCapabilities.backgroundPlayback}
            onChange={(event) => settings.setBackgroundPlayback(event.checked)}
            testID='settings-background-playback'
            accessibilityLabel={t('settings.playback.backgroundPlayback')}
            accessibilityDescription={t(
              desktopPlaybackCapabilities.backgroundPlayback
                ? 'settings.playback.backgroundPlaybackDescription'
                : 'settings.playback.backgroundPlaybackUnavailable',
            )}
          ></Switch>
        </SettingsRow>
        <SettingsDivider testID='settings-background-playback-divider' />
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
          label={t('settings.playback.seekStep')}
          testID='settings-seek-row'
          error={rowError('seekStep')}
          onRetry={settings.retry}
          retryLabel={t('settings.action.retrySave')}
        >
          <Select
            value={String(settings.seekStep())}
            disabled={!settings.loaded()}
            onChange={(event) => {
              const step = Number(event.value) as PlaybackSeekStep;
              settings.setSeekStep(
                PLAYBACK_SEEK_STEPS.includes(step) ? step : defaultPreferences.seekStep,
              );
            }}
            testID='settings-seek'
            style={{ minWidth: 200 }}
            accessibilityLabel={t('settings.playback.seekStep')}
            items={playbackSeekStepOptions().map((option) => ({
              value: String(option.value),
              title: option.label,
            }))}
          />
        </SettingsRow>
        <SettingsDivider testID='settings-seek-divider' />
        <SettingsRow
          label={t('settings.playback.defaultQuality')}
          testID='settings-quality-row'
          error={rowError('defaultQuality')}
          onRetry={settings.retry}
          retryLabel={t('settings.action.retrySave')}
        >
          <Select
            value={settings.defaultQuality()}
            disabled={!settings.loaded()}
            onChange={(event) =>
              settings.setDefaultQuality((event.value as PlaybackQuality) ?? 'auto')}
            testID='settings-quality'
            style={{ minWidth: 200 }}
            accessibilityLabel={t('settings.playback.defaultQuality')}
            items={playbackQualityOptions().map((option) => ({
              value: option.value,
              title: option.label,
            }))}
          />
        </SettingsRow>
        <SettingsDivider testID='settings-quality-divider' />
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
        <SettingsToggleRow
          label={t('settings.playback.rememberVolume')}
          rowTestID='settings-remember-volume-row'
          testID='settings-remember-volume'
          checked={settings.rememberVolume()}
          disabled={!settings.loaded()}
          tv={false}
          onChange={(checked) => settings.setRememberVolume(checked)}
          error={rowError('rememberVolume')}
          onRetry={settings.retry}
          retryLabel={t('settings.action.retrySave')}
        />
        <SettingsDivider testID='settings-remember-volume-divider' />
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
