import { Icon } from 'nsh-icon';
import { Button } from 'nsh-longbridge';
import { signal, type ViewRef } from 'nsh';

import { useCardControl } from './card-controls';
import { space, tvFocusClass, type ProductTarget } from './foundation';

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
  target?: ProductTarget;
  class?: 'w-full';
}

export function NavigationItem(props: NavigationItemProps) {
  const member = useCardControl(() => !props.disabled);
  const focused = signal(false);
  const rail = () => props.presentation === 'rail';
  const bar = () => props.presentation === 'bar';
  return (
    <Button
      variant={bar() && focused() ? 'default' : 'ghost'}
      size="lg"
      labelClass={
        rail()
          ? `flex-1 text-left ${props.current ? 'font-semibold' : ''}`
          : bar()
            ? 'text-lg'
            : undefined
      }
      style={rail() && props.icon ? { paddingHorizontal: space('sm') } : undefined}
      selected={props.current}
      disabled={props.disabled}
      accessibilityLabel={props.label}
      accessibilityHint={props.accessibilityDescription}
      accessibilityState={{ current: props.current ? 'page' : undefined }}
      testID={props.testID}
      class={`${props.class ?? ''} ${bar() ? 'focus-visible:outline-0 focus-visible:ring-0' : props.target === 'tv' ? `group ${tvFocusClass('row')}` : ''}`}
      ref={(ref) => {
        if (member) member.ref = ref;
        props.buttonRef?.(ref);
      }}
      onFocus={() => {
        focused.set(true);
        member?.focus();
        props.onFocus?.();
      }}
      onBlur={() => {
        focused.set(false);
        member?.blur();
        props.onBlur?.();
      }}
      onPress={props.onPress}
    >
      <If when={props.icon}>
        <Icon
          icon={props.icon!}
          class={
            rail() && !props.current
              ? 'text-muted-foreground group-focus:text-foreground'
              : undefined
          }
        />
      </If>
      {props.label}
    </Button>
  );
}
