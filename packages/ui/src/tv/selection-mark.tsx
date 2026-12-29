import { Icon } from 'nsh-icon';
import { Check } from 'nsh-icon-lucide';

/** A passive poster selection mark; only the TV poster owner places it. */
export function SelectionMark(props: { selected?: boolean }) {
  return (
    <Icon
      icon={Check}
      size={14}
      class={props.selected ? undefined : 'opacity-0'}
      accessibilityElementsHidden
    />
  );
}
