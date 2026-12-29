import { Button } from 'nsh-ui';
import { Text, View, type ViewRef } from 'nsh';
import { useCardControl } from '../card-controls';
import { type ControlSize } from '../foundation';
import { tvFocusClass } from './foundation';

/** A caller-owned season choice; availability, playback and history stay outside UI. */
export interface SeasonChoiceProps {
  title: string;
  status?: string;
  selected: boolean;
  onPress: () => void;
  size?: ControlSize;
  testID?: string;
  buttonRef?: (ref: ViewRef) => void;
  onFocus?: () => void;
}

/** A named season and its availability, using the official control unchanged. */
export function SeasonChoice(props: SeasonChoiceProps) {
  const member = useCardControl(() => true);
  return (
    <View class='items-start gap-1'>
      <Button
        variant='outline'
        size={props.size}
        ref={(ref) => {
          if (member) member.ref = ref;
          props.buttonRef?.(ref);
        }}
        testID={props.testID}
        accessibilityLabel={[props.title, props.status].filter(Boolean).join('，')}
        selected={props.selected}
        class={tvFocusClass('chip')}
        onPress={props.onPress}
        onFocus={() => {
          member?.focus();
          props.onFocus?.();
        }}
        onBlur={() => member?.blur()}
      >
        {props.title}
      </Button>
      <If when={props.status}>
        <View accessibilityElementsHidden>
          <Text
            testID={props.testID ? `${props.testID}-status` : undefined}
            class='text-xs text-muted-foreground'
          >
            {props.status}
          </Text>
        </View>
      </If>
    </View>
  );
}
