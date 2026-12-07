import { Empty } from '@hongguo/ui';
import { Bell, BellRing, CalendarDays } from 'nsh-icon-lucide';
import type { ViewRef } from 'nsh';
import type { Store } from './store';

/**
 * What a personal page holds, drawn as its own subject: the bell a reader presses on a detail
 * page to follow, the calendar they press to reserve, the bell that rings on a new episode.
 * The icon is the page's own noun, so a reader who has never signed in can still recognise the
 * page from three metres away.
 */
const subjects = {
  following: { label: '追更', icon: Bell },
  reservations: { label: '预约', icon: CalendarDays },
  notifications: { label: '更新提醒', icon: BellRing },
} as const;

export type PersonalSubject = keyof typeof subjects;

/** TV can open the existing sign-in flow directly from a guest-only page. */
export function SignedOut(props: {
  store: Store;
  subject: PersonalSubject;
  /** What signing in makes available here, in one sentence. */
  benefit: string;
  /** The block's selector, so a suite can assert the state without naming its copy. */
  testID?: string;
}) {
  const subject = () => subjects[props.subject];
  let login: ViewRef | undefined;
  return (
    <Empty
      testID={props.testID}
      icon={subject().icon}
      title={`${subject().label}需要登录`}
      description={props.benefit}
      action={
        props.store.target === 'tv'
          ? {
              label: '登录账号',
              testID: `${props.subject}-login`,
              buttonRef: (ref) => {
                login = ref;
                props.store.primaryRef(props.subject, ref);
              },
              onPress: () => props.store.accountPage(() => login?.focus(), { openLogin: true }),
            }
          : undefined
      }
    />
  );
}
