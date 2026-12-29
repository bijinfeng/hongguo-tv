import { t } from 'nsh/i18n';
import { dramaTitle } from '../../content-labels';

import type { Account, NotificationItem } from '../../../../core-client/src/index';
import type { Store } from '../../store';

export function notificationLabel(item: NotificationItem): string {
  return item.kind === 'reservation_online'
    ? t('notifications.item.label.reservationOnline')
    : t('notifications.item.label.followUpdate');
}

/** The title is the drama title; an absent title uses the localized fallback. */
export function notificationTitle(item: NotificationItem): string {
  return dramaTitle(item.title);
}

/** The detail line is derived from the structured kind and episode, never the backend message. */
export function notificationDetail(item: NotificationItem): string {
  if (item.kind === 'reservation_online') return t('notifications.item.detail.reservationOnline');
  return item.episode !== undefined
    ? t('notifications.item.detail.followUpdateEpisode', { episode: item.episode })
    : notificationLabel(item);
}

/** Whether the detail line already names the episode. */
export function notificationRepeatsEpisode(item: NotificationItem): boolean {
  return item.kind === 'follow_update' && item.episode !== undefined;
}

/** Neutral notifications controller projection; targets own list refs and focus recovery. */
export function createNotificationsPageModel(props: {
  store: Pick<Store, 'notifications'> & { account: () => Account | undefined };
}) {
  const notifications = props.store.notifications;
  const signedIn = () => props.store.account()?.logged_in === true;
  const items = () => notifications.snapshot()?.items ?? [];
  return {
    notifications,
    items,
    signedIn,
    reading: (id: string) => notifications.mutation()?.id === id,
    mutationPending: () => notifications.mutation()?.state === 'pending',
    refresh: () => notifications.refresh(),
    retry: () => notifications.retry(),
    markRead: (id: string) => notifications.markRead(id),
    markAll: () => notifications.markAllRead(),
  };
}

export type NotificationsPageModel = ReturnType<typeof createNotificationsPageModel>;
export type { NotificationItem };
