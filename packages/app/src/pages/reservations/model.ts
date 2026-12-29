import { t } from 'nsh/i18n';

import type { ReservationItem, ReservationTarget } from '../../../../core-client/src/index';
import type { Store } from '../../store';
import {
  reservationItemTarget,
  reservationModeLabel,
  sameReservationTarget,
} from '../reservation-labels';
import type { ReservationMode } from '../reservation-labels';

export {
  reservationItemDrama,
  reservationItemId,
  reservationItemTarget,
  reservationModeLabel,
  sameReservationTarget,
} from '../reservation-labels';
export { reservationModes, reservationPublishLabel } from '../reservation-labels';
export type { ReservationMode } from '../reservation-labels';

/** Read-only reservation projections and commands; targets supply the mode and own interaction. */
export function createReservationsPageModel(props: {
  store: Pick<Store, 'reservations' | 'account'>;
}) {
  const reservations = props.store.reservations;
  const signedIn = () => props.store.account()?.logged_in === true;
  const items = (mode: () => ReservationMode) =>
    (reservations.snapshot()?.items ?? []).filter((item) => item.online === (mode() === 'online'));
  const emptyMessage = (mode: () => ReservationMode) => {
    const status = reservationModeLabel(mode());
    return reservations.stale()
      ? t('reminders.empty.stale', { status })
      : t('reminders.empty.none', { status });
  };
  const blocked = () => reservations.loading() || reservations.busy() || reservations.stale();
  return {
    reservations,
    signedIn,
    items,
    emptyMessage,
    blocked,
    mutationPending: () => reservations.mutation()?.state === 'pending',
    pending: (item: ReservationItem) =>
      sameReservationTarget(reservations.mutation()?.target, reservationItemTarget(item))
      && reservations.mutation()?.state === 'pending',
    refresh: () => reservations.refresh(),
    setReservation: (target: ReservationTarget, value: boolean) => reservations.set(target, value),
  };
}

export type ReservationsPageModel = ReturnType<typeof createReservationsPageModel>;
