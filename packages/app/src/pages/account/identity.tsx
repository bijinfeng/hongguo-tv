import { Icon } from 'nsh-icon';
import { Avatar } from '@hongguo/ui';
import { View, type JSX, type ViewRef } from 'nsh';
import { Button, UiText, space, tvFocusClass } from '@hongguo/ui';
import { User } from 'nsh-icon-lucide';

/**
 * Who the account page is currently acting as: avatar, account state and the one action that
 * changes it. The page owns the account snapshot; this card only renders it.
 */
export function AccountIdentity(props: {
  name?: string;
  /** Approved profile picture; absent while the account has none the core accepts. */
  avatar?: string;
  signedIn: boolean;
  busy: boolean;
  /** The account read has not settled: neither guest nor signed-in is known yet. */
  unready?: boolean;
  tv?: boolean;
  /** TV folds the content destinations under the identity so one band fits its fold. */
  actions?: JSX.Element;
  onLogin: () => void;
  onLogout: () => void;
  loginRef?: (ref: ViewRef) => void;
  logoutRef?: (ref: ViewRef) => void;
  testID?: string;
}) {
  const displayName = () =>
    props.unready ? '正在读取账号…' : props.signedIn ? props.name || '已登录' : '还未登录';
  const action = () => (
    <If
      when={props.signedIn}
      else={
        <Button
          class={props.tv ? tvFocusClass() : undefined}
          variant="default"

          // Unready disables the action in place: replacing the node would drop the focus it owns.
          disabled={props.busy || props.unready}
          loading={props.busy}
          testID="account-login-open"
          ref={(ref) => props.loginRef?.(ref)}
          onPress={props.onLogin}
          accessibilityLabel="登录账号"
        >
          {'登录账号'}
        </Button>
      }
    >
      <Button
        class={props.tv ? tvFocusClass() : undefined}
        variant="outline"

        disabled={props.busy || props.unready}
        loading={props.busy}
        testID="account-logout"
        ref={(ref) => props.logoutRef?.(ref)}
        onPress={props.onLogout}
        accessibilityLabel="退出登录"
      >
        {'退出登录'}
      </Button>
    </If>
  );
  const identity = () => (
    <View class="flex-row items-center min-w-0" style={{ gap: space('md') }}>
      {/* A guest has no identity to initialise, and "未" would read as a name; an outline says
          "nobody is signed in" without inventing a letter. */}
      <If
        when={props.signedIn || props.unready}
        else={<Avatar size="lg" accessibilityLabel="" fallback={<Icon icon={User} />} />}
      >
        <Avatar
          src={props.avatar}
          name={props.unready ? '…' : (props.name ?? '')}
          size="lg"
          accessibilityLabel=""
        />
      </If>
      <View class="flex-1 min-w-0" style={{ gap: space('xxs') }}>
        {/* The name is the card's value, not a heading: `section` made it outrank the real
            card titles beside it. */}
        <UiText role="title" lines={1}>
          {displayName()}
        </UiText>
      </View>
    </View>
  );
  if (!props.tv)
    return (
      <View
        testID={props.testID}
        class="flex-row flex-wrap items-center justify-between rounded-xl bg-muted/50"
        style={{ gap: space('md'), padding: space('lg') }}
      >
        <View class="grow shrink min-w-0">{identity()}</View>
        <View class="shrink-0">{action()}</View>
      </View>
    );
  return (
    <View
      testID={props.testID}
      class="rounded-xl bg-muted/50"
      style={{ padding: space('lg'), gap: space('md') }}
    >
      <View class="flex-row flex-wrap items-center justify-between" style={{ gap: space('md') }}>
        <View class="grow shrink min-w-0">{identity()}</View>
        <View class="shrink-0">{action()}</View>
      </View>
      {props.actions}
    </View>
  );
}
