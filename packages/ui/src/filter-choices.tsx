import { Select } from 'nsh-longbridge';
import { type ViewRef } from 'nsh';
import { LabeledChoiceList } from './choice-list';
import { focusClass } from './foundation';

export function FilterChoices(props: {
  label: string;
  testID: string;
  /** `chips` shows every choice in a row; `select` opens one selector. */
  variant?: 'chips' | 'select';
  compactLabel?: boolean;
  target?: 'tv';
  value: string;
  items: { value: string; title: string }[];
  onChange: (value: string) => void;
  active: boolean;
  onSource?: (restore: () => void) => void;
  onNavigate?: () => void;
}) {
  let trigger: ViewRef | undefined;
  return (
    <If
      when={props.variant === 'select'}
      else={
        <LabeledChoiceList
          title={props.label}
          compactLabel={props.compactLabel}
          target={props.target}
          label={props.label}
          value={props.value}
          items={props.items}
          onChange={props.onChange}
          testID={props.testID}
          onSource={props.onSource}
          onNavigate={props.onNavigate}
        />
      }
    >
      <Select
        triggerClass={focusClass('chip')}
        itemClass={focusClass('row')}
        testID={props.testID}
        value={props.value}

        onChange={({ value }) => {
          if (value !== null) {
            props.onNavigate?.();
            props.onChange(value);
            props.onSource?.(() => {
              if (props.active) trigger?.focus();
            });
          }
        }}
        accessibilityLabel={props.label}
        items={props.items
          .map((item) => ({ value: item.value, label: item.title }))
          .map((option) => ({
            value: option.value,
            title: option.label,
            disabled: 'disabled' in option ? !!option.disabled : undefined,
          }))}
        ref={(ref) =>
          ((ref) => {
            trigger = ref;
          })(ref.node)
        }
      />
    </If>
  );
}
