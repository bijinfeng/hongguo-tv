import {
  Button,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@hongguo/ui';
import { Icon } from 'nsh-icon';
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
    <Empty testID={props.testID}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon icon={subject().icon} />
        </EmptyMedia>
        <EmptyTitle>{`${subject().label}需要登录`}</EmptyTitle>
        <EmptyDescription>{props.benefit}</EmptyDescription>
      </EmptyHeader>
      <If when={props.store.target === 'tv'}>
        <EmptyContent>
          <Button
            variant="outline"
            testID={`${props.subject}-login`}
            ref={(ref) => {
              login = ref;
              props.store.primaryRef(props.subject, ref);
            }}
            onPress={() => props.store.accountPage(() => login?.focus(), { openLogin: true })}
            accessibilityLabel="登录账号"
          >
            {'登录账号'}
          </Button>
        </EmptyContent>
      </If>
    </Empty>
  );
}
