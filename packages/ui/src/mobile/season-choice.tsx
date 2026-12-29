import { Button } from 'nsh-ui';
import { Text, View, type ViewRef } from 'nsh';
import { type ControlSize } from '../foundation';
import { mobileActionStyle } from './control-metrics';

/** A touch-owned season choice; catalog, availability and selection remain caller-owned. */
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

/** Keeps the existing outline and separate status, without remote-group membership. */
export function SeasonChoice(props: SeasonChoiceProps) {
  return (
    <View class='items-start gap-1'>
      <Button
        variant='outline'
        size={props.size}
        style={mobileActionStyle(props.size)}
        ref={(ref) => props.buttonRef?.(ref)}
        testID={props.testID}
        accessibilityLabel={[props.title, props.status].filter(Boolean).join('，')}
        selected={props.selected}
        onPress={props.onPress}
        onFocus={props.onFocus}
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
