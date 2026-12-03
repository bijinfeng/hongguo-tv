import { Icon } from 'nsh-icon';
import { Avatar } from '@hongguo/ui';
import { Button } from '@hongguo/ui';
import { User } from 'nsh-icon-lucide';

import type { ViewRef } from 'nsh';

import type { Store } from '../store';

/**
 * The account's presence in a top bar: the profile picture once signed in, an outline while
 * signed out, never the name. The name lives in the account page and in the desktop rail, so
 * repeating it here would say the same thing twice — and a service-generated name ("用户" plus
 * a long id) would stretch a bar whose height and rhythm are fixed.
 *
 * Both hosts share this so desktop and TV never disagree about what an account looks like.
 */
export function AccountButton(props: {
  store: Store;
  size?: 'sm' | 'md' | 'lg';
  testID?: string;
  buttonRef?: (ref: ViewRef) => void;
}) {
  const account = () => props.store.account();
  const profile = () => account()?.profile;
  const signedIn = () => account()?.logged_in === true;
  const label = () => (signedIn() ? profile()?.name || '账号' : '登录');
  const artwork = () => (
    <If when={signedIn()} else={<Icon icon={User} class="text-muted-foreground" />}>
      <Avatar
        src={profile()?.avatar ?? undefined}
        name={profile()?.name || '账号'}
        size="sm"
        accessibilityLabel=""
      />
    </If>
  );
  return (
    <Button
      variant="ghost"
      size={props.size}

      testID={props.testID}
      ref={(node) => props.buttonRef?.(node)}
      onPress={() => props.store.accountPage()}

      accessibilityLabel={label()}
    >
      {artwork()}
    </Button>
  );
}
