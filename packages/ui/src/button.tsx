import { ChevronDown, LoaderCircle } from 'nsh-icon-lucide';
import {
  Text,
  View,
  platform,
  reduceMotion,
  token,
  type JSX,
  type ViewProps,
  type ViewRef,
} from 'nsh';
import { CardRoot } from './card-controls';
import { FocusedRemovalRoot } from './focused-removal-root';
import { SelectFocus } from './select-focus';
import { Icon } from './icon';
import { border, controlMetrics, space, weight, type ControlSize } from './foundation';
import { textLineHeightRatio, textSize } from './typography';

/** Limited visual hierarchy. Navigation remains a compatibility variant. */
export type ButtonVariant =
  | 'default'
  | 'primary'
  | 'quiet'
  | 'destructive'
  | 'navigation'
  | 'navigation-bar';
/** A named action. The caller owns its pending/selected values and effects. */
export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ControlSize;
  disabled?: boolean;
  pending?: boolean;
  selected?: boolean;
  /** Marks the destination the user is already on; foreground text on a muted shared surface.
   * `contrast` inverts the pairing — foreground surface, background text — for a top bar whose
   * current item must read at TV distance. */
  current?: boolean;
  currentSurface?: 'muted' | 'contrast';
  expanded?: boolean;
  accessibilityDescription?: string;
  icon?: string;
  iconOnly?: boolean;
  /** Trailing chevron affordance for a trigger that opens a list, menu or popover. */
  dropdown?: boolean;
  /** The trigger's popup is showing; keeps its resting surface and lights its boundary. */
  popupOpen?: boolean;
  displayLabel?: string;
  /** Bound a long action label within its parent while retaining its full accessible name. */
  labelLines?: 1 | 2;
  testID?: string;
  buttonRef?: (ref: ViewRef) => void;
  /** Internal Select adapter; preserves the existing macOS keyboard boundary. */
  selectOpen?: boolean;
  onFocusedRemoval?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  /** @deprecated Use variant="primary". */
  primary?: boolean;
  /** @deprecated Use size="sm". */
  compact?: boolean;
  /** Compatibility composition for existing episode grids. */
  episode?: boolean | 'player';
  /** `start` aligns label and icon to the leading edge; centered otherwise. */
  align?: 'start' | 'center';
  /** Media or decorative artwork rendered by the control; the label supplies the name. */
  artwork?: JSX.Element;
  /** Layout-only additions for composed actions; the control keeps its own state colors. */
  class?: string;
  /** Layout-only spacing override, resolved after the size metrics. */
  style?: ViewProps['style'];
}

/** Episode grids need a taller target than a toolbar control; both stay on the spacing scale. */
const episodeHeights = { detail: space('3xl'), player: 42 } as const;

/** Styled semantic action; retains source-focus and removable-action adapters. */
export function Button(props: ButtonProps) {
  const Root = props.onFocusedRemoval ? FocusedRemovalRoot : CardRoot;
  const sizeName = () => props.size ?? (props.compact ? 'sm' : 'md');
  const size = () => controlMetrics(sizeName());
  const variant = () => props.variant ?? (props.primary ? 'primary' : 'default');
  const labelSize = () => (variant() === 'navigation-bar' ? textSize('section') : size().fontSize);
  const blocked = () => !!props.disabled || !!props.pending;
  // A popup trigger keeps its chevron on the trailing edge; a plain icon stays leading.
  const dropdown = () => !!props.dropdown || props.selectOpen !== undefined;
  const popupOpen = () => !blocked() && !!(props.popupOpen ?? props.selectOpen);
  // Emphasised surfaces stay paired with their foreground; the current destination is not one.
  const emphasised = () => !blocked() && !props.current;
  const selectedSurface = () => emphasised() && !!props.selected;
  const contrastCurrent = () =>
    !blocked() && !!props.current && props.currentSurface === 'contrast';
  const tone = () => {
    if (blocked()) return 'muted-foreground';
    // An open trigger keeps its resting surface, so the accent moves to its content and boundary;
    // a solid brand or destructive action keeps its own paired foreground.
    if (popupOpen() && variant() !== 'primary' && variant() !== 'destructive')
      return contrastCurrent() ? 'background' : 'accent-foreground';
    if (selectedSurface()) return 'accent-foreground';
    if (contrastCurrent()) return 'background';
    switch (variant()) {
      case 'primary':
        return 'primary-foreground';
      case 'destructive':
        return 'destructive';
      // Navigation reads as a rail: the current destination carries the foreground, every other
      // entry stays one tier down, as the draft's nav item does.
      case 'navigation':
      case 'navigation-bar':
        return props.current ? 'foreground' : 'muted-foreground';
      default:
        return 'foreground';
    }
  };
  // Surface, boundary and hover/press wash of the control as it rests. An open trigger keeps this
  // surface and wash, so the popup alone moves the emphasis: an accent-filled trigger read as a
  // second selection beside the list's own candidate cursor.
  const resting = () => {
    if (blocked()) return { surface: 'bg-muted', edge: 'border-transparent', wash: '' };
    if (props.current) {
      if (contrastCurrent())
        // The inverted pill never shows a border: on Android the runtime's own focus outline
        // would otherwise survive beside it as a second ring.
        return {
          surface: 'bg-foreground',
          edge: 'border-transparent',
          wash: 'hover:bg-foreground/90 active:bg-foreground/80',
        };
      return variant() === 'quiet'
        ? {
            surface: 'bg-transparent',
            edge: 'border-transparent',
            wash: 'hover:bg-muted active:bg-border',
          }
        : {
            surface: 'bg-muted',
            edge: 'border-input',
            wash: 'hover:bg-muted active:bg-border',
          };
    }
    if (selectedSurface()) return { surface: 'bg-accent', edge: 'border-transparent', wash: '' };
    switch (variant()) {
      case 'primary':
        // Android's runtime draws the focus outline itself; an opaque resting border would
        // survive beside it as a second ring, so the border goes transparent there.
        return {
          surface: 'bg-primary',
          edge: platform.os === 'android' ? 'border-transparent' : 'border-primary',
          wash: 'hover:bg-primary/90 active:bg-primary/80',
        };
      case 'quiet':
      case 'navigation':
      case 'navigation-bar':
        return {
          surface: 'bg-transparent',
          edge: 'border-transparent',
          wash: 'hover:bg-muted active:bg-border',
        };
      default:
        return {
          surface: 'bg-card',
          edge: 'border-input',
          wash: 'hover:bg-muted active:bg-border',
        };
    }
  };
  const appearance = () => {
    const { surface, edge, wash } = resting();
    // The open trigger keeps its resting surface and lights the 1px control boundary it already
    // shows; its hover/press wash stays too, so opening a list never repaints the trigger under
    // the pointer. A trigger without that boundary (quiet, selected, inverted current) has none
    // to keep, and a solid brand action keeps its own edge.
    const boundary = popupOpen() && edge === 'border-input' ? 'border-accent-foreground' : edge;
    return `${surface} ${boundary} ${wash}`;
  };
  // An open popup already says it has focus: its trigger keeps the accent boundary instead of a
  // ring, because a pointer-opened trigger focused too and a ring would speak to a mouse user.
  const focusClass = () => {
    if (platform.os === 'android') return 'focus-visible:outline-0';
    if (popupOpen()) return 'focus-visible:outline-0';
    return 'focus-visible:border-transparent focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-4';
  };
  const height = () =>
    props.episode
      ? props.episode === 'player'
        ? episodeHeights.player
        : episodeHeights.detail
      : variant() === 'navigation-bar'
        ? controlMetrics('lg').height
        : size().height;
  const strongLabel = () => !!props.selected || !!props.current || variant() === 'primary';
  return (
    <Root
      ref={(ref) => props.buttonRef?.(ref)}
      style={{
        minHeight: height(),
        minWidth: props.iconOnly ? size().height : undefined,
        maxWidth: props.labelLines ? '100%' : undefined,
        borderRadius: size().radius,
        borderWidth: border,
        paddingHorizontal: props.iconOnly ? size().gap : size().paddingHorizontal,
        paddingVertical: size().paddingVertical,
        gap: size().gap,
        ...props.style,
      }}
      testID={props.testID}
      accessibilityLabel={props.pending ? `${props.label}，处理中` : props.label}
      onPress={() => {
        if (!blocked()) props.onPress();
      }}
      onFocusedRemoval={props.onFocusedRemoval}
      onFocus={props.onFocus}
      onBlur={props.onBlur}
      disabled={blocked()}
      focusable={!blocked()}
      selected={props.selected}
      current={props.current}
      expanded={props.expanded}
      accessibilityDescription={props.accessibilityDescription}
      class={`flex-row items-center ${dropdown() ? 'justify-between' : props.align === 'start' ? 'justify-start' : 'justify-center'} border ${focusClass()} ${reduceMotion() || blocked() || props.selected ? '' : 'transition-colors duration-100'} ${appearance()} ${props.class ?? ''}`}
    >
      <SelectFocus
        open={props.selectOpen}
        gap={size().gap}
        stretch={props.selectOpen !== undefined}
      >
        <If when={props.artwork && props.selectOpen === undefined}>{props.artwork}</If>
        <If
          when={
            !props.artwork && ((props.icon && !dropdown()) || (props.iconOnly && props.pending))
          }
        >
          <View
            class={
              !dropdown() && props.expanded !== undefined && !reduceMotion()
                ? 'transition-transform duration-150'
                : ''
            }
            style={{
              transform: [
                {
                  rotate: !dropdown() && props.expanded !== undefined && props.expanded ? 180 : 0,
                },
              ],
            }}
          >
            <Icon
              icon={props.pending && props.iconOnly ? LoaderCircle : props.icon!}
              tone={tone()}
              size={sizeName()}
            />
          </View>
        </If>
        <If when={!props.iconOnly && (props.artwork ? !!props.displayLabel : true)}>
          <Text
            style={{
              fontSize: labelSize(),
              // The type scale's 1.5 ratio, so a label sits on the control's centre line: with
              // `normal` metrics the text box lands one point high inside a fixed-height control.
              lineHeight: Math.round(labelSize() * textLineHeightRatio('body')),
              fontWeight: strongLabel() ? weight.strong() : weight.regular(),
              color: token(tone()),
              flexShrink: dropdown() || props.labelLines ? 1 : undefined,
              numberOfLines: props.labelLines ?? 0,
            }}
          >
            {props.displayLabel ?? (props.pending ? '处理中…' : props.label)}
          </Text>
        </If>
        <If when={dropdown()}>
          {/* The chevron is a secondary affordance; the value text keeps the foreground. */}
          <View
            class={reduceMotion() ? '' : 'transition-transform duration-150'}
            style={{ transform: [{ rotate: popupOpen() ? 180 : 0 }] }}
          >
            <Icon
              icon={props.icon ?? ChevronDown}
              tone={popupOpen() ? 'accent-foreground' : 'muted-foreground'}
              size={sizeName()}
            />
          </View>
        </If>
      </SelectFocus>
    </Root>
  );
}

/** A square action with a required readable label. */
export function IconButton(
  props: Omit<ButtonProps, 'iconOnly' | 'displayLabel' | 'icon'> & { icon: string },
) {
  return <Button {...props} iconOnly />;
}
