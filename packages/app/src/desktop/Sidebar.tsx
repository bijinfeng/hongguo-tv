import { t } from 'nsh/i18n';
import { Button, Tooltip } from 'nsh-longbridge';
import { CardControl, CardControls, controlMetrics, space } from '../../../ui/src/index';
import { Icon } from 'nsh-icon';
import { Moon, Sun } from 'nsh-icon-lucide';
import { token, View } from 'nsh';
import { DesktopNavigation } from '../shell/Navigation';
import { desktopSidebarGutter, desktopSidebarWidth } from '../shell/ContentColumn';
import { AccountButton } from './AccountButton';
import { DesktopUpdate } from './DesktopUpdate';

import type { Store } from '../store';
import type { Updates } from '../updates';

/** Desktop and web outer rail: primary destinations and account. */
export function Sidebar(props: { store: Store; updates?: Updates }) {
  const goingDark = () => props.store.settings.theme() !== 'dark';
  const themeLabel = () => (goingDark() ? t('shell.switchToDark') : t('shell.switchToLight'));
  const settingsCurrent = () => props.store.nav.routes().at(-1)?.name === 'settings';
  return (
    <View
      testID='desktop-sidebar'
      class='bg-sidebar'
      style={{
        width: desktopSidebarWidth(),
        paddingHorizontal: desktopSidebarGutter(),
        paddingBottom: space('xs'),
        paddingTop: space('lg'),
        gap: space('lg'),
      }}
    >
      <View class='flex-1'>
        <DesktopNavigation store={props.store} />
      </View>
      <View class='flex-row shrink-0 items-center justify-between' style={{ gap: space('xxs') }}>
        <View class='shrink-0'>
          <AccountButton store={props.store} />
        </View>
        <View class='flex-row shrink-0 items-center' style={{ gap: space('xs') }}>
          <If when={props.updates}>
            <DesktopUpdate updates={props.updates!} />
          </If>
          <CardControls
            label={t('shell.quickSettings')}
            onNavigate={props.store.noteFocusIntent}
            gap={space('xs')}
          >
            <CardControl
              enabled={() => true}
              render={(control) => (
                <View
                  style={settingsCurrent()
                    ? {
                      backgroundColor: token('navigation-selected'),
                      borderRadius: controlMetrics('md').radius,
                    }
                    : undefined}
                >
                  <Button
                    testID='nav-settings'
                    variant={settingsCurrent() ? 'link' : 'ghost'}
                    size='sm'
                    iconOnly
                    icon='settings'
                    accessibilityLabel={t('shell.settings')}
                    tooltip={<Tooltip>{t('shell.settings')}</Tooltip>}
                    selected={settingsCurrent()}
                    accessibilityState={{
                      current: settingsCurrent() ? 'page' : undefined,
                    }}
                    ref={(ref) => {
                      control.ref(ref);
                      props.store.primaryRef('settings', ref);
                    }}
                    onFocus={control.onFocus}
                    onBlur={control.onBlur}
                    onPress={() => props.store.settingsPage()}
                  />
                </View>
              )}
            />
            <CardControl
              enabled={() => true}
              render={(control) => (
                <Button
                  testID='nav-theme'
                  variant='ghost'
                  size='sm'
                  // Longbridge iconOnly hides children, including the Sun and Moon glyphs.
                  style={{ width: controlMetrics('sm').height, paddingHorizontal: 0 }}
                  accessibilityLabel={themeLabel()}
                  tooltip={<Tooltip>{themeLabel()}</Tooltip>}
                  ref={control.ref}
                  onFocus={control.onFocus}
                  onBlur={control.onBlur}
                  onPress={() => props.store.settings.setTheme(goingDark() ? 'dark' : 'light')}
                >
                  <Icon icon={goingDark() ? Moon : Sun} />
                </Button>
              )}
            />
          </CardControls>
        </View>
      </View>
    </View>
  );
}
