import { NavigationItem, CardControls, space } from '@hongguo/ui';
import { Settings, User } from 'nsh-icon-lucide';
import { View } from 'nsh';
import { Navigation } from '../shell/Navigation';
import { desktopSidebarWidth } from '../shell/ContentColumn';

import type { Store } from '../store';

/** Desktop and web outer rail: primary destinations and account. */
export function Sidebar(props: { store: Store }) {
  return (
    <View
      testID="desktop-sidebar"
      class="bg-sidebar"
      style={{
        width: desktopSidebarWidth(),
        padding: space('md'),
        gap: space('lg'),
      }}
    >
      <View class="flex-1">
        <Navigation store={props.store} layout="desktop" />
      </View>
      <CardControls
        label="账号"
        onNavigate={props.store.noteFocusIntent}
        vertical
        gap={space('xs')}
      >
        <NavigationItem
          presentation="rail"
          class="w-full"
          icon={User}
          label="我的账号"
          onPress={() => props.store.accountPage()}
          current={props.store.nav.routes().at(-1)?.name === 'account'}
        />
        <NavigationItem
          presentation="rail"
          class="w-full"
          icon={Settings}
          label="设置"
          testID="nav-settings"
          onPress={() => props.store.settingsPage()}
          current={props.store.nav.routes().at(-1)?.name === 'settings'}
          buttonRef={(ref) => props.store.primaryRef('settings', ref)}
        />
      </CardControls>
    </View>
  );
}
