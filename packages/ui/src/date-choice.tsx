import { Button } from 'nsh-longbridge';
import { Text, View, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { useCardControl } from './card-controls';
import {
  controlMetrics,
  type ControlSize,
  focusTextClass,
  space,
  tvFocusClass,
} from './foundation';

function dateParts(value: string) {
  if (!/^\d{8}$/.test(value)) return;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(4, 6));
  const day = Number(value.slice(6));
  const leap = year % 400 === 0 || (year % 4 === 0 && year % 100 !== 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year > 0 && month > 0 && month <= 12 && day > 0 && day <= days[month - 1]) {
    return { year, month, day };
  }
}

/** A product date with its release label; selection stays with the caller. */
export interface DateChoiceProps {
  value: string;
  selected: boolean;
  label: string;
  onPress: () => void;
  buttonRef?: (ref: ViewRef) => void;
  onFocus?: () => void;
  size?: ControlSize;
  /** Stacked date and filled selection for a date strip with its own surface. */
  strip?: boolean;
  /** Strip day number only: the caller shows the month once beside the rail. */
  stripDay?: boolean;
  target?: 'tv';
  testID?: string;
}
export function DateChoice(props: DateChoiceProps) {
  const parts = () => dateParts(props.value);
  const member = useCardControl(() => !!parts());
  return (
    <If when={parts()}>
      {(date) => (
        <Button
          variant={props.strip ? (props.selected ? 'default' : 'ghost') : 'outline'}
          size={props.size}
          class={props.target === 'tv' ? tvFocusClass('chip') : undefined}
          style={props.strip
            ? {
              width: space('3xl') + space('xs'),
              minWidth: space('3xl') + space('xs'),
              maxWidth: space('3xl') + space('xs'),
              flexBasis: space('3xl') + space('xs'),
              flexGrow: 0,
              flexShrink: 0,
              height: controlMetrics('lg').height + space('xxs') * 2,
            }
            : undefined}
          ref={(ref) => {
            if (member) member.ref = ref;
            props.buttonRef?.(ref);
          }}
          testID={props.testID}
          accessibilityLabel={t('ui.dateChoice.fullLabel', {
            year: date().year,
            month: date().month,
            day: date().day,
            label: props.label,
          })}
          selected={props.selected}
          onPress={props.onPress}
          onFocus={() => {
            member?.focus();
            props.onFocus?.();
          }}
          onBlur={() => member?.blur()}
        >
          <If
            when={props.strip}
            else={t('ui.dateChoice.compactLabel', {
              month: date().month,
              day: date().day,
              label: props.label,
            })}
          >
            <View class='items-center' accessibilityElementsHidden>
              <Text
                class={`text-xs leading-none ${
                  props.selected ? 'text-primary-foreground' : 'text-muted-foreground'
                } ${focusTextClass()}`}
              >
                {props.label}
              </Text>
              <Text
                class={`text-base leading-none font-semibold ${
                  props.selected ? 'text-primary-foreground' : 'text-foreground'
                } ${focusTextClass()}`}
              >
                {props.stripDay ? String(date().day) : `${date().month}/${date().day}`}
              </Text>
            </View>
          </If>
        </Button>
      )}
    </If>
  );
}
