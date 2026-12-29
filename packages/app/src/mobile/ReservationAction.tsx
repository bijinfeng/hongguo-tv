import { cleanup, effect, signal, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Button } from 'nsh-ui';
import { controlMetrics } from '../../../ui/src/index';

import { AccountActionNotice, type ActionNoticeProps } from './FollowAction';
import { createPersonalPageFocus, personalAccountScope } from '../business-row';
import { sameReservationTarget } from '../pages/reservation-labels';
import { actionIcons } from '../action-icons';
import type { ReservationTarget } from '../../../core-client/src/index';
import type { Store } from '../store';

export { sameReservationTarget } from '../pages/reservation-labels';

/** Minimal shared account capability used by calendar, details and the reservation page. */
export type ReservationStore = Pick<
  Store,
  'reservations' | 'account' | 'noteFocusIntent' | 'accountPage' | 'restoreFocus' | 'focusGuard'
>;

/** Membership and writes belong to the shared controller, not the entry's public metadata. */
export function ReservationAction(
  props: {
    store: ReservationStore;
    /** The reservation's own identity — an item or a season's series — never a product target. */
    target?: ReservationTarget;
    active: boolean;
    testID: string;
    buttonRef?: (ref: ViewRef) => void;
  },
) {
  const reservations = props.store.reservations;
  const focus = createPersonalPageFocus({
    scope: () => personalAccountScope(props.store.account()),
    section: () => (props.target ? `${props.target.kind}:${props.target.id}` : undefined),
    present: () => props.active,
    intent: props.store.focusGuard,
  });
  const actionRef = signal<ViewRef | undefined>(undefined);
  type ReturnFocus = { live: () => boolean; focusable: () => boolean };
  const returnFocus = signal<ReturnFocus | undefined>(undefined);
  let settledReturnFocus: ReturnFocus | undefined;
  const setActionRef = (ref: ViewRef) => {
    actionRef.set(ref);
    props.buttonRef?.(ref);
  };
  const signedIn = () => props.store.account()?.logged_in === true;
  // The controller's membership is unknown once its snapshot goes stale.
  const membership = () => (props.target ? reservations.membership(props.target) : undefined);
  const blocked = () =>
    !reservations.snapshot()
    || reservations.loading()
    || reservations.stale()
    || reservations.busy();
  const pending = () =>
    sameReservationTarget(reservations.mutation()?.target, props.target)
    && reservations.mutation()?.state === 'pending';
  const label = () =>
    !props.target
      ? t('reminders.action.notOpen')
      : membership() === true
      ? t('reminders.action.reminderSet')
      : t('reminders.action.remindMe');
  effect(() => {
    const plan = returnFocus();
    if (!plan || plan === settledReturnFocus) return;
    if (!plan.live()) {
      settledReturnFocus = plan;
      return;
    }
    // The dialog can close while the window is inactive; keep the plan until focus returns.
    if (!plan.focusable()) return;
    // The account may still be reconciling. Wait for a usable action on this visit.
    const ready = !signedIn() || !blocked();
    const ref = actionRef();
    if (!ready || !ref) return;
    const frame = requestAnimationFrame(() => {
      if (returnFocus() !== plan || !plan.focusable() || ref !== actionRef()) return;
      settledReturnFocus = plan;
      ref.reveal({ horizontal: 'nearest', vertical: 'nearest', animated: false });
      ref.focus();
    });
    cleanup(() => cancelAnimationFrame(frame));
  });
  const press = () => {
    const target = props.target;
    if (!focus.active() || !target) return;
    props.store.noteFocusIntent();
    if (!signedIn()) {
      let returnHandled = false;
      props.store.accountPage(() => {
        if (returnHandled || !focus.active() || !sameReservationTarget(target, props.target)) {
          return;
        }
        returnHandled = true;
        // Signing in may legitimately change owner. Only the account on the returned route can
        // claim this new plan; a later owner/season/lifecycle change invalidates it.
        returnFocus.set(focus.stamp());
      });
      props.store.restoreFocus();
      return;
    }
    if (blocked()) return;
    // Undefined membership is not a confirmed absence; explicitly request add.
    void reservations.set(target, membership() !== true).catch(() => {});
  };
  return (
    <Button
      variant='outline'
      testID={props.testID}
      ref={setActionRef}
      selected={membership() === true}
      loading={pending()}
      disabled={!props.active || !props.target || (signedIn() && blocked())}
      onPress={press}
      accessibilityLabel={label()}
    >
      <Icon
        icon={membership() === true
          ? actionIcons.reservation.selected
          : actionIcons.reservation.idle}
        size={controlMetrics('md').iconSize}
      />
      {label()}
    </Button>
  );
}

export function ReservationNotice(props: ActionNoticeProps & { store: ReservationStore }) {
  return (
    <AccountActionNotice
      store={props.store}
      controller={props.store.reservations}
      subject='reminders'
      active={props.active}
      testID={props.testID}
      showInitialLoading={props.showInitialLoading}
    />
  );
}
