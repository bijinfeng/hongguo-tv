import { Avatar, Button, SettingsSection, UiText, space } from '@hongguo/ui';
import { Icon } from 'nsh-icon';
import { UserRound } from 'nsh-icon-lucide';
import { View, type ViewRef } from 'nsh';

import type { Store } from '../../store';

/** Account entry only; account state itself stays owned by the store and account page. */
export function SettingsAccount(props: { store: Store }) {
  let accountRef: ViewRef | undefined;
  const name = () => props.store.account()?.profile?.name;
  const signedIn = () => props.store.account()?.logged_in === true;
  /** An unsettled read is neither guest nor signed in, and must not claim the guest row. */
  const unready = () => !props.store.account() && props.store.account.loading();
  const displayName = () =>
    unready() ? '正在读取账号状态…' : signedIn() ? name() || '已登录' : '未登录';
  const hint = () =>
    unready() ? '请稍候。' : signedIn() ? '观看记录会同步到该账号。' : '观看记录只保存在本机。';
  return (
    <SettingsSection title="账号">
      <View
        testID="settings-account-row"
        class="flex-row items-center justify-between"
        style={{ gap: space('md'), paddingVertical: space('md') }}
      >
        <View class="flex-row items-center min-w-0" style={{ gap: space('sm') }}>
          <Avatar
            src={props.store.account()?.profile?.avatar ?? undefined}
            name={signedIn() && !unready() ? name() : undefined}
            size="lg"
            accessibilityLabel=""
            fallback={<Icon icon={UserRound} />}
          />
          <View class="flex-1 min-w-0" style={{ gap: space('xxs') }}>
            <UiText role="title" lines={1}>
              {displayName()}
            </UiText>
            <UiText role="meta" tone="muted">
              {hint()}
            </UiText>
          </View>
        </View>
        <Button
          variant="ghost"
          size="sm"
          ref={(ref) => {
            accountRef = ref;
          }}
          onPress={() => props.store.accountPage(() => accountRef?.focus())}
          testID="settings-account"
          accessibilityLabel="查看账号"
          icon="user"
        >
          {'查看账号'}
        </Button>
      </View>
    </SettingsSection>
  );
}
