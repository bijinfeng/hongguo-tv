import { t } from 'nsh/i18n';
import { Avatar, Button, Tooltip } from 'nsh-longbridge';
import { controlMetrics, radius } from '../../../ui/src/index';
import { Icon } from 'nsh-icon';
import { User } from 'nsh-icon-lucide';
import { token, View, type ViewRef } from 'nsh';

import { ACCOUNT_AVATAR_SIZE } from './sidebar-metrics';
import type { Store } from '../store';

/**
 * Desktop account entry with profile artwork and a return focus target.
 *
 * The entry is the avatar's own size, so the picture neither grows under the pointer nor shows a
 * hover circle larger than itself; its left edge is the rail's gutter, on the nav pills' axis.
 */
export function AccountButton(props: { store: Store }) {
  const account = () => props.store.account();
  const profile = () => account()?.profile;
  const signedIn = () => account()?.logged_in === true;
  const name = () => (signedIn() ? profile()?.name?.trim() : undefined);
  const current = () => props.store.nav.routes().at(-1)?.name === 'account';
  let source: ViewRef | undefined;
  return (
    <View
      style={{
        width: ACCOUNT_AVATAR_SIZE,
        height: ACCOUNT_AVATAR_SIZE,
        borderRadius: radius('full'),
        backgroundColor: current() ? token('navigation-selected') : undefined,
      }}
    >
      <Button
        testID='nav-account'
        variant={current() ? 'link' : 'ghost'}
        size='md'
        style={{
          width: ACCOUNT_AVATAR_SIZE,
          height: ACCOUNT_AVATAR_SIZE,
          paddingHorizontal: 0,
          borderRadius: radius('full'),
        }}
        accessibilityLabel={t('account.title')}
        tooltip={<Tooltip>{t('account.title')}</Tooltip>}
        selected={current()}
        accessibilityState={{ current: current() ? 'page' : undefined }}
        ref={(ref) => {
          source = ref;
        }}
        onPress={() => props.store.accountPage(() => source?.focus())}
      >
        <Avatar
          src={signedIn() ? profile()?.avatar : undefined}
          name={name()}
          fallback={name() ? undefined : <Icon icon={User} size={controlMetrics('md').iconSize} />}
          size='md'
          style={{ width: ACCOUNT_AVATAR_SIZE, height: ACCOUNT_AVATAR_SIZE }}
          accessibilityLabel=''
        />
      </Button>
    </View>
  );
}
