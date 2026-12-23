import { Icon } from 'nsh-icon';
import { ChevronRight } from 'nsh-icon-lucide';
import { Button } from 'nsh-longbridge';
import { Text, token, View, type ViewRef } from 'nsh';
import { useCardControl } from './card-controls';

import { controlMetrics, type ProductTarget, space, tvFocusClass } from './foundation';
import { textLineHeight, textSize, textWeight } from './typography';

/**
 * One destination or command drawn across the full row: the name on the leading edge, a
 * chevron on the trailing edge. The row is the only input target; there is no inner action.
 */
export interface ActionRowProps {
  /** Visible name; also the row's accessible action name. */
  label: string;
  /** Optional second line under the name; read as the action's description. */
  description?: string;
  /** Optional Lucide glyph before the destination name. */
  leadingIcon?: string;
  /** Trailing glyph; defaults to the forward chevron navigation rows draw. */
  trailingIcon?: string;
  /** Optional value aligned before the trailing glyph, for rows with a compact summary. */
  trailingLabel?: string;
  /** Draws the hairline that separates this row from the one above it. */
  divided?: boolean;
  target?: ProductTarget;
  disabled?: boolean;
  testID?: string;
  buttonRef?: (ref: ViewRef) => void;
  onFocus?: () => void;
  onPress: () => void;
}

/** A destination row; the official button owns its appearance and activation. */
export function ActionRow(props: ActionRowProps) {
  const member = useCardControl(() => !props.disabled);
  const labelStyle = () => ({
    fontSize: textSize('body'),
    lineHeight: textLineHeight('body'),
    fontWeight: textWeight('body'),
    color: token('foreground'),
  });
  const hintStyle = () => ({
    fontSize: textSize('meta'),
    lineHeight: textLineHeight('meta'),
    fontWeight: textWeight('meta'),
    color: token('muted-foreground'),
  });
  return (
    <View class={props.divided ? 'border-t border-border' : undefined}>
      <Button
        variant='ghost'
        ref={(ref) => {
          if (member) member.ref = ref;
          props.buttonRef?.(ref);
        }}
        testID={props.testID}
        accessibilityLabel={props.label}
        accessibilityHint={props.description}
        disabled={props.disabled}
        onFocus={() => {
          member?.focus();
          props.onFocus?.();
        }}
        onBlur={() => member?.blur()}
        onPress={props.onPress}
        class={`group w-full ${props.leadingIcon ? 'justify-start' : ''} ${
          props.target === 'tv' ? tvFocusClass('row') : ''
        }`}
        labelStyle={{ numberOfLines: 0 }}
        style={{
          minHeight: controlMetrics().height + space('sm') * (props.description ? 4 : 2),
        }}
      >
        <If when={props.leadingIcon}>
          <Icon
            icon={props.leadingIcon!}
            class={props.target === 'tv'
              ? 'text-muted-foreground group-focus/tv-focus:text-background'
              : 'text-muted-foreground group-focus:text-foreground'}
            size={token('icon-size-sm')}
          />
        </If>
        <View class='flex-1 min-w-0'>
          <Text style={labelStyle()}>{props.label}</Text>
          <If when={props.description}>
            <Text style={hintStyle()}>{props.description}</Text>
          </If>
        </View>
        <View class='flex-row items-center shrink-0' style={{ gap: space('sm') }}>
          <If when={props.trailingLabel}>
            <Text
              class='group-focus:text-foreground group-focus/tv-focus:text-background'
              style={hintStyle()}
            >
              {props.trailingLabel}
            </Text>
          </If>
          <Icon
            icon={props.trailingIcon ?? ChevronRight}
            class={props.target === 'tv'
              ? 'text-muted-foreground group-focus/tv-focus:text-background'
              : 'text-muted-foreground group-focus:text-foreground'}
            size={token('icon-size-sm')}
          />
        </View>
      </Button>
    </View>
  );
}
