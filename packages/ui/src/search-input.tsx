import { Input as OfficialInput, type InputRef } from 'nsh-ui';
import { type InputHostProps } from 'nsh';
import { t } from 'nsh/i18n';
import { type ControlSize, tvFocusClass } from './foundation';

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
  placeholder?: string;
  /** TV focus is the field's own edge, with a caret; desktop keeps the official input state. */
  tv?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  onCompositionChange?: InputHostProps['onCompositionChange'];
}
export function SearchInput(props: SearchInputProps) {
  return (
    <OfficialInput
      testID='search-input'
      ref={(node) => props.inputRef?.(node)}
      value={props.value}
      onChange={({ value }) => props.onChange(value)}
      onSubmit={props.onSubmit}
      onFocus={props.onFocus}
      onBlur={props.onBlur}
      onCompositionChange={props.onCompositionChange}
      autoCorrect={false}
      invalid={props.invalid}
      expanded={props.expanded}
      size={props.size}
      role='combobox'
      placeholder={props.placeholder ?? t('ui.search.placeholder')}
      accessibilityLabel={t('ui.search.inputLabel')}
      accessibilityDescription={props.description}
      class={`flex-1 min-w-0 ${props.tv ? tvFocusClass('input') : ''}`}
    />
  );
}
