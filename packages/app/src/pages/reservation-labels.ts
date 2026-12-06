import type { ReservationItem } from '@hongguo/core-client';

/** Missing reservation identity never falls back to a series write. */
export function reservationItemId(item: ReservationItem): string {
  return item.reservation_id ? `item-${item.reservation_id}` : `series-${item.series_id}`;
}

/** Public labels win; timestamps are exact upstream Unix seconds in China time. */
export function reservationPublishLabel(item: ReservationItem): string {
  if (item.publish_text) return item.publish_text;
  if (!item.publish_time) return '';
  const date = new Date((item.publish_time + 8 * 3600) * 1000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getUTCFullYear()}年${date.getUTCMonth() + 1}月${date.getUTCDate()}日 ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} 上线`;
}
