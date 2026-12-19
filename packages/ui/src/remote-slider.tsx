import { Slider as BaseSlider } from 'nsh-longbridge';
import { cleanup, effect, keymap, signal, Text, token, View, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import {
  controlMetrics,
  type ControlSize,
  focusClass,
  focusRingClass,
  space,
  UiTarget,
  weight,
} from './foundation';

/** A controlled numeric preview with a separate completion event. */
export interface RemoteSliderProps {
  /** Name of the quantity being adjusted. */
  label: string;
  /** The caller's current preview. */
  value: number;
  /** Inclusive minimum, default zero. */
  min?: number;
  /** Inclusive maximum. */
  max: number;
  /** Value step, default one. */
  step?: number;
  /** Blocks preview and commit. */
  disabled?: boolean;
  /** Preview changes, including cancellation back to the entry value. */
  onChange: (event: { value: number }) => void;
  /** Final value when adjustment completes, or when confirm applies the preview. */
  onChangeEnd?: (event: { value: number }) => void;
  /** Adjustment cancelled; the value is restored before this callback. */
  onCancel?: () => void;
  /** Control density; the track and thumb follow the label size. */
  size?: ControlSize;
  /** Stable automation identifier. */
  testID?: string;
}

/** Shared slider; confirm mode previews before applying and rolls back when cancelled. */
export function RemoteSlider(props: RemoteSliderProps) {
  const size = () => controlMetrics(props.size);
  const editing = signal(false);
  const focused = signal(false);
  const target = UiTarget();
  const focusedTv = () => target() === 'tv' && focused();
  let entryValue = 0;
  let adjustment: ViewRef | undefined;
  const bounded = (value: number) =>
    Math.max(props.min ?? 0, Math.min(Math.max(props.min ?? 0, props.max), value));
  const preview = (direction: number) => {
    const step = props.step && props.step > 0 ? props.step : (props.max - (props.min ?? 0)) / 100;
    const value = bounded(Number((props.value + direction * step).toPrecision(12)));
    props.onChange({ value });
    return value;
  };
  const cancel = () => {
    editing.set(false);
    props.onChange({ value: entryValue });
    props.onCancel?.();
  };
  const activate = () => {
    if (props.disabled) return;
    if (editing()) {
      editing.set(false);
      props.onChangeEnd?.({ value: props.value });
    } else {
      adjustment?.focus();
      entryValue = props.value;
      editing.set(true);
    }
  };
  effect(() => {
    if (props.disabled && editing()) cancel();
  });
  // Remote editing owns one stop; the official slider displays the controlled preview.
  effect(() => {
    if (!focused() || props.disabled) return;
    const enter = keymap.bind('enter', activate);
    const adjust = editing()
      ? keymap.bind(
        {
          left: () => preview(-1),
          right: () => preview(1),
          escape: cancel,
        },
        { repeat: true },
      )
      : undefined;
    cleanup(() => {
      enter();
      adjust?.();
    });
  });
  return (
    <View
      ref={(ref) => (adjustment = ref)}
      testID={props.testID ? `${props.testID}-adjust` : undefined}
      role='adjustable'
      accessibilityLabel={props.label}
      accessibilityHint={editing() ? t('ui.slider.editHint') : t('ui.slider.idleHint')}
      accessibilityValue={{ min: props.min ?? 0, max: props.max, now: props.value }}
      accessibilityActions={[
        { name: 'increment', label: t('ui.slider.increase') },
        { name: 'decrement', label: t('ui.slider.decrease') },
      ]}
      onAccessibilityAction={({ actionName }) => {
        if (props.disabled || !['increment', 'decrement'].includes(actionName)) return;
        const value = preview(actionName === 'increment' ? 1 : -1);
        if (!editing()) props.onChangeEnd?.({ value });
      }}
      disabled={props.disabled}
      focusable={!props.disabled}
      onPress={activate}
      onFocus={() => focused.set(true)}
      onBlur={() => {
        focused.set(false);
        if (editing()) cancel();
      }}
      class={`${focusClass('slider') || focusRingClass(4)} ${
        target() === 'tv' ? 'disabled:opacity-50' : ''
      }`}
      style={{ gap: space('xs') }}
    >
      <Text
        style={{
          fontSize: size().fontSize,
          lineHeight: size().lineHeight,
          fontWeight: weight.regular(),
          color: token('foreground'),
        }}
      >
        {t('ui.slider.value', { label: props.label, value: props.value })}
      </Text>
      <View accessibilityElementsHidden>
        <BaseSlider
          class={target() === 'tv' ? 'disabled:opacity-100' : undefined}
          trackClass={focusedTv() ? 'h-1.5' : undefined}
          rangeClass={focusedTv() ? 'bg-foreground' : undefined}
          thumbClass={focusedTv() ? 'scale-150 bg-foreground' : undefined}
          testID={props.testID}
          accessibilityLabel={props.label}
          value={props.value}
          min={props.min ?? 0}
          max={props.max}
          step={props.step ?? 1}
          disabled
        />
      </View>
    </View>
  );
}
