import { t } from 'nsh/i18n';
import type { ReservationItem, ReservationTarget } from '../../../core-client/src/index';
import { unixStampLabel } from '../format';

/** Exact reservation identity; an item identifier never becomes a playable series identifier. */
export function sameReservationTarget(a?: ReservationTarget, b?: ReservationTarget): boolean {
  return !!a && !!b && a.kind === b.kind && a.id === b.id;
}

/** A row opens a real detail only after the reserved show goes online. */
export const reservationItemDrama = (item: ReservationItem) => item.online ? item.drama : undefined;

/** The two groups the page splits a reader's reservations into. */
export type ReservationMode = 'upcoming' | 'online';
export const reservationModes: readonly ReservationMode[] = ['upcoming', 'online'];

export const reservationModeLabel = (mode: ReservationMode) =>
  mode === 'online' ? t('reminders.mode.online') : t('reminders.mode.upcoming');

/** A page row writes through its own reservation item, never through the series it may name. */
export function reservationItemTarget(item: ReservationItem): ReservationTarget {
  return { kind: 'item', id: item.reservation_id ?? '' };
}

/** Missing reservation identity never falls back to a series write. */
export function reservationItemId(item: ReservationItem): string {
  return item.reservation_id ? `item-${item.reservation_id}` : `series-${item.series_id}`;
}

/** Public labels win; timestamps are exact upstream Unix seconds in China time. */
export function reservationPublishLabel(item: ReservationItem): string {
  if (item.publish_text) return item.publish_text;
  if (!item.publish_time) return '';
  return t('reminders.publish.releaseAt', { time: unixStampLabel(item.publish_time) });
}
