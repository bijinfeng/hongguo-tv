import { View } from 'nsh';
import { Button, Icon, UiText, controlMetrics, space } from '@hongguo/ui';
import type { ViewRef } from 'nsh';
import type { IconTone } from '@hongguo/ui';
import type { Store } from './store';
import { Bell, BellRing, CalendarDays } from 'nsh-icon-lucide';

/** The large avatar's diameter, from the recipe that already defines it: control height plus
 * one large step. Reusing the expression keeps this mark on the same scale as an avatar. */
const markSide = () => controlMetrics().height + space('lg');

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
 * The signed-out state of a personal page.
 *
 * Laid out as page composition rather than a card: DESIGN.md keeps ordinary sections on
 * whitespace and reserves `Surface` for an object that carries content ("普通栏目先用留白分组，
 * 不为每段文字加 Surface"). The first draft wrapped one sentence in a Surface, which put a grey
 * box on an empty page and read as an error.
 *
 * The mark gives the empty page a subject to look at without promising rows the account may
 * still not have. Copy names the gesture that fills the page (在详情页点「追更」) because the
 * reader has not seen it working yet.
 */
export function SignedOut(props: {
  store: Store;
  subject: PersonalSubject;
  /** What signing in makes available here, in one sentence. */
  benefit: string;
  /** The login action's own selector, so a suite that addresses the action keeps working. */
  testID: string;
  buttonRef?: (ref: ViewRef) => void;
}) {
  const subject = () => subjects[props.subject];
  const tone = (): IconTone => 'muted-foreground';
  return (
    <View
      testID={`${props.testID}-block`}
      class="items-center"
      style={{
        paddingTop: space('3xl'),
        gap: space('lg'),
        // Centre in the page column, but keep a reading measure: the block fills the column up to
        // 520 and steps in from there, so the description wraps at a line length rather than
        // stretching across a 1660-wide page.
        alignSelf: 'center',
        width: '100%',
        maxWidth: 520,
      }}
    >
      {/* A ring, not a filled chip: the outline reads as the empty version of the same mark the
          page fills in later, and it keeps the page's one accent (the login action) unshared. */}
      <View
        class="rounded-full border border-border items-center justify-center shrink-0"
        style={{ width: markSide(), height: markSide() }}
      >
        <Icon icon={subject().icon} tone={tone()} size="lg" />
      </View>
      <View class="items-center" style={{ gap: space('xs') }}>
        <UiText role="section" align="center">
          {subject().label}需要登录
        </UiText>
        <UiText role="body" tone="muted" align="center">
          {props.benefit}
        </UiText>
      </View>
      <Button
        label="登录账号"
        primary
        testID={props.testID}
        buttonRef={props.buttonRef}
        onPress={() => {
          props.store.noteFocusIntent();
          props.store.accountPage();
          props.store.restoreFocus();
        }}
      />
      <UiText role="meta" tone="muted" align="center">
        本机观看记录、收藏不受影响，退出后仍可查看。
      </UiText>
    </View>
  );
}
