import { Empty } from '@hongguo/ui';
import { Bell, BellRing, CalendarDays } from 'nsh-icon-lucide';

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

/**
 * The signed-out state of a personal page: a statement, and nothing to press.
 *
 * It shares `Empty` with every other empty region, so "there is nothing here yet" looks the same
 * wherever a reader meets it. There is deliberately no action: the rail already names this page and
 * its footer holds the account entry, so a second "登录账号" here turned an empty page into a prompt
 * and made it read as a dialog. The statement says what signing in would add, and stops.
 */
export function SignedOut(props: {
  subject: PersonalSubject;
  /** What signing in makes available here, in one sentence. */
  benefit: string;
  /** The block's selector, so a suite can assert the state without naming its copy. */
  testID?: string;
}) {
  const subject = () => subjects[props.subject];
  return (
    <Empty
      testID={props.testID}
      icon={subject().icon}
      title={`${subject().label}需要登录`}
      description={props.benefit}
    />
  );
}
