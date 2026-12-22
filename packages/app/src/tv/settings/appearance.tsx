import { t } from 'nsh/i18n';
import { ToggleGroup, ToggleGroupItem } from 'nsh-longbridge';
import {
  SettingsDivider,
  SettingsRow,
  SettingsSection,
  tvFocusClass,
} from '../../../../ui/src/index';
import { languageOptions, themeOptions } from '../../pages/settings/content';

import type { Store } from '../../store';
import type { ThemeMode } from '../../settings';
import type { LanguagePreference } from '../../i18n';

/** TV appearance: the short choices stay on the row so the remote never opens a popup. */
export function SettingsAppearance(props: { store: Store }) {
  const settings = props.store.settings;
  return (
    <SettingsSection title={t('settings.appearance.title')}>
      <SettingsRow
        label={t('settings.appearance.theme')}
        testID='settings-theme-row'
        error={settings.failedKey() === 'theme' ? settings.error() : undefined}
        onRetry={settings.retry}
        retryLabel={t('settings.action.retrySave')}
      >
        <ToggleGroup
          value={[settings.theme()]}
          onChange={({ value }) => {
            if (value[0] !== undefined) settings.setTheme(value[0] as ThemeMode);
          }}
          accessibilityLabel={t('settings.appearance.theme')}
          disabled={!settings.loaded()}
          testID='settings-theme'
        >
          <Each of={themeOptions} key={(option) => option.value}>
            {(option) => (
              <ToggleGroupItem
                class={tvFocusClass('chip')}
                value={option().value}
                disabled={!settings.loaded()}
                testID={`settings-theme-${option().value}`}
              >
                {t(option().labelKey)}
              </ToggleGroupItem>
            )}
          </Each>
        </ToggleGroup>
      </SettingsRow>
      <SettingsDivider testID='settings-theme-divider' />
      <SettingsRow
        label={t('settings.language.label')}
        testID='settings-language-row'
        error={settings.failedKey() === 'language' ? settings.error() : undefined}
        onRetry={settings.retry}
        retryLabel={t('settings.action.retrySave')}
      >
        <ToggleGroup
          value={[settings.language()]}
          onChange={({ value }) => {
            if (value[0] !== undefined) settings.setLanguage(value[0] as LanguagePreference);
          }}
          accessibilityLabel={t('settings.language.label')}
          disabled={!settings.loaded()}
          testID='settings-language'
        >
          <Each of={languageOptions()} key={(option) => option.value}>
            {(option) => (
              <ToggleGroupItem
                class={tvFocusClass('chip')}
                value={option().value}
                disabled={!settings.loaded()}
                testID={`settings-language-${option().value}`}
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
