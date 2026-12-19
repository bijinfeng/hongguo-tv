import { Button, ThemeScope } from 'nsh-longbridge';
import { token, type ViewRef } from 'nsh';
import { useCardControl } from './card-controls';
import { type ControlSize, focusClass, type ProductTarget, tvFocusClass } from './foundation';

export type BackButtonTone = 'page' | 'cinema';

/** A destination-named back action; the official button owns all control styling. */
export interface BackButtonProps {
  label: string;
  onPress: () => void;
  tone?: BackButtonTone;
  size?: ControlSize;
  /** The product layout: a desktop page back is quiet text, TV keeps its foreground and focus. */
  target?: ProductTarget;
  disabled?: boolean;
  testID?: string;
  buttonRef?: (ref: ViewRef) => void;
  onFocus?: () => void;
}

/**
 * A page back action reads as text, not as a control: the leading icon starts on the page's
 * content edge, the desktop label is muted until the pointer is over it, and no fill appears.
 * TV keeps the foreground color and its focus ring; the cinema row keeps the official ghost fill.
 * The library still draws the press, focus, disabled and hit area.
 */
export function BackButton(props: BackButtonProps) {
  const member = useCardControl(() => !props.disabled);
  const quiet = () => props.tone !== 'cinema';
  const quietTokens = () => {
    if (!quiet()) return undefined;
    const tokens: Record<string, string> = { 'button-ghost-hover': token('cinema-transparent') };
    if (props.target !== 'tv') {
      tokens['button-ghost-foreground'] = token('muted-foreground');
      tokens['button-ghost-hover-foreground'] = token('foreground');
    }
    return tokens;
  };
  return (
    <ThemeScope
      appearance={props.tone === 'cinema' ? 'dark' : undefined}
      tokens={quietTokens()}
      class='self-start'
    >
      <Button
        variant='ghost'
        size={props.size ?? 'sm'}
        icon='chevron-left'
        class={props.target === 'tv' ? tvFocusClass('back') : focusClass('back')}
        style={quiet() ? { paddingLeft: 0 } : undefined}
        accessibilityLabel={props.label}
        disabled={props.disabled}
        testID={props.testID}
        ref={(ref) => {
          if (member) member.ref = ref;
          props.buttonRef?.(ref);
        }}
        onFocus={() => {
          member?.focus();
          props.onFocus?.();
        }}
        onBlur={() => member?.blur()}
        onPress={props.onPress}
      >
        {props.label}
      </Button>
    </ThemeScope>
  );
}
