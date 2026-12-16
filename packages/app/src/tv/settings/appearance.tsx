import { ToggleGroup, ToggleGroupItem } from 'nsh-longbridge';
import { SettingsRow, SettingsSection } from '@hongguo/ui';
import { themeOptions } from '../../pages/settings/content';

import type { Store } from '../../store';
import type { ThemeMode } from '../../settings';

/** TV appearance: the short choices stay on the row so the remote never opens a popup. */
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
        <ToggleGroup
          value={[settings.theme()]}
          onChange={({ value }) => {
            if (value[0] !== undefined) settings.setTheme(value[0] as ThemeMode);
          }}
          accessibilityLabel="界面主题"
          disabled={!settings.loaded()}
          testID="settings-theme"
        >
          <Each of={themeOptions} key={(option) => option.value}>
            {(option) => (
              <ToggleGroupItem
                value={option().value}
                disabled={!settings.loaded()}
                testID={`settings-theme-${option().value}`}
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
