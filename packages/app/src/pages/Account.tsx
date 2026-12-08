import { Scroll, View, signal, cleanup, effect, lifecycle, type ViewRef } from 'nsh';
import { BackButton, Notice, UiText, space } from '@hongguo/ui';
import { errorMessage } from '../error-messages';
import { createAccountState, type AccountUiState } from '../account-state';
import { AccountLibrary } from '../AccountLibrary';
import { AccountIdentity } from './account/identity';
import { AccountContent, AccountContentActions } from './account/content';
import { LoginDialog } from './account/login-dialog';
import { desktopContentFrame } from '../shell/ContentColumn';

import type { Store } from '../store';

/** Shared account flow; density comes from the app root. */
export function Account(props: {
  store: Store;
  tv?: boolean;
  openLogin?: boolean;
  openUpdates?: (restore: () => void) => void;
  openNotifications?: (restore: () => void) => void;
}) {
  let loginRef: ViewRef | undefined;
  let logoutRef: ViewRef | undefined;
  let updatesRowRef: ViewRef | undefined;
  const dialogOpen = signal(false);
  const view = signal<AccountUiState>({
    method: 'qr',
    busy: false,
    error: '',
    country: '+86',
    phone: '',
    code: '',
    retryIn: 0,
    expired: false,
  });
  const flow = createAccountState({
    account: () => props.store.account(),
    command: (command, abort) => props.store.accountCommand(command, abort),
    onChange: (state) => view.set(state),
  });
  const pageActive = () =>
    lifecycle() === 'active' && props.store.nav.routes().at(-1)?.name === 'account';
  let openLogin = props.openLogin === true;
  effect(() => {
    const active = pageActive();
    const signedIn = props.store.account()?.logged_in === true;
    if (active && openLogin) {
      openLogin = false;
      if (!signedIn) dialogOpen.set(true);
    }
    if (!active || signedIn) dialogOpen.set(false);
    // Authenticated page actions stay active; only an open dialog owns a guest attempt.
    flow.setActive(active && (signedIn || dialogOpen()));
  });
  cleanup(() => flow.dispose());
  const failure = () =>
    view().error ||
    errorMessage(props.store.account.error() || props.store.account()?.error, '账号操作未完成');
  const blocked = () => view().busy || props.store.account.loading();
  const qrAllowed = () => props.store.account()?.qr_login_available === true;
  const phoneAllowed = () => props.store.account()?.phone_login_available === true;
  const refresh = async () => {
    try {
      await flow.cancel();
      props.store.account.refetch();
    } catch {
      // The controller keeps an unconfirmed cancellation sealed for the next explicit retry.
    }
  };
  const open = (section: 'following' | 'reservations' | 'notifications') => () => {
    props.store.noteFocusIntent();
    props.store.navigate(section);
    props.store.restoreFocus();
  };
  const content = {
    onFollowing: open('following'),
    onReservations: open('reservations'),
    onNotifications: props.openNotifications ? open('notifications') : undefined,
    onUpdates: props.openUpdates
      ? () => {
          // Closing the update dialog returns to the entry that opened it, not the login row.
          props.openUpdates?.(() => updatesRowRef?.focus());
        }
      : undefined,
    onUpdatesRef: (ref: ViewRef) => {
      updatesRowRef = ref;
    },
  };
  return (
    <View class="flex-1">
      <Scroll
        testID="account-scroll"
        class="flex-1 min-h-0"
        contentStyle={{ flexDirection: 'column' }}
      >
        <View
          class={props.tv ? 'gap-4' : undefined}
          style={
            props.tv ? { paddingBottom: space('xl') } : desktopContentFrame({ gap: space('lg') })
          }
        >
          <View style={{ gap: props.tv ? undefined : space('xs') }}>
            <BackButton
              testID="account-back"
              label={props.store.backLabel()}
              target={props.store.target}
              onPress={() => props.store.back()}
            />
            <If when={!props.tv}>
              <UiText role="page">我的账号</UiText>
            </If>
          </View>
          <AccountIdentity
            name={props.store.account()?.profile?.name}
            avatar={props.store.account()?.profile?.avatar ?? undefined}
            signedIn={props.store.account()?.logged_in === true}
            unready={!props.store.account() && props.store.account.loading()}
            busy={blocked()}
            tv={props.tv}
            testID="account-summary"
            actions={props.tv ? <AccountContentActions {...content} /> : undefined}
            loginRef={(ref) => {
              loginRef = ref;
            }}
            logoutRef={(ref) => {
              logoutRef = ref;
            }}
            onLogin={() => dialogOpen.set(true)}
            onLogout={() => {
              void flow.logout();
            }}
          />
          <If when={!props.tv} else={<AccountLibrary store={props.store} tv />}>
            <View class="flex-row flex-wrap items-start" style={{ gap: space('md') }}>
              <View class="grow basis-64 min-w-0">
                <AccountLibrary store={props.store} />
              </View>
              <View class="grow basis-64 min-w-0">
                <AccountContent {...content} signedIn={props.store.account()?.logged_in} />
              </View>
            </View>
          </If>
          <If when={failure() && !dialogOpen()}>
            <Notice
              error
              message={failure()}
              retry={() => {
                void refresh();
              }}
            />
          </If>
        </View>
      </Scroll>
      <LoginDialog
        open={dialogOpen()}
        onOpenChange={(open) => dialogOpen.set(open)}
        view={view()}
        flow={flow}
        qrAllowed={qrAllowed()}
        phoneAllowed={phoneAllowed()}
        blocked={blocked()}
        failure={failure()}
        tv={!!props.tv}
        onRetry={() => {
          void refresh();
        }}
        returnFocus={() => {
          if (!pageActive()) return;
          if (props.openLogin) props.store.back();
          else if (props.store.account()?.logged_in) logoutRef?.focus();
          else loginRef?.focus();
        }}
      />
    </View>
  );
}
