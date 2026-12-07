import { Avatar, Button, controlMetrics, radius, space } from '@hongguo/ui';
import { Icon } from 'nsh-icon';
import { User } from 'nsh-icon-lucide';
import type { ViewRef } from 'nsh';

import type { Store } from '../store';

/** Desktop account entry with profile artwork and a return focus target. */
export function AccountButton(props: { store: Store }) {
  const account = () => props.store.account();
  const profile = () => account()?.profile;
  const signedIn = () => account()?.logged_in === true;
  const name = () => (signedIn() ? profile()?.name?.trim() : undefined);
  const current = () => props.store.nav.routes().at(-1)?.name === 'account';
  let source: ViewRef | undefined;
  return (
    <Button
      testID="nav-account"
      variant="ghost"
      size="lg"
      style={{
        width: space('3xl'),
        height: space('3xl'),
        paddingHorizontal: 0,
        borderRadius: radius('full'),
      }}
      accessibilityLabel="我的账号"
      tooltip="我的账号"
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
        size="md"
        accessibilityLabel=""
      />
    </Button>
  );
}
