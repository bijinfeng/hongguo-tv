import type { TranslationKey } from 'nsh/i18n';
import type { SourceRestore } from '../../shared/page-contract';
import type { Store } from '../../store';

export const accountContentLabels: Record<
  'following' | 'reservations' | 'notifications' | 'updates',
  TranslationKey
> = {
  following: 'following.title',
  reservations: 'reminders.title',
  notifications: 'notifications.title',
  updates: 'account.content.updates',
};

type Activity = Exclude<keyof typeof accountContentLabels, 'updates'>;
type PersonalDestination = 'history' | 'favorites' | Activity;

/** Use the Store's library tab and navigation policy; the view supplies its actual source. */
export function openPersonalDestination(
  store: Pick<Store, 'openLibrary' | 'navigate' | 'noteFocusIntent' | 'restoreFocus'>,
  id: PersonalDestination,
  restore?: SourceRestore,
) {
  store.noteFocusIntent();
  if (id === 'history' || id === 'favorites') store.openLibrary(id, restore);
  else store.navigate(id, restore);
  store.restoreFocus();
}

export interface AccountContentActions {
  onFollowing: () => void;
  onReservations: () => void;
  onNotifications?: () => void;
  /** Closing updates returns to the control that invoked it. */
  onUpdates?: (restore: SourceRestore) => void;
}

export function createAccountContentActions(
  store: Pick<Store, 'navigate' | 'openLibrary' | 'noteFocusIntent' | 'restoreFocus'>,
  hasNotifications: boolean,
  openUpdates?: AccountContentActions['onUpdates'],
): AccountContentActions {
  const open = (id: Activity) => () => {
    openPersonalDestination(store, id);
  };
  return {
    onFollowing: open('following'),
    onReservations: open('reservations'),
    onNotifications: hasNotifications ? open('notifications') : undefined,
    onUpdates: openUpdates,
  };
}
