import { platform, signal, token, type InputRef, type InputHostProps } from 'nsh';
import { Input as BaseInput } from 'nsh/base';
import {
  border,
  controlMetrics,
  focusOffset,
  focusOffsetInside,
  focusRing,
  space,
  type ControlSize,
} from './foundation';

/** Shared application-search input; the caller supplies the current validation explanation. */
export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  inputRef: (ref: InputRef) => void;
  embedded?: boolean;
  expanded?: boolean;
  /** Control density of the field. */
  size?: ControlSize;
  invalid?: boolean;
  description?: string;
  onFocus?: () => void;
  onBlur?: () => void;
  onCompositionChange?: InputHostProps['onCompositionChange'];
}
export function SearchInput(props: SearchInputProps) {
  const size = () => controlMetrics(props.size);
  const focused = signal(false);
  // Android's runtime already outlines the focused field; our ring would double it. The
  // invalid state stays outlined there: it reports the query, not the focus.
  const ringed = () => props.invalid || (focused() && platform.os !== 'android');
  return (
    <BaseInput
      style={{
        minHeight: size().height,
        borderRadius: size().radius,
        fontSize: size().fontSize,
        lineHeight: size().lineHeight,
        paddingHorizontal: props.embedded ? space('xxs') : size().paddingHorizontal,
        // An embedded field lives inside a frame that already owns the control height and its
        // inset, so it contributes neither: its own vertical padding stacked on the frame's centre
        // line and pushed the field past the bar's available height.
        paddingVertical: props.embedded ? 0 : size().paddingVertical,
        // The host placeholder default is too dim on the dark surface; use the shared muted tone.
        placeholderColor: token('muted-foreground'),
        outlineWidth: props.embedded ? 0 : ringed() ? focusRing : border,
        outlineColor: token(
          props.invalid ? 'destructive' : focused() && platform.os !== 'android' ? 'ring' : 'input',
        ),
        outlineOffset: props.embedded ? 0 : ringed() ? focusOffset : focusOffsetInside,
      }}
      testID="search-input"
      ref={props.inputRef}
      value={props.value}
      onChange={({ value }) => props.onChange(value)}
      onSubmit={props.onSubmit}
      submitBehavior="submit"
      onFocus={() => {
        focused.set(true);
        props.onFocus?.();
      }}
      onBlur={() => {
        focused.set(false);
        props.onBlur?.();
      }}
      onCompositionChange={props.onCompositionChange}
      accessibilityState={{ expanded: !!props.expanded, hasPopup: true, invalid: !!props.invalid }}
      placeholder="搜索短剧、演员"
      accessibilityLabel="搜索短剧、演员"
      accessibilityDescription={props.description}
      class={`flex-1 border-0 text-foreground ${props.embedded ? 'bg-transparent' : 'bg-card'}`}
    />
  );
}
