import { Icon } from 'nsh-icon';
import { ChevronRight } from 'nsh-icon-lucide';
import { Button } from 'nsh-longbridge';
import { Text, token, View, type ViewRef } from 'nsh';
import { useCardControl } from './card-controls';

import { border, controlMetrics, space, tvFocusClass, UiTarget } from './foundation';
import { textLineHeight, textSize, textWeight } from './typography';

/**
 * One destination inside a settings surface: the leading icon and name start on the row's
 * reading edge, the forward chevron closes it. The row is the only input target.
 */
export interface SettingsLinkRowProps {
  /** Visible name; also the row's accessible action name. */
  label: string;
  /** Optional Lucide glyph before the destination name. */
  leadingIcon?: string;
  disabled?: boolean;
  testID?: string;
  buttonRef?: (ref: ViewRef) => void;
  onFocus?: () => void;
  onPress: () => void;
}

/** A settings row that opens a destination, matching the height and rhythm of SettingsRow. */
export function SettingsLinkRow(props: SettingsLinkRowProps) {
  const tv = UiTarget()() === 'tv';
  const member = useCardControl(() => !props.disabled);
  const metrics = controlMetrics('md', tv ? 'touch' : 'pointer');
  const iconSize = token('icon-size-md');
  const rowHeight = () =>
    tv
      ? metrics.height + space('sm') * 2 + border * 2
      : metrics.height + space('md') * 2 + border * 2;
  const labelStyle = () => ({
    fontSize: textSize('body'),
    lineHeight: textLineHeight('body'),
    fontWeight: textWeight('body'),
    color: tv ? undefined : token('foreground'),
  });
  const glyphClass = tv
    ? 'text-muted-foreground group-focus/tv-focus:text-background'
    : 'text-muted-foreground group-focus:text-foreground';
  return (
    <Button
      variant='ghost'
      ref={(ref) => {
        if (member) member.ref = ref;
        props.buttonRef?.(ref);
      }}
      testID={props.testID}
      accessibilityLabel={props.label}
      disabled={props.disabled}
      onFocus={() => {
        member?.focus();
        props.onFocus?.();
      }}
      onBlur={() => member?.blur()}
      onPress={props.onPress}
      class={`group justify-start ${tv ? tvFocusClass('row') : ''}`}
      labelStyle={{ numberOfLines: 0 }}
      style={{
        minHeight: rowHeight(),
        marginHorizontal: space('xxs'),
        paddingHorizontal: space('sm'),
      }}
    >
      <If when={props.leadingIcon}>
        <Icon icon={props.leadingIcon!} size={iconSize} class={glyphClass} />
      </If>
      <View class='flex-1 min-w-0'>
        <Text
          class={tv ? 'group-focus/tv-focus:text-background' : undefined}
          style={labelStyle()}
        >
          {props.label}
        </Text>
      </View>
      <Icon icon={ChevronRight} size={iconSize} class={glyphClass} />
    </Button>
  );
}
