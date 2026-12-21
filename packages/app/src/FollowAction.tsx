import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Button } from 'nsh-longbridge';
import {
  CinemaButton,
  CinemaRailButton,
  controlMetrics,
  focusClass,
  Notice,
  UiText,
} from '../../ui/src/index';
import { View, type ViewRef } from 'nsh';

import type { Drama } from '../../core-client/src/index';
import type { Store } from './store';
import { actionIcons } from './action-icons';

/** The same account action rendered on a page, in a cinema band, or on the overlay rail. */
export type ActionVariant = 'page' | 'cinema' | 'rail';

type PageAppearance = 'outline' | 'emphasized';

export type ActionSurface = {
  variant?: ActionVariant;
  /** Compatibility for callers not yet migrated to `variant="cinema"`. */
  cinema?: boolean;
  /** Compatibility for callers not yet migrated to `variant="rail"`. */
  rail?: boolean;
};

export function actionVariant(surface: ActionSurface): ActionVariant {
  return surface.variant ?? (surface.rail ? 'rail' : surface.cinema ? 'cinema' : 'page');
}

/** One visual contract for both account actions; it neither reads membership nor writes. */
export function AccountActionButton(props: {
  variant: ActionVariant;
  pageAppearance?: PageAppearance;
  testID: string;
  label: string;
  icon: string;
  selectedIcon?: string;
  selected: boolean;
  pending: boolean;
  disabled: boolean;
  onPress: () => void;
  buttonRef?: (ref: ViewRef) => void;
}) {
  const emphasized = () => props.pageAppearance === 'emphasized';
  return (
    <If
      when={props.variant === 'page'}
      else={
        <If
          when={props.variant === 'rail'}
          else={
            <CinemaButton
              testID={props.testID}
              label={props.label}
              icon={props.icon}
              selectedIcon={props.selectedIcon}
              buttonRef={props.buttonRef}
              selected={props.selected}
              pending={props.pending}
              disabled={props.disabled}
              onPress={props.onPress}
            />
          }
        >
          <CinemaRailButton
            testID={props.testID}
            label={props.label}
            icon={props.icon}
            selectedIcon={props.selectedIcon}
            buttonRef={props.buttonRef}
            selected={props.selected}
            pending={props.pending}
            disabled={props.disabled}
            onPress={props.onPress}
          />
        </If>
      }
    >
      <Button
        class={focusClass()}
        variant={emphasized() ? 'secondary' : 'outline'}
        size={emphasized() ? 'lg' : undefined}
        style={emphasized()
          ? { paddingHorizontal: controlMetrics('lg').iconPaddingHorizontal }
          : undefined}
        testID={props.testID}
        ref={(ref) => props.buttonRef?.(ref)}
        selected={props.selected}
        loading={props.pending}
        disabled={props.disabled}
        onPress={props.onPress}
        accessibilityLabel={props.label}
      >
        <Icon
          icon={props.selected && props.selectedIcon ? props.selectedIcon : props.icon}
          size={controlMetrics(emphasized() ? 'lg' : 'md').iconSize}
        />
        {props.label}
      </Button>
    </If>
  );
}

/** Shared detail action; membership and all network work belong to the store. */
export function FollowAction(
  props: ActionSurface & {
    store: Store;
    drama?: Drama;
    active: boolean;
    /** The caller's page button treatment; player surfaces ignore it. */
    pageAppearance?: PageAppearance;
    buttonRef?: (ref: ViewRef) => void;
  },
) {
  const follow = props.store.follow;
  const signedIn = () => props.store.account()?.logged_in === true;
  // The controller only knows membership while its list is current.
  const membership = () => (props.drama ? follow.membership(props.drama.series_id) : undefined);
  const ended = () => props.drama?.series_status === 'ended' && membership() !== true;
  const pending = () =>
    follow.mutation()?.series_id === props.drama?.series_id
    && follow.mutation()?.state === 'pending';
  const label = () =>
    membership() === true
      ? t('following.action.following')
      : signedIn() && ended()
      ? t('following.action.ended')
      : t('following.action.follow');
  const blocked = () =>
    !props.active
    || !props.drama
    || props.drama.content_type === '1003'
    || (signedIn() && (membership() === undefined || follow.stale() || follow.busy() || ended()));
  const press = () => {
    if (blocked() || !props.drama) return;
    props.store.noteFocusIntent();
    if (!signedIn()) {
      props.store.accountPage();
      props.store.restoreFocus();
      return;
    }
    void follow.set(props.drama.series_id, !membership()).catch(() => {});
  };
  return (
    <AccountActionButton
      variant={actionVariant(props)}
      pageAppearance={props.pageAppearance
        ?? (props.variant === undefined && props.store.target === 'desktop'
          ? 'emphasized'
          : 'outline')}
      testID='detail-follow'
      label={label()}
      icon={actionIcons.follow.idle}
      selectedIcon={actionIcons.follow.selected}
      selected={membership() === true}
      pending={pending()}
      buttonRef={props.buttonRef}
      disabled={blocked()}
      onPress={press}
    />
  );
}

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
                class={focusClass()}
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
