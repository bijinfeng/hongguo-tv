import { space } from '../../../ui/src/index';
import { View } from 'nsh';
import { DesktopNavigation } from '../shell/Navigation';
import { desktopSidebarGutter, desktopSidebarWidth } from '../shell/ContentColumn';
import { AccountButton } from './AccountButton';
import { DesktopUpdate } from './DesktopUpdate';

import type { Store } from '../store';
import type { Updates } from '../updates';

/** Desktop and web outer rail: primary destinations, update status and the account anchor. */
export function Sidebar(props: { store: Store; updates?: Updates }) {
  return (
    <View
      testID='desktop-sidebar'
      class='bg-sidebar'
      style={{
        width: desktopSidebarWidth(),
        paddingHorizontal: desktopSidebarGutter(),
        paddingBottom: space('xs'),
        paddingTop: space('md'),
        gap: space('md'),
      }}
    >
      <View class='flex-1'>
        <DesktopNavigation store={props.store} />
      </View>
      <View class='w-full shrink-0'>
        <If when={props.updates}>
          <DesktopUpdate
            updates={props.updates!}
            onOpenUpdates={() => props.store.openUpdatesEntry()}
          />
        </If>
        <AccountButton store={props.store} />
      </View>
    </View>
  );
}
