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
import {
  playbackQualityOptions,
  playbackRateOptions,
  playbackSeekStepOptions,
} from '../../pages/settings/content';
import { PlaybackShortcuts } from '../../pages/settings/playback-shortcuts';

import type { Store } from '../../store';
import {
  PLAYBACK_SEEK_STEPS,
  type PlaybackQuality,
  type PlaybackRate,
  type PlaybackSeekStep,
} from '../../settings';

/** TV playback: row-sized switches and choices; quiet watching belongs to the desktop window. */
export function SettingsPlayback(props: { store: Store }) {
  const settings = props.store.settings;
  /** Only a write failure is this row's; a read failure stays in the page notice. */
  const rowError = (
    key:
      | 'autoplayNext'
      | 'autoplayNextSeason'
      | 'rememberPosition'
      | 'defaultQuality'
      | 'defaultRate'
      | 'seekStep'
      | 'rememberVolume',
  ) => settings.failedKey() === key ? settings.error() : undefined;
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
          label={t('settings.playback.autoplayNextSeason')}
          rowTestID='settings-autoplay-season-row'
          testID='settings-autoplay-season'
          checked={settings.autoplayNextSeason()}
          disabled={!settings.loaded()}
          tv
          onChange={(checked) => settings.setAutoplayNextSeason(checked)}
          error={rowError('autoplayNextSeason')}
          onRetry={settings.retry}
          retryLabel={t('settings.action.retrySave')}
        />
        <SettingsDivider testID='settings-autoplay-season-divider' />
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
          label={t('settings.playback.seekStep')}
          testID='settings-seek-row'
          error={rowError('seekStep')}
          onRetry={settings.retry}
          retryLabel={t('settings.action.retrySave')}
        >
          <ToggleGroup
            value={[String(settings.seekStep())]}
            onChange={({ value }) => {
              if (value[0] === undefined) return;
              const step = Number(value[0]) as PlaybackSeekStep;
              if (PLAYBACK_SEEK_STEPS.includes(step)) settings.setSeekStep(step);
            }}
            accessibilityLabel={t('settings.playback.seekStep')}
            disabled={!settings.loaded()}
            testID='settings-seek'
          >
            <Each of={playbackSeekStepOptions()} key={(option) => String(option.value)}>
              {(option) => (
                <ToggleGroupItem
                  class={tvFocusClass('chip')}
                  value={String(option().value)}
                  disabled={!settings.loaded()}
                  testID={`settings-seek-${option().value}`}
                >
                  {option().label}
                </ToggleGroupItem>
              )}
            </Each>
          </ToggleGroup>
        </SettingsRow>
        <SettingsDivider testID='settings-seek-divider' />
        <SettingsRow
          label={t('settings.playback.defaultQuality')}
          testID='settings-quality-row'
          error={rowError('defaultQuality')}
          onRetry={settings.retry}
          retryLabel={t('settings.action.retrySave')}
        >
          <ToggleGroup
            value={[settings.defaultQuality()]}
            onChange={({ value }) => {
              if (value[0] !== undefined) {
                settings.setDefaultQuality(value[0] as PlaybackQuality);
              }
            }}
            accessibilityLabel={t('settings.playback.defaultQuality')}
            disabled={!settings.loaded()}
            testID='settings-quality'
          >
            <Each of={playbackQualityOptions()} key={(option) => option.value}>
              {(option) => (
                <ToggleGroupItem
                  class={tvFocusClass('chip')}
                  value={option().value}
                  disabled={!settings.loaded()}
                  testID={`settings-quality-${option().value}`}
                >
                  {option().label}
                </ToggleGroupItem>
              )}
            </Each>
          </ToggleGroup>
        </SettingsRow>
        <SettingsDivider testID='settings-quality-divider' />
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
        <SettingsDivider testID='settings-rate-divider' />
        <SettingsToggleRow
          label={t('settings.playback.rememberVolume')}
          rowTestID='settings-remember-volume-row'
          testID='settings-remember-volume'
          checked={settings.rememberVolume()}
          disabled={!settings.loaded()}
          tv
          onChange={(checked) => settings.setRememberVolume(checked)}
          error={rowError('rememberVolume')}
          onRetry={settings.retry}
          retryLabel={t('settings.action.retrySave')}
        />
      </SettingsSection>
      <PlaybackShortcuts store={props.store} />
    </View>
  );
}
