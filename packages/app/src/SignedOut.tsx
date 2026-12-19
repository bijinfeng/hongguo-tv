import { t } from 'nsh/i18n';
import {
  Button,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from 'nsh-longbridge';
import { Icon } from 'nsh-icon';
import { focusClass, space } from '../../ui/src/index';
import { Bell, BellRing, CalendarDays } from 'nsh-icon-lucide';
import type { JSX, ViewRef } from 'nsh';
import type { Store } from './store';
import { createPersonalPageFocus, personalAccountScope } from './business-row';

/**
 * What a personal page holds, drawn as its own subject: the bell a reader presses on a detail
 * page to follow, the calendar they press to reserve, the bell that rings on a new episode.
 * The icon is the page's own noun, so a reader who has never signed in can still recognise the
 * page from three metres away.
 */
const subjects = {
  following: { labelKey: 'following.title', icon: Bell },
  reservations: { labelKey: 'reminders.title', icon: CalendarDays },
  notifications: { labelKey: 'notifications.title', icon: BellRing },
} as const;

export type PersonalSubject = keyof typeof subjects;

/** A guest-only page: its subject and what signing in makes available here. */
export function SignedOut(props: {
  subject: PersonalSubject;
  /** What signing in makes available here, in one sentence. */
  benefit: string;
  /** The block's selector, so a suite can assert the state without naming its copy. */
  testID?: string;
  /** The layout's own way into the sign-in flow; a layout without one leaves it out. */
  action?: JSX.Element;
  layout?: 'inline';
}) {
  const subject = () => subjects[props.subject];
  const action = props.action;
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
      <If when={action}>
        <EmptyContent class={props.layout === 'inline' ? 'w-auto shrink-0' : undefined}>
          {action}
        </EmptyContent>
      </If>
    </Empty>
  );
}

/** Opens the guest page's sign-in dialog; the target owns where the button sits in its focus order. */
export function SignedOutLogin(props: {
  store: Pick<Store, 'account' | 'accountPage' | 'focusGuard' | 'noteFocusIntent'>;
  subject: PersonalSubject;
  active: boolean;
  entryRef: (ref: ViewRef) => void;
  size?: 'lg';
}) {
  const focus = createPersonalPageFocus({
    scope: () => personalAccountScope(props.store.account()),
    present: () => props.active,
    intent: props.store.focusGuard,
  });
  let login: ViewRef | undefined;
  return (
    <Button
      class={focusClass()}
      variant='outline'
      size={props.size}
      testID={`${props.subject}-login`}
      ref={(ref) => {
        login = ref;
        props.entryRef(ref);
      }}
      onPress={() => {
        if (!focus.active() || props.store.account()?.logged_in) return;
        props.store.noteFocusIntent();
        const source = focus.stamp();
        let returned = false;
        props.store.accountPage(
          () => {
            if (returned || !focus.active() || !source.current()) return;
            returned = true;
            login?.focus();
          },
          { openLogin: true },
        );
      }}
      accessibilityLabel={t('account.signInButton')}
    >
      {t('account.signInButton')}
    </Button>
  );
}
