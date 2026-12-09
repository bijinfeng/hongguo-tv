import { Input as OfficialInput, type InputRef } from 'nsh-longbridge';
import { type InputHostProps } from 'nsh';
import { tvFocusClass, type ControlSize } from './foundation';

/** Shared application-search input; the caller supplies the current validation explanation. */
export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  inputRef: (ref: InputRef) => void;
  expanded?: boolean;
  /** Control density of the field. */
  size?: ControlSize;
  invalid?: boolean;
  description?: string;
  /** TV focus is the field's own edge, with a caret; desktop keeps the official input state. */
  tv?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  onCompositionChange?: InputHostProps['onCompositionChange'];
}
export function SearchInput(props: SearchInputProps) {
  return (
    <OfficialInput
      testID="search-input"
      ref={(node) => props.inputRef?.(node)}
      value={props.value}
      onChange={({ value }) => props.onChange(value)}
      onSubmit={props.onSubmit}
      onFocus={props.onFocus}
      onBlur={props.onBlur}
      onCompositionChange={props.onCompositionChange}
      invalid={props.invalid}
      expanded={props.expanded}
      size={props.size}
      role="combobox"
      placeholder="搜索短剧、演员"
      accessibilityLabel="搜索短剧、演员"
      accessibilityDescription={props.description}
      class={`flex-1 min-w-0 ${props.tv ? tvFocusClass('input') : ''}`}
    />
  );
}
