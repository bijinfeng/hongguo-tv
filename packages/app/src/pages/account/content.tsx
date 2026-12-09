import {
  CardControl,
  ActionRow,
  Button,
  CardControls,
  UiText,
  space,
  tvFocusClass,
} from '@hongguo/ui';
import { View, type JSX, type ViewRef } from 'nsh';
import { AccountCard } from './card';
import { Bell, BellRing, CalendarDays, Download } from 'nsh-icon-lucide';

/** The account's content destinations; navigation and focus stay with the page. */
export interface AccountContentActions {
  onFollowing: () => void;
  onReservations: () => void;
  onNotifications?: () => void;
  onUpdates?: () => void;
  /** The entry row itself, so closing the update dialog restores this exact source. */
  onUpdatesRef?: (ref: ViewRef) => void;
  signedIn?: boolean;
}

/**
 * The account-backed destinations on desktop.
 */
export function AccountContent(props: AccountContentActions) {
  return (
    <AccountCard title="我的内容" testID="account-content">
      <View style={{ gap: space('xxs') }}>
        <ActionRow
          label="追更"
          leadingIcon={Bell}
          testID="account-following"
          onPress={props.onFollowing}
        />
        <ActionRow
          label="预约"
          leadingIcon={CalendarDays}
          testID="account-reservations"
          onPress={props.onReservations}
        />
        <If when={props.onNotifications}>
          <ActionRow
            label="更新提醒"
            leadingIcon={BellRing}
            testID="account-notifications"
            onPress={props.onNotifications!}
          />
        </If>
        <If when={props.onUpdates}>
          <ActionRow
            label="应用更新"
            leadingIcon={Download}
            testID="account-updates"
            buttonRef={props.onUpdatesRef}
            onPress={props.onUpdates!}
          />
        </If>
      </View>
      <If when={props.signedIn === false}>
        <UiText role="meta" tone="muted">
          登录后可查看这些内容。
        </UiText>
      </If>
    </AccountCard>
  );
}

/** The same destinations as remote-sized actions, for the TV identity card's lower band. */
export function AccountContentActions(props: AccountContentActions): JSX.Element {
  return (
    <CardControls label="我的内容" class="w-full">
      <CardControl
        enabled={() => true}
        render={(control) => (
          <Button
            variant="outline"
            class={tvFocusClass('action')}

            testID="account-following"
            onPress={props.onFollowing}
            accessibilityLabel="追更"
            ref={(controlNode) => {
              control.ref(controlNode);
            }}
            onFocus={() => {
              control.onFocus();
            }}
            onBlur={() => {
              control.onBlur();
            }}
          >
            {'追更'}
          </Button>
        )}
      />
      <CardControl
        enabled={() => true}
        render={(control) => (
          <Button
            variant="outline"
            class={tvFocusClass('action')}

            testID="account-reservations"
            onPress={props.onReservations}
            accessibilityLabel="预约"
            ref={(controlNode) => {
              control.ref(controlNode);
            }}
            onFocus={() => {
              control.onFocus();
            }}
            onBlur={() => {
              control.onBlur();
            }}
          >
            {'预约'}
          </Button>
        )}
      />
      <If when={props.onNotifications}>
        <CardControl
          enabled={() => true}
          render={(control) => (
            <Button
              variant="outline"
              class={tvFocusClass('action')}

              testID="account-notifications"
              onPress={props.onNotifications!}
              accessibilityLabel="更新提醒"
              ref={(controlNode) => {
                control.ref(controlNode);
              }}
              onFocus={() => {
                control.onFocus();
              }}
              onBlur={() => {
                control.onBlur();
              }}
            >
              {'更新提醒'}
            </Button>
          )}
        />
      </If>
      <If when={props.onUpdates}>
        <CardControl
          enabled={() => true}
          render={(control) => (
            <Button
              variant="outline"
              class={tvFocusClass('action')}

              testID="account-updates"

              onPress={props.onUpdates!}
              accessibilityLabel="应用更新"
              ref={(controlNode) => {
                control.ref(controlNode);
                props.onUpdatesRef?.(controlNode);
              }}
              onFocus={() => {
                control.onFocus();
              }}
              onBlur={() => {
                control.onBlur();
              }}
            >
              {'应用更新'}
            </Button>
          )}
        />
      </If>
    </CardControls>
  );
}
