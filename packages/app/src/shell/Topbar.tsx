import { View, type ImageAsset } from 'nsh';
import { Button, Controls, Logo, UiText, space } from '@hongguo/ui';
import { Moon, Sun } from 'nsh-icon-lucide';
import { SearchForm } from '../SearchForm';
import { sectionLabels } from '../sections';
import type { Section, Store } from '../store';
import { AccountButton } from './AccountButton';

/** Every browse section the title bar can name, in the order the crumb resolves them. */
const sections: Section[] = [
  'home',
  'discover',
  'search',
  'history',
  'following',
  'reservations',
  'notifications',
  'rankings',
  'calendar',
];

/**
 * The title bar's content row, as the direction-C draft draws it: brand, page name, the search
 * field with its shortcut, the appearance toggle and the account button.
 *
 * The row carries no history shortcut. The rail already owns that destination by name, and the
 * draft's trailing pair is appearance + account; an unnamed second history entry here duplicated a
 * rail destination two controls away from itself.
 */
export function Topbar(props: { store: Store; logoMark: ImageAsset }) {
  const crumb = () => {
    const section = sections.find((name) => props.store.activePage(name));
    return section ? sectionLabels[section] : '';
  };
  // The icon and the name both describe the press, not the state, so a reader can tell what will
  // happen before pressing. `system` resolves against the host, which the toggle cannot read, so it
  // offers the dark reading first — the one the draft shows and the one most viewing happens in.
  const theme = () => props.store.settings.theme();
  const goingDark = () => theme() === 'light' || theme() === 'system';
  const themeIcon = () => (goingDark() ? Moon : Sun);
  const themeLabel = () => (goingDark() ? '切换到深色' : '切换到浅色');
  return (
    <View class="w-full flex-row items-center" style={{ gap: space('md') }}>
      <View class="flex-row items-center" style={{ gap: space('sm') }}>
        <Logo mark={props.logoMark} size="compact" />
        {/* A fixed slot: the crumb changes with the section, and a longer name must not shift the
            search field and the trailing actions sideways as the reader moves between pages. */}
        <View style={{ minWidth: 100 }}>
          <UiText role="meta">{crumb()}</UiText>
        </View>
      </View>
      <View class="flex-1" style={{ maxWidth: 360, marginLeft: 'auto' }}>
        <SearchForm store={props.store} />
      </View>
      {/* `Controls` owns the gap between its own entries; wrapping it in another gap would space
          the theme toggle and the avatar differently from the pair inside the group. */}
      <Controls label="账号与记录">
        <Button
          testID="topbar-theme"
          icon={themeIcon()}
          iconOnly
          variant="quiet"
          label={themeLabel()}
          onPress={() => props.store.settings.setTheme(goingDark() ? 'dark' : 'light')}
        />
        <AccountButton store={props.store} testID="topbar-account" />
      </Controls>
    </View>
  );
}
