import { Select } from 'nsh-longbridge';
import { SettingsRow, SettingsSection } from '@hongguo/ui';
import { themeOptions } from '../../pages/settings/content';

import type { Store } from '../../store';
import type { ThemeMode } from '../../settings';

/** Desktop appearance: a compact anchored select for the short theme list. */
export function SettingsAppearance(props: { store: Store }) {
  const settings = props.store.settings;
  return (
    <SettingsSection title="外观">
      <SettingsRow
        label="界面主题"
        testID="settings-theme-row"
        error={settings.failedKey() === 'theme' ? settings.error() : undefined}
        onRetry={settings.retry}
        retryLabel="重试保存"
      >
        <Select
          value={settings.theme()}

          disabled={!settings.loaded()}
          onChange={(event) => settings.setTheme((event.value as ThemeMode) ?? 'system')}
          testID="settings-theme"
          style={{ minWidth: 200 }}
          accessibilityLabel="界面主题"
          items={themeOptions.map((option) => ({
            value: option.value,
            title: option.label,
          }))}
        />
      </SettingsRow>
    </SettingsSection>
  );
}
