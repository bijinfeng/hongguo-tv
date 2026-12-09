import {
  ActionRow,
  Avatar,
  Button,
  CardControls,
  Notice,
  space,
  tvFocusClass,
  UiText,
} from '@hongguo/ui';
import {
  Bell,
  BellRing,
  CalendarDays,
  ChevronRight,
  Heart,
  History,
  UserRound,
} from 'nsh-icon-lucide';
import { Icon } from 'nsh-icon';
import { platform, Scroll, signal, View, type ViewRef } from 'nsh';
import { errorMessage } from '../error-messages';
import { ContinueSection } from '../pages/home/ContinueSection';
import { TV_TOP } from '../shell/PageScroll';

import type { Store } from '../store';

const destinations = [
  { id: 'history', label: '观看记录', icon: History },
  { id: 'favorites', label: '收藏', icon: Heart },
  { id: 'following', label: '追更', icon: Bell },
  { id: 'reservations', label: '预约', icon: CalendarDays },
  { id: 'notifications', label: '更新提醒', icon: BellRing },
] as const;

export function Mine(props: { store: Store }) {
  const width = signal(0);
  const stacked = () => width() > 0 && width() < 620;
  const account = props.store.account;
  const identity = () =>
    account()?.logged_in
      ? account()?.profile?.name || '账号与同步'
      : account.loading()
        ? '账号加载中'
        : '登录账号';
  let accountEntry: ViewRef | undefined;
  return (
    <Scroll
      testID="mine-scroll"
      class="flex-1 min-h-0"
      onLayout={({ bounds }) => width.set(bounds.size.width)}
      contentStyle={{
        paddingTop: TV_TOP,
        paddingBottom: space('sm'),
        paddingHorizontal: platform.os === 'web' ? space('xs') : undefined,
      }}
    >
      <View class={stacked() ? undefined : 'flex-row items-start'} style={{ gap: space('lg') }}>
        <View style={{ width: stacked() ? '100%' : 212, gap: space('sm') }}>
          <Button
            testID="mine-account"
            size="lg"
            variant="ghost"
            class={`w-full justify-start ${tvFocusClass('row')}`}
            disabled={!account() && account.loading()}
            ref={(ref) => {
              accountEntry = ref;
            }}
            onPress={() => props.store.accountPage(() => accountEntry?.focus())}
            accessibilityLabel={identity()}
          >
            <View class="w-full flex-row items-center" style={{ gap: space('sm') }}>
              <Avatar
                size="lg"
                name={account()?.profile?.name}
                src={account()?.profile?.avatar}
                accessibilityLabel=""
                fallback={<Icon icon={UserRound} />}
              />
              <View class="min-w-0 flex-1">
                <UiText role="body" weight="strong" lines={1}>
                  {identity()}
                </UiText>
              </View>
              <Icon icon={ChevronRight} class="text-muted-foreground" />
            </View>
          </Button>
          <If when={account.error()}>
            <Notice
              error
              message={errorMessage(account.error(), '账号读取失败')}
              retry={account.refetch}
            />
          </If>
          <View class="rounded-xl bg-muted/50" style={{ padding: space('xs') }}>
            <CardControls
              label="我的片库"
              vertical
              onNavigate={props.store.noteFocusIntent}
              gap={space('xxs')}
            >
              <Each of={destinations} key={(destination) => destination.id}>
                {(destination) => {
                  let entry: ViewRef | undefined;
                  const restore = () => entry?.focus();
                  return (
                    <ActionRow
                      target="tv"
                      testID={`mine-${destination().id}`}
                      label={destination().label}
                      leadingIcon={destination().icon}
                      buttonRef={(ref) => {
                        entry = ref;
                      }}
                      onPress={() => {
                        const id = destination().id;
                        if (id === 'history' || id === 'favorites')
                          props.store.openLibrary(id, restore);
                        else props.store.navigate(id, restore);
                      }}
                    />
                  );
                }}
              </Each>
            </CardControls>
          </View>
        </View>
        <View class={stacked() ? undefined : 'flex-1 min-w-0'} style={{ paddingTop: space('xs') }}>
          <ContinueSection store={props.store} showAll={false} />
        </View>
      </View>
    </Scroll>
  );
}
