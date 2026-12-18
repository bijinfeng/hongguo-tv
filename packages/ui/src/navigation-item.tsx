import { Icon } from 'nsh-icon';
import { Button, ThemeScope } from 'nsh-longbridge';
import { View, token, type ViewRef } from 'nsh';

import { useCardControl } from './card-controls';
import { controlMetrics, space, tvFocusClass, UiTarget, type ProductTarget } from './foundation';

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
  const productTarget = UiTarget();
  const tv = () => (props.target ?? productTarget()) === 'tv';
  const rail = () => props.presentation === 'rail';
  const bar = () => props.presentation === 'bar';
  const selectedRail = () => rail() && props.current;
  return (
    <ThemeScope
      tokens={{ 'link-hover-underline': 0 }}
      class={rail() ? props.class : undefined}
      style={
        selectedRail()
          ? {
              backgroundColor: token('navigation-selected'),
              borderRadius: controlMetrics('lg').radius,
            }
          : undefined
      }
    >
      <Button
        variant={selectedRail() ? 'link' : 'ghost'}
        size="lg"
        labelClass={
          rail()
            ? `flex-1 min-w-0 text-left line-clamp-1 ${props.current ? 'font-semibold' : ''}`
            : bar()
              ? `text-lg font-normal ${props.current ? 'text-foreground' : 'text-muted-foreground'} group-focus/tv-focus:text-background`
              : undefined
        }
        style={
          rail() && props.icon
            ? { paddingHorizontal: space('sm') }
            : bar()
              ? {
                  minHeight: space('3xl') + space('xs'),
                  paddingHorizontal: space('sm'),
                  paddingVertical: 0,
                  borderWidth: 0,
                }
              : undefined
        }
        selected={bar() ? false : props.current}
        disabled={props.disabled}
        tooltip={rail() ? props.label : undefined}
        accessibilityLabel={props.label}
        accessibilityHint={props.accessibilityDescription}
        accessibilityState={{ current: props.current ? 'page' : undefined }}
        testID={props.testID}
        class={`${rail() ? 'w-full' : ''} ${bar() ? 'relative' : ''} ${tv() ? `group ${tvFocusClass('row')}` : ''}`}
        ref={(ref) => {
          if (member) member.ref = ref;
          props.buttonRef?.(ref);
        }}
        onFocus={() => {
          member?.focus();
          // The TV top bar is a destination strip: moving onto a tab is choosing it, so the page
          // changes with the remote's left/right instead of waiting for a second confirm press.
          if (bar() && !props.current) props.onPress();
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
            class={
              rail() && !props.current
                ? 'text-muted-foreground group-focus/tv-focus:text-background'
                : undefined
            }
          />
        </If>
        {props.label}
        <If when={bar() && props.current}>
          <View
            testID={props.testID ? `${props.testID}-current-underline` : undefined}
            class="absolute bg-foreground group-focus/tv-focus:opacity-0"
            style={{
              left: space('sm'),
              right: space('sm'),
              bottom: space('xs'),
              height: 1.5,
              borderRadius: 99,
            }}
          />
        </If>
      </Button>
    </ThemeScope>
  );
}
