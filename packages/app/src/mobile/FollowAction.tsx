import { t } from 'nsh/i18n';
import { Button } from 'nsh-ui';
import { View } from 'nsh';
import { UiText } from '../../../ui/src/index';
import { Notice } from '../../../ui/src/mobile';
import type { Store } from '../store';

type ActionRecovery = {
  mutation: () => { state: 'pending' | 'unknown' | 'unconfirmed'; enabled: boolean } | undefined;
  snapshot: () => unknown;
  loading: () => boolean;
  stale: () => boolean;
  error: () => string;
  refresh: () => Promise<unknown>;
  retry: () => Promise<unknown>;
};

export type ActionNoticeProps = {
  active: boolean;
  testID: string;
  showInitialLoading?: boolean;
};

/** Recovery always targets the controller's original intent; refresh is a read, never a retry. */
export function AccountActionNotice(
  props: ActionNoticeProps & {
    store: Pick<Store, 'account' | 'noteFocusIntent'>;
    controller: ActionRecovery;
    subject: 'following' | 'reminders';
  },
) {
  const state = props.controller;
  const mutation = () => state.mutation();
  const unresolved = () => ['unknown', 'unconfirmed'].includes(mutation()?.state ?? '');
  const following = () => props.subject === 'following';
  const message = () =>
    unresolved()
      ? mutation()?.state === 'unconfirmed'
        ? t(following() ? 'following.action.unconfirmed' : 'reminders.action.unconfirmed')
        : t(following() ? 'following.action.unknown' : 'reminders.action.unknown')
      : state.error()
        || (!state.loading() && state.stale()
          ? t(following() ? 'following.action.stale' : 'reminders.action.stale')
          : '');
  const retryLabel = () =>
    following()
      ? mutation()?.enabled
        ? t('following.action.retryFollow')
        : t('following.action.retryUnfollow')
      : mutation()?.enabled
      ? t('reminders.action.retryRemind')
      : t('reminders.action.retryCancel');
  const refresh = () => {
    if (props.active && mutation()?.state !== 'pending') {
      props.store.noteFocusIntent();
      void state.refresh().catch(() => {});
    }
  };
  return (
    <If when={props.store.account()?.logged_in}>
      <If when={props.showInitialLoading !== false && state.loading() && !state.snapshot()}>
        <UiText tone='muted' testID={`${props.testID}-loading`}>
          {t(following() ? 'following.action.loading' : 'reminders.action.loading')}
        </UiText>
      </If>
      <If when={message()}>
        <View class='gap-3' testID={props.testID}>
          <Notice
            error
            message={message()}
            retryLabel={t('library.action.refreshStatus')}
            retry={refresh}
          />
          <If when={unresolved()}>
            <View class='flex-row'>
              <Button
                variant='outline'
                testID={`${props.testID}-retry`}
                disabled={!props.active || state.loading()}
                onPress={() => {
                  if (props.active) {
                    props.store.noteFocusIntent();
                    void state.retry().catch(() => {});
                  }
                }}
                accessibilityLabel={retryLabel()}
              >
                {retryLabel()}
              </Button>
            </View>
          </If>
        </View>
      </If>
    </If>
  );
}

export function FollowNotice(props: ActionNoticeProps & { store: Store }) {
  return (
    <AccountActionNotice
      store={props.store}
      controller={props.store.follow}
      subject='following'
      active={props.active}
      testID={props.testID}
      showInitialLoading={props.showInitialLoading}
    />
  );
}
