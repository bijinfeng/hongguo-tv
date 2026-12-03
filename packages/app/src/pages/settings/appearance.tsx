import { Select, ToggleGroup, ToggleGroupItem } from '@hongguo/ui';
import { SettingsRow, SettingsSection } from '@hongguo/ui';

import type { Store } from '../../store';
import type { ThemeMode } from '../../settings';

const themeOptions = [
  { value: 'system', label: '跟随系统' },
  { value: 'dark', label: '深色' },
  { value: 'light', label: '浅色' },
];

/** Appearance preference; the theme is applied by the settings owner as it changes. */
export function SettingsAppearance(props: { store: Store }) {
  const settings = props.store.settings;
  const tv = () => props.store.target === 'tv';
  return (
    <SettingsSection title="外观">
      <SettingsRow
        label="界面主题"
        testID="settings-theme-row"
        error={
          props.store.settings.failedKey() === 'theme' ? props.store.settings.error() : undefined
        }
        onRetry={settings.retry}
        retryLabel="重试保存"
      >
        {/* TV lays the short option set on the row itself: a popup makes the remote travel to
            it and back. Desktops keep the compact anchored select. */}
        <If
          when={tv()}
          else={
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
                disabled: 'disabled' in option ? !!option.disabled : undefined,
              }))}
            />
          }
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
                  disabled={!settings.loaded() || (option() as { disabled?: boolean }).disabled}
                  testID={`${'settings-theme'}-${option().value}`}
                >
                  {option().label}
                </ToggleGroupItem>
              )}
            </Each>
          </ToggleGroup>
        </If>
      </SettingsRow>
    </SettingsSection>
  );
}
