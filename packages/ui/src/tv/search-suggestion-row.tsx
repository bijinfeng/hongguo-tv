import { Icon } from 'nsh-icon';
import { Text, View, type ViewRef } from 'nsh';
import { Button } from 'nsh-ui';
import { useCardControl } from '../card-controls';
import { controlMetrics, space } from '../foundation';
import { tvFocusClass, tvFocusTextClass } from './foundation';

export function SearchSuggestionRow(props: {
  label: string;
  meta?: string;
  icon: string;
  testID: string;
  rowRef: (ref: ViewRef) => void;
  onFocus: () => void;
  onBlur: () => void;
  onPress: () => void;
}) {
  const member = useCardControl(() => true);
  return (
    <Button
      variant='ghost'
      ref={(ref) => {
        if (member) member.ref = ref;
        props.rowRef(ref);
      }}
      testID={props.testID}
      accessibilityLabel={props.label}
      style={{ paddingHorizontal: space('sm') }}
      onFocus={() => {
        member?.focus();
        props.onFocus();
      }}
      onBlur={() => {
        member?.blur();
        props.onBlur();
      }}
      onPress={props.onPress}
      class={`w-full ${tvFocusClass('row')}`}
    >
      <Icon icon={props.icon} size={controlMetrics().iconSize} />
      <View class='flex-1 min-w-0 flex-row items-center' style={{ gap: space('xs') }}>
        <Text class='flex-1' style={{ numberOfLines: 1 }}>
          {props.label}
        </Text>
        <If when={props.meta}>
          <Text
            class={`text-xs text-muted-foreground ${tvFocusTextClass()}`}
            style={{ numberOfLines: 1 }}
          >
            {props.meta}
          </Text>
        </If>
      </View>
    </Button>
  );
}
