import { t } from 'nsh/i18n';
import { Select } from 'nsh-longbridge';
import { SettingsDivider, SettingsRow, SettingsSection } from '../../../../ui/src/index';
import { languageOptions, themeOptions } from '../../pages/settings/content';

import type { Store } from '../../store';
import type { ThemeMode } from '../../settings';
import type { LanguagePreference } from '../../i18n';

/** Desktop appearance: compact anchored selects for the short theme and language lists. */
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
        <Select
          value={settings.theme()}
          disabled={!settings.loaded()}
          onChange={(event) => settings.setTheme((event.value as ThemeMode) ?? 'system')}
          testID='settings-theme'
          style={{ minWidth: 200 }}
          accessibilityLabel={t('settings.appearance.theme')}
          items={themeOptions.map((option) => ({
            value: option.value,
            title: t(option.labelKey),
          }))}
        />
      </SettingsRow>
      <SettingsDivider testID='settings-theme-divider' />
      <SettingsRow
        label={t('settings.language.label')}
        testID='settings-language-row'
        error={settings.failedKey() === 'language' ? settings.error() : undefined}
        onRetry={settings.retry}
        retryLabel={t('settings.action.retrySave')}
      >
        <Select
          value={settings.language()}
          disabled={!settings.loaded()}
          onChange={(event) =>
            settings.setLanguage((event.value as LanguagePreference) ?? 'system')}
          testID='settings-language'
          style={{ minWidth: 200 }}
          accessibilityLabel={t('settings.language.label')}
          items={languageOptions().map((option) => ({
            value: option.value,
            title: option.label,
          }))}
        />
      </SettingsRow>
    </SettingsSection>
  );
}
