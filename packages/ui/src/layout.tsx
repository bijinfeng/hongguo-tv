import {
  cleanup,
  createMotion,
  effect,
  type JSX,
  reduceMotion,
  signal,
  untracked,
  View,
  type ViewStyle,
} from 'nsh';
import { Toolbar } from 'nsh/base';
import { space } from './foundation';
import { entrance, motionTokens } from './motion';

/** Explicit arrival only; static surfaces and recycled rows never opt in implicitly. */
export function ContentArrival(props: { children?: JSX.Element; class?: string }) {
  const motion = entrance();
  return (
    <View class={props.class} style={reduceMotion() ? undefined : motion.style}>
      {props.children}
    </View>
  );
}

/** Fades a status region in place when its state changes; reduced motion is instant. */
export function StatusArrival(props: { state: string; children?: JSX.Element; class?: string }) {
  const motion = createMotion();
  let first = true;
  let previous = props.state;
  effect(() => {
    const state = props.state;
    if (first) {
      first = false;
      previous = state;
      return;
    }
    if (state === previous) return;
    previous = state;
    untracked(() => {
      if (reduceMotion()) {
        motion.opacity.set(1);
        return;
      }
      motion.opacity.set(0);
      void motion.opacity.timing(1, {
        duration: motionTokens.base,
        easing: 'easeOut',
      });
    });
  });
  cleanup(() => motion.stop());
  return (
    <View class={props.class} style={{ opacity: motion.opacity }}>
      {props.children}
    </View>
  );
}

/** A quick wait stays quiet; only a wait past this delay reveals a slow-state indicator. */
export const SLOW_REVEAL_DELAY = 400;

/**
 * Reveals a slow-wait indicator only after `active` has lasted `delay` ms, so a quick start
 * never flashes it; reduced motion reveals it at once instead of fading in.
 */
export function DelayedReveal(props: {
  active: boolean;
  delay?: number;
  class?: string;
  style?: ViewStyle;
  testID?: string;
  children?: JSX.Element;
}) {
  const motion = createMotion();
  const revealed = signal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
  };
  effect(() => {
    const active = props.active;
    const delay = props.delay ?? SLOW_REVEAL_DELAY;
    untracked(() => {
      cancel();
      revealed.set(false);
      if (!active) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (reduceMotion()) {
          motion.opacity.set(1);
        } else {
          motion.opacity.set(0);
        }
        revealed.set(true);
        if (reduceMotion()) return;
        void motion.opacity.timing(1, {
          duration: motionTokens.base,
          easing: 'easeOut',
        });
      }, delay);
    });
  });
  cleanup(() => {
    cancel();
    motion.stop();
  });
  return (
    <If when={revealed()}>
      <View
        testID={props.testID}
        class={props.class}
        style={[props.style, { opacity: motion.opacity }]}
      >
        {props.children}
      </View>
    </If>
  );
}

/** Compatibility toolbar: native behavior owns focus; caller supplies actions. */
export function Controls(props: {
  label: string;
  children?: JSX.Element;
  vertical?: boolean;
  class?: string;
}) {
  return (
    <Toolbar
      accessibilityLabel={props.label}
      axis={props.vertical ? 'vertical' : 'horizontal'}
      class={`${props.vertical ? 'flex-col' : 'flex-row flex-wrap'} ${props.class ?? ''}`}
      style={{ gap: space('sm') }}
    >
      {props.children}
    </Toolbar>
  );
}
