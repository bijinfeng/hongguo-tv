import { t } from 'nsh/i18n';
import { Bell, BellRing, CalendarDays } from 'nsh-icon-lucide';
import { MobileEmpty } from '../../../ui/src/mobile';
import type { Store } from '../store';

export type MobileSignedOutSubject = 'following' | 'reservations' | 'notifications';

const subjects = {
  following: { labelKey: 'following.title', icon: Bell },
  reservations: { labelKey: 'reminders.title', icon: CalendarDays },
  notifications: { labelKey: 'notifications.title', icon: BellRing },
} as const;

/** Mobile guest state: subject icon, one benefit line and the sign-in action. */
export function MobileSignedOut(props: {
  store: Store;
  subject: MobileSignedOutSubject;
  benefit: string;
  minHeight?: number;
  testID?: string;
  loginTestID?: string;
}) {
  const subject = () => subjects[props.subject];
  return (
    <MobileEmpty
      icon={subject().icon}
      title={t('account.signInRequired', { subject: t(subject().labelKey) })}
      description={props.benefit}
      actionLabel={t('account.signInButton')}
      actionTestID={props.loginTestID}
      minHeight={props.minHeight}
      onAction={() => props.store.accountPage(() => {}, { openLogin: true })}
      testID={props.testID}
    />
  );
}
