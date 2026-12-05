import { Icon } from 'nsh-icon';
import { CardControl, Button, CardControls, Notice, space } from '@hongguo/ui';
import { Avatar } from '@hongguo/ui';
import { Bell, BellRing, CalendarDays, Heart, History } from 'nsh-icon-lucide';
import { Scroll, View, type ViewRef } from 'nsh';
import { ContinueSection } from './home/ContinueSection';
import { errorMessage } from '../error-messages';

import type { Store } from '../store';

/** Personal destinations reuse their existing controllers; this page owns no library copy. */
export function Mine(props: { store: Store }) {
  const account = () => props.store.account();
  let accountEntry: ViewRef | undefined;
  let history: ViewRef | undefined;
  let favorites: ViewRef | undefined;
  let following: ViewRef | undefined;
  let reservations: ViewRef | undefined;
  let notifications: ViewRef | undefined;
  return (
    <Scroll
      testID="mine-scroll"
      class="flex-1 min-h-0"
      contentStyle={{ paddingVertical: space('xs') }}
    >
      <View style={{ gap: space('lg') }}>
        <View class="items-start">
          <Button
            testID="mine-account"
            variant="ghost"

            disabled={!account() && props.store.account.loading()}

            ref={(ref) => {
              accountEntry = ref;
            }}
            onPress={() => props.store.accountPage(() => accountEntry?.focus())}
            accessibilityLabel={
              account()?.logged_in
                ? account()?.profile?.name || '账号与同步'
                : props.store.account.loading()
                  ? '账号加载中'
                  : '登录账号'
            }
          >
            {
              <View accessibilityElementsHidden>
                <Avatar
                  name={account()?.profile?.name || '账号'}
                  src={account()?.profile?.avatar ?? undefined}
                />
              </View>
            }
            {account()?.logged_in
              ? account()?.profile?.name || '账号与同步'
              : props.store.account.loading()
                ? '账号加载中'
                : '登录账号'}
          </Button>
        </View>
        <CardControls
          label="我的片库"
          onNavigate={props.store.noteFocusIntent}
          class="flex-wrap"
          gap={12}
        >
          <CardControl
            enabled={() => true}
            render={(control) => (
              <Button
                variant="outline"
                testID="mine-history"

                onPress={() => props.store.openLibrary('history', () => history?.focus())}
                accessibilityLabel="观看记录"
                ref={(controlNode) => {
                  control.ref(controlNode);
                  ((ref) => (history = ref))(controlNode);
                }}
                onFocus={() => {
                  control.onFocus();
                }}
                onBlur={() => {
                  control.onBlur();
                }}
              >
                <Icon icon={History} />
                {'观看记录'}
              </Button>
            )}
          />
          <CardControl
            enabled={() => true}
            render={(control) => (
              <Button
                variant="outline"
                testID="mine-favorites"

                onPress={() => props.store.openLibrary('favorites', () => favorites?.focus())}
                accessibilityLabel="收藏"
                ref={(controlNode) => {
                  control.ref(controlNode);
                  ((ref) => (favorites = ref))(controlNode);
                }}
                onFocus={() => {
                  control.onFocus();
                }}
                onBlur={() => {
                  control.onBlur();
                }}
              >
                <Icon icon={Heart} />
                {'收藏'}
              </Button>
            )}
          />
          <CardControl
            enabled={() => true}
            render={(control) => (
              <Button
                variant="outline"
                testID="mine-following"

                onPress={() => props.store.navigate('following', () => following?.focus())}
                accessibilityLabel="追更"
                ref={(controlNode) => {
                  control.ref(controlNode);
                  ((ref) => (following = ref))(controlNode);
                }}
                onFocus={() => {
                  control.onFocus();
                }}
                onBlur={() => {
                  control.onBlur();
                }}
              >
                <Icon icon={Bell} />
                {'追更'}
              </Button>
            )}
          />
          <CardControl
            enabled={() => true}
            render={(control) => (
              <Button
                variant="outline"
                testID="mine-reservations"

                onPress={() => props.store.navigate('reservations', () => reservations?.focus())}
                accessibilityLabel="预约"
                ref={(controlNode) => {
                  control.ref(controlNode);
                  ((ref) => (reservations = ref))(controlNode);
                }}
                onFocus={() => {
                  control.onFocus();
                }}
                onBlur={() => {
                  control.onBlur();
                }}
              >
                <Icon icon={CalendarDays} />
                {'预约'}
              </Button>
            )}
          />
          <CardControl
            enabled={() => true}
            render={(control) => (
              <Button
                testID="mine-notifications"

                variant="ghost"
                onPress={() => props.store.navigate('notifications', () => notifications?.focus())}
                accessibilityLabel="更新提醒"
                ref={(controlNode) => {
                  control.ref(controlNode);
                  ((ref) => (notifications = ref))(controlNode);
                }}
                onFocus={() => {
                  control.onFocus();
                }}
                onBlur={() => {
                  control.onBlur();
                }}
              >
                <Icon icon={BellRing} />
                {'更新提醒'}
              </Button>
            )}
          />
        </CardControls>
        <If when={props.store.account.error()}>
          <Notice
            error
            message={errorMessage(props.store.account.error(), '账号读取失败')}
            retry={props.store.account.refetch}
          />
        </If>
        <ContinueSection store={props.store} showAll={false} />
      </View>
    </Scroll>
  );
}
