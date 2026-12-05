import { Icon } from 'nsh-icon';
import { Button } from 'nsh-longbridge';
import { type ViewRef } from 'nsh';

import { useCardControl } from './card-controls';
import { controlMetrics } from './foundation';

export interface NavigationItemProps {
  label: string;
  icon?: string;
  current?: boolean;
  disabled?: boolean;
  testID?: string;
  buttonRef?: (ref: ViewRef) => void;
  onPress: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  accessibilityDescription?: string;
  presentation?: 'rail' | 'bar';
  class?: 'w-full';
}

export function NavigationItem(props: NavigationItemProps) {
  const member = useCardControl(() => !props.disabled);
  const rail = () => props.presentation === 'rail';
  return (
    <Button
      variant="ghost"
      size="lg"
      labelClass={rail() ? `flex-1 text-left ${props.current ? 'font-semibold' : ''}` : undefined}
      style={
        rail() && props.icon
          ? { paddingHorizontal: controlMetrics('lg').iconPaddingHorizontal }
          : undefined
      }
      selected={props.current}
      disabled={props.disabled}
      accessibilityLabel={props.label}
      accessibilityHint={props.accessibilityDescription}
      accessibilityState={{ current: props.current ? 'page' : undefined }}
      testID={props.testID}
      class={props.class}
      ref={(ref) => {
        if (member) member.ref = ref;
        props.buttonRef?.(ref);
      }}
      onFocus={() => {
        member?.focus();
        props.onFocus?.();
      }}
      onBlur={() => {
        member?.blur();
        props.onBlur?.();
      }}
      onPress={props.onPress}
    >
      <If when={props.icon}>
        <Icon
          icon={props.icon!}
          class={rail() && !props.current ? 'text-muted-foreground' : undefined}
        />
      </If>
      {props.label}
    </Button>
  );
}
