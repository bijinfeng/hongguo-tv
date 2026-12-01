import { View, cleanup, type JSX, type ViewRef, type ViewProps } from 'nsh';

/** Standalone action only: Toolbar items keep BaseButton's roving registration. */
export function FocusedRemovalRoot(props: {
  ref?: (ref: ViewRef) => void;
  style?: ViewProps['style'];
  class?: string;
  testID?: string;
  disabled?: boolean;
  focusable?: boolean;
  selected?: boolean;
  /** Marks the current destination for screen readers (ARIA `aria-current="page"`). */
  current?: boolean;
  accessibilityLabel?: string | null;
  accessibilityDescription?: string;
  expanded?: boolean;
  onPress?: () => void;
  onFocusedRemoval?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  children?: JSX.Element;
}) {
  const interactive = () => (props.focusable ?? !!props.onPress) && !props.disabled;
  let focused = false;
  cleanup(() => {
    const retained = focused;
    focused = false;
    if (retained) props.onFocusedRemoval?.();
  });
  return (
    <View
      ref={(ref) => {
        const view = {
          focus: () => {
            if (interactive()) ref.focus();
          },
          blur: () => ref.blur(),
          clearSelection: () => ref.clearSelection(),
          measure: () => ref.measure(),
          reveal: (options) => ref.reveal(options),
          animateLayout: (transition) => ref.animateLayout(transition),
        } as ViewRef;
        const selectAll = (ref as unknown as { selectAll?: () => void }).selectAll;
        if (selectAll) {
          (view as ViewRef & { selectAll?: () => void }).selectAll = () => selectAll.call(ref);
        }
        props.ref?.(view);
      }}
      style={props.style}
      class={props.class}
      testID={props.testID}
      role={props.onPress ? 'button' : undefined}
      accessibilityLabel={props.accessibilityLabel ?? undefined}
      accessibilityHint={props.accessibilityDescription}
      accessibilityState={{
        disabled: !!props.disabled,
        selected: !!props.selected,
        current: props.current ? 'page' : undefined,
        expanded: props.expanded,
      }}
      disabled={props.disabled}
      focusable={interactive()}
      onPress={
        props.onPress
          ? () => {
              if (interactive()) props.onPress?.();
            }
          : undefined
      }
      onFocus={() => {
        focused = true;
        props.onFocus?.();
      }}
      onBlur={() => {
        focused = false;
        props.onBlur?.();
      }}
    >
      {props.children}
    </View>
  );
}
