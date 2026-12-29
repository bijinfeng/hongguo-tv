import { t } from 'nsh/i18n';
import {
  Avatar,
  Button,
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  ThemeScope,
  Tooltip,
} from 'nsh-ui';
import { controlMetrics, space, useErrorToast } from '../../../ui/src/desktop';
import { Icon } from 'nsh-icon';
import { Globe, SunMoon, User } from 'nsh-icon-lucide';
import { cleanup, signal, token, View, type ViewRef } from 'nsh';

import { ACCOUNT_AVATAR_SIZE } from './sidebar-metrics';
import { desktopSidebarGutter, desktopSidebarWidth } from './ContentColumn';
import { useDesktopPresentation } from './presentation';
import { languageOptions, themeOptions } from '../pages/settings/content';
import { errorMessage } from '../error-messages';
import { resolveText } from '../i18n';
import type { Store } from '../store';
import type { ThemeMode } from '../settings';
import type { LanguagePreference } from '../i18n';

/**
 * Desktop account anchor: one footer row that carries profile artwork, identity and the menu for
 * account, settings, appearance and signing out. The fixed avatar starts on the navigation icons'
 * left axis, the label follows it, and the trailing chevron names the menu affordance.
 */
export function AccountButton(props: { store: Store }) {
  const presentation = useDesktopPresentation();
  const account = () => props.store.account();
  const profile = () => account()?.profile;
  const signedIn = () => account()?.logged_in === true;
  const name = () => (signedIn() ? profile()?.name?.trim() || undefined : undefined);
  const current = () => props.store.nav.routes().at(-1)?.name === 'account';
  const menuWidth = () => desktopSidebarWidth() - desktopSidebarGutter() * 2;
  const logoutError = signal<string | undefined>(undefined);
  useErrorToast(() => logoutError(), () => ({ testID: 'nav-logout-error-toast' }));
  const logout = async () => {
    logoutError.set(undefined);
    try {
      await props.store.accountCommand({ action: 'logout' });
    } catch (cause) {
      logoutError.set(resolveText(errorMessage(cause, 'errors.operation.accountAction')));
    }
  };
  let source: ViewRef | undefined;
  let releasePrimary: (() => void) | undefined;
  cleanup(() => {
    releasePrimary?.();
    source = undefined;
  });
  return (
    <ThemeScope
      tokens={{ 'link-hover-underline': 0 }}
      class='w-full min-w-0'
      style={current()
        ? {
          backgroundColor: token('navigation-selected'),
          borderRadius: controlMetrics('lg').radius,
        }
        : undefined}
    >
      <DropdownMenu
        placement='top'
        align='start'
        size='md'
        class='w-full min-w-0'
        contentStyle={{ width: menuWidth() }}
        trigger={
          <Button
            testID='nav-account'
            variant={current() ? 'link' : 'ghost'}
            size='lg'
            class='group w-full justify-start'
            style={{
              width: '100%',
              paddingLeft: space('xs'),
              paddingRight: space('xs'),
            }}
            labelClass='flex-1 min-w-0 text-left line-clamp-1'
            labelStyle={{
              fontSize: controlMetrics('md').fontSize,
              lineHeight: controlMetrics('md').lineHeight,
            }}
            iconEnd='chevron-down'
            iconClass='text-muted-foreground group-hover:text-foreground group-aria-expanded:text-foreground group-aria-expanded:rotate-180'
            accessibilityLabel={t('account.title')}
            tooltip={<Tooltip>{t('account.title')}</Tooltip>}
            selected={current()}
            accessibilityState={{ current: current() ? 'page' : undefined }}
            ref={(ref) => {
              source = ref;
              releasePrimary?.();
              releasePrimary = presentation.primaryRef('settings', ref);
            }}
          >
            <View
              testID='nav-account-avatar'
              class='shrink-0'
              style={{ width: ACCOUNT_AVATAR_SIZE, height: ACCOUNT_AVATAR_SIZE }}
            >
              <Avatar
                src={signedIn() ? profile()?.avatar : undefined}
                name={name()}
                fallback={name()
                  ? undefined
                  : <Icon icon={User} size={controlMetrics('md').iconSize} />}
                size='md'
                style={{ width: ACCOUNT_AVATAR_SIZE, height: ACCOUNT_AVATAR_SIZE }}
                accessibilityLabel=''
              />
            </View>
            {name() ?? t('nav.route.account')}
          </Button>
        }
      >
        <DropdownMenuLabel testID='nav-account-menu-label'>
          {signedIn()
            ? (name() ?? t('settings.account.signedIn'))
            : t('settings.account.signedOut')}
        </DropdownMenuLabel>
        <DropdownMenuItem
          testID='nav-account-page'
          icon='user'
          onSelect={() => props.store.accountPage(() => source?.focus())}
        >
          {t('account.title')}
        </DropdownMenuItem>
        <DropdownMenuItem
          testID='nav-settings'
          icon='settings'
          onSelect={() => props.store.settingsPage()}
        >
          {t('shell.settings')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuSub
          trigger={
            <DropdownMenuSubTrigger testID='nav-theme'>
              <Icon icon={SunMoon} size={controlMetrics('md').iconSize} />
              {t('settings.appearance.theme')}
            </DropdownMenuSubTrigger>
          }
          contentStyle={{ width: menuWidth() }}
        >
          <DropdownMenuRadioGroup
            value={props.store.settings.theme()}
            onChange={({ value }) => props.store.settings.setTheme(value as ThemeMode)}
          >
            <Each of={themeOptions} key={(option) => option.value}>
              {(option) => (
                <DropdownMenuRadioItem
                  testID={`nav-theme-${option().value}`}
                  value={option().value}
                >
                  {t(option().labelKey)}
                </DropdownMenuRadioItem>
              )}
            </Each>
          </DropdownMenuRadioGroup>
        </DropdownMenuSub>
        <DropdownMenuSub
          trigger={
            <DropdownMenuSubTrigger testID='nav-language'>
              <Icon icon={Globe} size={controlMetrics('md').iconSize} />
              {t('settings.language.label')}
            </DropdownMenuSubTrigger>
          }
          contentStyle={{ width: menuWidth() }}
        >
          <DropdownMenuRadioGroup
            value={props.store.settings.language()}
            onChange={({ value }) => props.store.settings.setLanguage(value as LanguagePreference)}
          >
            <Each of={languageOptions()} key={(option) => option.value}>
              {(option) => (
                <DropdownMenuRadioItem
                  testID={`nav-language-${option().value}`}
                  value={option().value}
                >
                  {option().label}
                </DropdownMenuRadioItem>
              )}
            </Each>
          </DropdownMenuRadioGroup>
        </DropdownMenuSub>
        <If when={signedIn()}>
          <DropdownMenuSeparator />
          <DropdownMenuItem testID='nav-logout' icon='log-out' onSelect={() => void logout()}>
            {t('account.signOutButton')}
          </DropdownMenuItem>
        </If>
      </DropdownMenu>
    </ThemeScope>
  );
}
