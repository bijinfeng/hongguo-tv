import { Button, ThemeScope } from 'nsh-longbridge';
import { type ViewRef } from 'nsh';
import { useCardControl } from './card-controls';
import { type ControlSize } from './foundation';

export type BackButtonTone = 'page' | 'cinema';

/** A destination-named back action; the official button owns all control styling. */
export interface BackButtonProps {
  label: string;
  onPress: () => void;
  tone?: BackButtonTone;
  size?: ControlSize;
  disabled?: boolean;
  testID?: string;
  buttonRef?: (ref: ViewRef) => void;
  onFocus?: () => void;
}

export function BackButton(props: BackButtonProps) {
  const member = useCardControl(() => !props.disabled);
  return (
    <ThemeScope appearance={props.tone === 'cinema' ? 'dark' : undefined} class="self-start">
      <Button
        variant="ghost"
        size={props.size ?? 'sm'}
        icon="chevron-left"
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
