import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Avatar, Button } from 'nsh-longbridge';
import { focusClass, space, UiText } from '../../../../ui/src/index';
import { View, type ViewRef } from 'nsh';
import { User } from 'nsh-icon-lucide';

import type { Store } from '../../store';

/** Read the mounted Store's account; these getters do not retain a second identity. */
export function createAccountIdentity(account: Store['account']) {
  return {
    name: () => account()?.profile?.name,
    avatar: () => account()?.profile?.avatar ?? undefined,
    signedIn: () => account()?.logged_in === true,
    loading: () => account.loading(),
    /** The first read has not settled; neither guest nor signed-in is known yet. */
    unready: () => !account() && account.loading(),
  };
}

export type AccountIdentityState = ReturnType<typeof createAccountIdentity>;

/** The account itself: its avatar, the name, and optionally what the state explains. */
export function AccountIdentitySubject(props: { identity: AccountIdentityState; hint?: string }) {
  const identity = props.identity;
  const displayName = () => {
    if (identity.unready()) return t('account.identity.loading');
    return identity.signedIn()
      ? identity.name() || t('account.identity.signedIn')
      : t('account.identity.signedOut');
  };
  return (
    <View class='flex-row items-center min-w-0' style={{ gap: space('md') }}>
      {/* A guest has no identity to initialise, and "未" would read as a name; an outline says
          "nobody is signed in" without inventing a letter. */}
      <If
        when={identity.signedIn() || identity.unready()}
        else={<Avatar size='lg' accessibilityLabel='' fallback={<Icon icon={User} />} />}
      >
        <Avatar
          src={identity.avatar()}
          name={identity.unready() ? '…' : (identity.name() ?? '')}
          size='lg'
          accessibilityLabel=''
        />
      </If>
      <View class='flex-1 min-w-0' style={{ gap: space('xxs') }}>
        {/* The name is the card's value, not a heading: `section` made it outrank the real
            card titles beside it. */}
        <UiText role='title' lines={1}>
          {displayName()}
        </UiText>
        <If when={props.hint}>
          <UiText role='meta' tone='muted' lines={1}>
            {props.hint!}
          </UiText>
        </If>
      </View>
    </View>
  );
}

export interface AccountIdentityActionProps {
  identity: AccountIdentityState;
  busy: boolean;
  onLogin: () => void;
  onLogout: () => void;
  loginRef: (ref: ViewRef) => void;
  logoutRef: (ref: ViewRef) => void;
}

/** One button per account state; the view supplies its focus treatment and both recovery refs. */
export function AccountIdentityAction(props: AccountIdentityActionProps & { class?: string }) {
  return (
    <If
      when={props.identity.signedIn()}
      else={
        <Button
          class={`${focusClass('primary')} ${props.class ?? ''}`}
          variant='default'
          disabled={props.busy || props.identity.unready()}
          loading={props.busy}
          testID='account-login-open'
          ref={props.loginRef}
          onPress={props.onLogin}
          accessibilityLabel={t('account.signInButton')}
        >
          {t('account.signInButton')}
        </Button>
      }
    >
      <Button
        class={`${focusClass()} ${props.class ?? ''}`}
        variant='outline'
        disabled={props.busy || props.identity.unready()}
        loading={props.busy}
        testID='account-logout'
        ref={props.logoutRef}
        onPress={props.onLogout}
        accessibilityLabel={t('account.signOutButton')}
      >
        {t('account.signOutButton')}
      </Button>
    </If>
  );
}
