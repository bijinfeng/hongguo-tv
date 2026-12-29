import { t } from 'nsh/i18n';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from 'nsh-ui';
import { Icon } from 'nsh-icon';
import { space } from '../../ui/src/index';
import { Bell, BellRing, CalendarDays } from 'nsh-icon-lucide';
import type { JSX } from 'nsh';

/** The subject metadata and passive empty-state content are identical across callers. */
const subjects = {
  following: { labelKey: 'following.title', icon: Bell },
  reservations: { labelKey: 'reminders.title', icon: CalendarDays },
  notifications: { labelKey: 'notifications.title', icon: BellRing },
} as const;

export type PersonalSubject = keyof typeof subjects;

/** A passive guest state. The target supplies its own action and owns its interaction lifetime. */
export function SignedOut(props: {
  subject: PersonalSubject;
  /** What signing in makes available here, in one sentence. */
  benefit: string;
  /** The block's selector, so a suite can assert the state without naming its copy. */
  testID?: string;
  /** The target's action is a slot, never constructed by this shared content leaf. */
  action?: JSX.Element;
  layout?: 'inline';
}) {
  const subject = () => subjects[props.subject];
  return (
    <Empty
      testID={props.testID}
      class={props.layout === 'inline' ? 'flex-row flex-wrap justify-between' : undefined}
      style={props.layout === 'inline' ? { padding: space('lg'), gap: space('md') } : undefined}
    >
      <EmptyHeader
        class={props.layout === 'inline' ? 'items-start flex-1 min-w-0 max-w-none' : undefined}
      >
        <If when={props.layout !== 'inline'}>
          <EmptyMedia variant='icon'>
            <Icon icon={subject().icon} />
          </EmptyMedia>
        </If>
        <EmptyTitle class={props.layout === 'inline' ? 'text-left' : undefined}>
          {t('account.signInRequired', { subject: t(subject().labelKey) })}
        </EmptyTitle>
        <EmptyDescription class={props.layout === 'inline' ? 'text-left' : undefined}>
          {props.benefit}
        </EmptyDescription>
      </EmptyHeader>
      <If when={props.action}>
        <EmptyContent class={props.layout === 'inline' ? 'w-auto shrink-0' : undefined}>
          {props.action}
        </EmptyContent>
      </If>
    </Empty>
  );
}
