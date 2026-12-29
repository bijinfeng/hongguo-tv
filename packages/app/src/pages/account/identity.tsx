import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Avatar } from 'nsh-ui';
import { space, UiText } from '../../../../ui/src/index';
import { View } from 'nsh';
import { User } from 'nsh-icon-lucide';
import type { createAccountIdentity } from '../../account-state';

export { createAccountIdentity } from '../../account-state';
export type AccountIdentityState = ReturnType<typeof createAccountIdentity>;

/** Inert identity content; action, input and focus belong to the target view. */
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
        <UiText role='title' lines={1}>{displayName()}</UiText>
        <If when={props.hint}>
          <UiText role='meta' tone='muted' lines={1}>{props.hint!}</UiText>
        </If>
      </View>
    </View>
  );
}
