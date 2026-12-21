import { Button as BaseButton } from 'nsh/base';
import { FocusedRemovalRoot } from './focused-removal-root';
import { space } from './foundation';
import {
  batch,
  cleanup,
  context,
  effect,
  type JSX,
  keymap,
  signal,
  untracked,
  View,
  type ViewProps,
  type ViewRef,
} from 'nsh';

interface CardMember {
  ref?: ViewRef;
  enabled: () => boolean;
  stop: () => boolean;
  activate: () => void;
  focus: () => void;
  blur: () => void;
}
interface Group {
  create: (enabled: () => boolean) => CardMember;
  add: (member: CardMember) => void;
  remove: (member: CardMember) => void;
}
const Group = context<Group | undefined>(undefined);

/** Register an official control in the product's remote group without wrapping its native root. */
export const useCardControl = (enabled: () => boolean) => {
  const group = Group();
  if (!group) return undefined;
  const member = group.create(enabled);
  effect(() => {
    group.add(member);
    cleanup(() => group.remove(member));
  });
  return member;
};

/** Directional membership for a business group; leaves the control's view unchanged. */
export function CardControl(props: {
  enabled: () => boolean;
  render: (bindings: {
    ref: (ref: ViewRef) => void;
    onFocus: () => void;
    onBlur: () => void;
  }) => JSX.Element;
}) {
  const member = useCardControl(props.enabled);
  return props.render({
    ref: (ref) => {
      if (member) member.ref = ref;
    },
    onFocus: () => member?.focus(),
    onBlur: () => member?.blur(),
  });
}

/** Stable-slot card rows: the pressed item becomes the return stop before navigation.
 * shortcut: registration order is navigation order; use keyed row slots, not reordered members.
 */
export function CardControls(props: {
  label: string;
  class?: string;
  children?: JSX.Element;
  vertical?: boolean;
  /** Member spacing in host units; defaults to the shared control gap. */
  gap?: number;
  onPreviousFromFirst?: () => void;
  onNavigate?: () => void;
}) {
  const members: CardMember[] = [];
  const current = signal<CardMember | undefined>(undefined);
  const focused = signal<CardMember | undefined>(undefined);
  const move = (step: 'next' | 'previous' | 'first' | 'last') => {
    const available = members.filter((member) => member.enabled());
    if (!available.length) return;
    props.onNavigate?.();
    const index = available.indexOf(current()!);
    if (step === 'previous' && index === 0 && props.onPreviousFromFirst) {
      props.onPreviousFromFirst();
      return;
    }
    const next = available[
      step === 'first'
        ? 0
        : step === 'last'
        ? available.length - 1
        : (index + (step === 'next' ? 1 : -1) + available.length) % available.length
    ];
    batch(() => current.set(next));
    next.ref?.focus();
  };
  effect(() => {
    if (!focused()) return;
    const unbind = keymap.bind(
      {
        [props.vertical ? 'down' : 'right']: () => move('next'),
        [props.vertical ? 'up' : 'left']: () => move('previous'),
        home: () => move('first'),
        end: () => move('last'),
      },
      { when: 'notEditing', repeat: true },
    );
    cleanup(unbind);
  });
  effect(() => {
    const prior = current();
    if (prior?.enabled()) return;
    const next = members.find((member) => member.enabled());
    const hadFocus = prior !== undefined && focused() === prior;
    if (next === prior && !hadFocus) return;
    untracked(() => {
      batch(() => {
        if (next !== prior) current.set(next);
        if (hadFocus) focused.set(undefined);
      });
    });
    if (hadFocus) next?.ref?.focus();
  });
  const group: Group = {
    create(enabled) {
      const member: CardMember = {
        enabled,
        stop: () => enabled() && current() === member,
        activate: () => {
          if (enabled()) batch(() => current.set(member));
        },
        focus: () => {
          current.set(member);
          focused.set(member);
        },
        blur: () => {
          if (focused() === member) focused.set(undefined);
        },
      };
      return member;
    },
    add(member) {
      members.push(member);
      untracked(() => {
        if (!current() && member.enabled()) current.set(member);
      });
    },
    remove(member) {
      const index = members.indexOf(member);
      if (index >= 0) members.splice(index, 1);
      untracked(() => {
        if (current() === member) current.set(members.find((candidate) => candidate.enabled()));
        if (focused() === member) focused.set(undefined);
      });
    },
  };
  return (
    <Group.Provider value={group}>
      <View
        role='toolbar'
        accessibilityLabel={props.label}
        style={{ gap: props.gap ?? space('sm') }}
        class={`${props.vertical ? 'flex-col' : 'flex-row'} ${props.class ?? ''}`}
      >
        {props.children}
      </View>
    </Group.Provider>
  );
}

/** BaseButton's private Toolbar registration cannot choose an app's source stop. */
export function CardRoot(props: {
  ref?: (ref: ViewRef) => void;
  testID?: string;
  accessibilityLabel: string;
  accessibilityDescription?: string;
  expanded?: boolean;
  selected?: boolean;
  /** Marks the current destination for screen readers (ARIA `aria-current="page"`). */
  current?: boolean;
  disabled?: boolean;
  /** Explicitly controls whether this root may receive remote focus. */
  focusable?: boolean;
  style?: ViewProps['style'];
  class?: string;
  onPress?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  children?: JSX.Element;
}) {
  const interactive = () => (props.focusable ?? !!props.onPress) && !props.disabled;
  const member = useCardControl(interactive);
  if (!member) {
    const Root = props.current !== undefined
        || props.onFocus
        || props.onBlur
        || props.expanded !== undefined
        || props.accessibilityDescription
        || !props.onPress
      ? FocusedRemovalRoot
      : BaseButton;
    return (
      <Root
        ref={(ref) => {
          const view: ViewRef = {
            focus: () => {
              if (interactive()) ref.focus();
            },
            blur: () => ref.blur(),
            clearSelection: () => ref.clearSelection(),
            selectAll: () => ref.selectAll(),
            measure: () => ref.measure(),
            reveal: (options) => ref.reveal(options),
            animateLayout: (transition) => ref.animateLayout(transition),
          };
          props.ref?.(view);
        }}
        testID={props.testID}
        accessibilityLabel={props.accessibilityLabel}
        {...{
          accessibilityDescription: props.accessibilityDescription,
          expanded: props.expanded,
          current: props.current,
        }}
        selected={props.selected}
        disabled={props.disabled}
        focusable={interactive()}
        onFocus={props.onFocus}
        onBlur={props.onBlur}
        onPress={props.onPress
          ? () => {
            if (interactive()) props.onPress?.();
          }
          : undefined}
        style={props.style}
        class={props.class}
      >
        {props.children}
      </Root>
    );
  }
  return (
    <View
      ref={(ref) => {
        member.ref = ref;
        const view: ViewRef = {
          focus() {
            if (!interactive()) return;
            member.activate();
            ref.focus();
          },
          blur: () => ref.blur(),
          clearSelection: () => ref.clearSelection(),
          selectAll: () => ref.selectAll(),
          measure: () => ref.measure(),
          reveal: (options) => ref.reveal(options),
          animateLayout: (transition) => ref.animateLayout(transition),
        };
        props.ref?.(view);
      }}
      testID={props.testID}
      role={props.onPress ? 'button' : undefined}
      accessibilityLabel={props.accessibilityLabel}
      accessibilityHint={props.accessibilityDescription}
      accessibilityState={{
        selected: !!props.selected,
        current: props.current ? 'page' : undefined,
        disabled: !!props.disabled,
        expanded: props.expanded,
      }}
      disabled={props.disabled}
      focusable={interactive() && member.stop()}
      onFocus={() => {
        member.focus();
        props.onFocus?.();
      }}
      onBlur={() => {
        member.blur();
        props.onBlur?.();
      }}
      onPress={props.onPress
        ? () => {
          if (!interactive()) return;
          member.activate();
          props.onPress?.();
        }
        : undefined}
      style={props.style}
      class={props.class}
    >
      {props.children}
    </View>
  );
}
