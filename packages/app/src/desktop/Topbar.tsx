import { Icon } from 'nsh-icon';
import { Button, Controls, Logo, space } from '@hongguo/ui';
import { View, type ImageAsset } from 'nsh';
import { Moon, Sun } from 'nsh-icon-lucide';
import { SearchForm } from '../SearchForm';
import { AccountButton } from './AccountButton';

import type { Store } from '../store';

/**
 * The title bar's content row, as the direction-C draft draws it: brand, the search field with its
 * shortcut, the appearance toggle and the account button.
 *
 * No page name rides beside the brand. The rail already lights the current destination and every
 * page states itself as a heading, so a second, smaller copy of that word in the bar repeated what
 * the reader could see two ways already, and the slot it reserved only shifted the search field.
 *
 * The row carries no history shortcut either. The rail already owns that destination by name, and
 * the draft's trailing pair is appearance + account; an unnamed second history entry here
 * duplicated a rail destination two controls away from itself.
 */
export function Topbar(props: { store: Store; logoMark: ImageAsset }) {
  // The icon and the name both describe the press, not the state, so a reader can tell what will
  // happen before pressing. `system` resolves against the host, which the toggle cannot read, so it
  // offers the dark reading first — the one the draft shows and the one most viewing happens in.
  const theme = () => props.store.settings.theme();
  const goingDark = () => theme() === 'light' || theme() === 'system';
  const themeIcon = () => (goingDark() ? Moon : Sun);
  const themeLabel = () => (goingDark() ? '切换到深色' : '切换到浅色');
  return (
    <View class="w-full flex-row items-center" style={{ gap: space('md') }}>
      <Logo mark={props.logoMark} size="compact" />
      <View class="flex-1" style={{ maxWidth: 360, marginLeft: 'auto' }}>
        <SearchForm store={props.store} />
      </View>
      {/* `Controls` owns the gap between its own entries; wrapping it in another gap would space
          the theme toggle and the avatar differently from the pair inside the group. Both keep the
          `md` tool height: the search field is the wide control that read as a slab, while these
          two draw only an icon and a 32-point avatar, so their box is not what the eye measures. */}
      <Controls label="账号与记录">
        <Button
          testID="topbar-theme"

          variant="ghost"

          onPress={() => props.store.settings.setTheme(goingDark() ? 'dark' : 'light')}

          accessibilityLabel={themeLabel()}
        >
          <If when={themeIcon()}>
            <Icon icon={themeIcon()!} />
          </If>
        </Button>
        <AccountButton store={props.store} testID="topbar-account" />
      </Controls>
    </View>
  );
}
