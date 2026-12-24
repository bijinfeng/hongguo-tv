import { Icon } from 'nsh-icon';
import {
  border,
  cinemaBackdropFilter,
  focusClass,
  focusRingClass,
  focusTextClass,
  tvFocusClass,
} from './foundation';
import {
  Button,
  DropdownMenu,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  Select,
  Sheet,
  SheetContent,
  Slider,
  ThemeScope,
  Tooltip,
} from 'nsh-longbridge';
import { Lock, Play } from 'nsh-icon-lucide';
import { RemoteFocusScope } from './remote-focus-scope';
import { safeFrameInsets } from './safe-frame';
import {
  Canvas,
  cleanup,
  context,
  createMotion,
  effect,
  Image,
  type JSX,
  linkedSignal,
  reduceMotion,
  signal,
  type StyleProp,
  Text,
  type TextStyle,
  token,
  untracked,
  View,
  type ViewProps,
  type ViewRef,
  windowSize,
} from 'nsh';
import { t } from 'nsh/i18n';

import { controlMetrics, radius, space } from './foundation';
import { motionTokens } from './motion';
import { textLineHeight, textSize, textWeight } from './typography';

const CinemaEnabled = context<() => boolean>(() => true);

/** Setting labels align down the cinema rail. */
const EPISODE_SETTING_LABEL_WIDTH = 80;

/** The approved cinema controls share the app's target, icons and semantic theme. */
export function CinemaButton(props: {
  label: string;
  icon?: string;
  /** The glyph shown while selected; an app's selected state changes the icon, not just its fill. */
  selectedIcon?: string;
  iconOnly?: boolean;
  /** Transparent resting fill for dismissive actions such as closing the player. */
  quiet?: boolean;
  /** Desktop transport uses the official icon-button hit area and a pointer tooltip. */
  transport?: boolean;
  /** The picture's transport: a larger, quiet hit area than a form action. */
  media?: boolean;
  disabled?: boolean;
  pending?: boolean;
  selected?: boolean;
  /** Bounded visible label; the accessible name stays `label`. */
  displayLabel?: string;
  /** A list trigger: the chevron trails the label instead of leading it. */
  dropdown?: boolean;
  /** A trailing affordance after the label, such as the official 选集 chevron. */
  endIcon?: string;
  labelStyle?: StyleProp<TextStyle>;
  iconClass?: string;
  class?: string;
  style?: ViewProps['style'];
  onPress: () => void;
  /** It took the keyboard focus (Tab, remote D-pad or `focus()`). */
  onFocus?: () => void;
  /** It lost the keyboard focus. */
  onBlur?: () => void;
  buttonRef?: (ref: ViewRef) => void;
  testID?: string;
}) {
  const enabled = CinemaEnabled();
  return (
    <Button
      variant={props.quiet ? 'ghost' : props.selected ? 'default' : 'secondary'}
      selected={props.selected}
      loading={props.pending}
      disabled={props.disabled || !enabled()}
      testID={props.testID}
      class={`${props.media || props.transport ? '' : focusClass('player')} ${props.class ?? ''}`}
      ref={(node) => props.buttonRef?.(node)}
      onFocus={props.onFocus}
      onBlur={props.onBlur}
      onPress={props.onPress}
      style={props.media && props.iconOnly
        ? {
          width: controlMetrics('lg').height,
          paddingHorizontal: 0,
          backgroundColor: 'transparent',
        }
        : props.transport && props.iconOnly
        ? { width: controlMetrics().height, paddingHorizontal: 0 }
        : props.style}
      tooltip={props.media || (props.transport && props.iconOnly)
        ? <Tooltip>{props.label}</Tooltip>
        : undefined}
      accessibilityLabel={props.label}
      iconEnd={props.dropdown ? 'chevron-down' : undefined}
      labelStyle={props.labelStyle}
    >
      <If when={props.icon && !props.dropdown}>
        <Icon
          icon={props.selected && props.selectedIcon ? props.selectedIcon : props.icon!}
          class={`${props.iconClass ?? ''} ${focusTextClass()}`}
          size={props.media
            ? controlMetrics('lg').iconSize
            : props.transport
            ? controlMetrics().iconSize
            : undefined}
        />
      </If>
      <If when={!props.iconOnly}>{props.displayLabel ?? props.label}</If>
      <If when={props.endIcon && !props.dropdown}>
        <Icon
          icon={props.endIcon!}
          class={`${props.iconClass ?? ''} ${focusTextClass()}`}
          size={controlMetrics('sm').iconSize}
        />
      </If>
    </Button>
  );
}

/**
 * The picture's vertical action: icon over a short label, like the official player's social
 * rail. The Button still owns focus, disabled/loading and selected semantics; the glyphs carry
 * their own soft contour instead of a panel so they stay legible on any frame.
 */
export function CinemaRailButton(props: {
  label: string;
  icon: string;
  /** The glyph shown while selected; an app's selected state changes the icon, not just its fill. */
  selectedIcon?: string;
  selected?: boolean;
  disabled?: boolean;
  pending?: boolean;
  testID?: string;
  onPress: () => void;
  buttonRef?: (ref: ViewRef) => void;
}) {
  const enabled = CinemaEnabled();
  return (
    <Button
      variant='ghost'
      testID={props.testID}
      ref={(node) => props.buttonRef?.(node)}
      selected={props.selected}
      loading={props.pending}
      disabled={props.disabled || !enabled()}
      onPress={props.onPress}
      accessibilityLabel={props.label}
      class='items-center'
      style={{
        minWidth: space('3xl') + space('sm'),
        height: controlMetrics('lg').height + space('lg'),
        paddingHorizontal: 0,
        paddingVertical: 0,
        flexDirection: 'column',
        gap: space('xxs'),
        backgroundColor: 'transparent',
      }}
    >
      <Icon
        icon={props.selected && props.selectedIcon ? props.selectedIcon : props.icon}
        size={controlMetrics('lg').iconSize + space('xxs')}
        class='text-cinema-foreground'
        style={{ filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.6))' }}
      />
      <View style={{ filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.65))' }}>
        <Text
          style={{
            fontSize: textSize('caption'),
            lineHeight: textLineHeight('caption'),
            fontWeight: textWeight('body'),
            color: token('cinema-foreground'),
          }}
        >
          {props.label}
        </Text>
      </View>
    </Button>
  );
}

/**
 * One value chosen from a short set, laid out on the panel row itself: the panel is already
 * the overlay, so a popup inside it would be a second overlay for a two-press choice.
 */
export function CinemaChips(props: {
  label: string;
  value: string;
  items: { value: string; title: string }[];
  disabled?: boolean;
  onChange: (value: string) => void;
  testID?: string;
  /** A public selector per choice; the host's focus-entry contract reads the selected one. */
  itemTestID?: (value: string, selected: boolean) => string | undefined;
}) {
  return (
    <View
      accessibilityLabel={props.label}
      class='flex-row flex-wrap items-center'
      style={{ gap: space('xs') }}
    >
      <Each of={props.items} key={(item) => item.value}>
        {(item) => (
          <CinemaButton
            testID={props.itemTestID?.(item().value, props.value === item().value)
              ?? (props.testID ? `${props.testID}-${item().value}` : undefined)}
            label={item().title}
            selected={props.value === item().value}
            disabled={props.disabled}
            onPress={() => {
              if (props.value !== item().value) props.onChange(item().value);
            }}
          />
        )}
      </Each>
    </View>
  );
}

/** Dragging only previews; the owner commits on release. No media work belongs here. */
export function CinemaSlider(props: {
  label: string;
  value: number;
  max: number;
  disabled?: boolean;
  compact?: boolean;
  /** The picture's full-width timeline: a thin rail and a quiet pointer thumb. */
  media?: boolean;
  /** TV uses the thumb/track focus language; the desktop keeps the official focus ring. */
  tv?: boolean;
  testID?: string;
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
}) {
  const enabled = CinemaEnabled();
  const blocked = () => !!props.disabled || !enabled() || !(props.max > 0);
  return (
    <Slider
      testID={props.testID}
      accessibilityLabel={props.label}
      value={props.value}
      min={0}
      max={Math.max(0, props.max)}
      step={props.compact ? 0.05 : 1}
      disabled={blocked()}
      onChange={({ value }) => {
        if (typeof value === 'number') props.onChange(value);
      }}
      onChangeEnd={({ value }) => {
        if (typeof value === 'number') props.onCommit?.(value);
      }}
      class={`flex-1 min-w-0 ${
        props.media
          ? `group ${focusRingClass(2, 'cinema-focus')}`
          : props.tv
          ? `group ${tvFocusClass('slider')}`
          : focusRingClass(4)
      }`}
      trackClass={props.media
        ? 'rounded-none'
        : props.tv
        ? 'group-focus:h-1.5 group-focus:bg-foreground'
        : undefined}
      trackStyle={props.media
        ? {
          height: border * 3,
          borderRadius: border * 2,
          backgroundColor: token('cinema-active'),
        }
        : undefined}
      rangeClass={props.media ? 'rounded-none' : undefined}
      rangeStyle={props.media
        ? { borderRadius: border * 2, backgroundColor: token('brand') }
        : undefined}
      thumbClass={props.media
        ? 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
        : props.tv
        ? 'group-focus:scale-150 group-focus:bg-foreground'
        : undefined}
      thumbStyle={props.media
        ? {
          width: space('xs'),
          height: space('xs'),
          borderWidth: 0,
          borderRadius: radius('full'),
          backgroundColor: token('brand'),
        }
        : undefined}
    />
  );
}

export function CinemaSelect(props: {
  label: string;
  value: string;
  items: { value: string; title: string }[];
  disabled?: boolean;
  onChange: (value: string) => void;
  onOpenChange?: (open: boolean) => void;
}) {
  const enabled = CinemaEnabled();
  return (
    <Select
      triggerClass={focusClass('chip')}
      itemClass={focusClass('row')}
      accessibilityLabel={props.label}
      value={props.value}
      items={props.items}
      disabled={props.disabled || !enabled()}
      onOpenChange={({ open: value }) => {
        props.onOpenChange?.(value);
      }}
      onChange={({ value }) => {
        if (value !== null && !props.disabled && enabled()) props.onChange(value);
      }}
    />
  );
}

/**
 * The picture's text choice: the current value (or a fixed word such as "倍速") opens a menu of
 * the choices, as the official player's quality and speed controls do. A plain trigger, not a
 * framed field: the picture's surface already draws the control's place.
 */
export function CinemaMenu(props: {
  label: string;
  value: string;
  items: { value: string; title: string }[];
  displayValue: string;
  disabled?: boolean;
  testID?: string;
  onChange: (value: string) => void;
  onOpenChange?: (open: boolean) => void;
}) {
  const enabled = CinemaEnabled();
  const disabled = () => props.disabled || !enabled();
  const selectedTitle = () =>
    props.items.find((item) => item.value === props.value)?.title ?? props.value;
  return (
    <DropdownMenu
      placement='top'
      align='end'
      onOpenChange={({ open }) => props.onOpenChange?.(open)}
      trigger={
        <Button
          testID={props.testID}
          variant='ghost'
          size='md'
          disabled={disabled()}
          accessibilityLabel={props.label}
          accessibilityValue={{ text: selectedTitle() }}
          labelStyle={{ color: token('cinema-foreground') }}
          style={{
            height: controlMetrics().height,
            paddingHorizontal: space('xs'),
            backgroundColor: 'transparent',
          }}
          hoverStyle={{ backgroundColor: 'transparent' }}
          activeStyle={{ backgroundColor: 'transparent' }}
          focusVisibleStyle={{ outlineColor: token('cinema-focus') }}
        >
          {props.displayValue}
        </Button>
      }
    >
      <DropdownMenuRadioGroup
        value={props.value}
        onChange={({ value }) => {
          if (!disabled()) props.onChange(value);
        }}
      >
        <Each of={props.items} key={(item) => item.value}>
          {(item) => (
            <DropdownMenuRadioItem value={item().value}>{item().title}</DropdownMenuRadioItem>
          )}
        </Each>
      </DropdownMenuRadioGroup>
    </DropdownMenu>
  );
}

/**
 * The gradient overlay is for legibility over moving picture, not decoration.
 * `overlay` lays the controls over the picture; `band` is the strip below it, joined to the
 * picture in one surface. Without a variant the strip is plain, on the dark surface the caller
 * already owns.
 *
 * Padding and type stay on the surface's tokens rather than the TV prototype's 1920 points
 * (80/32 padding, title 36, time 22): DESIGN's typography gives every target one scale, and the
 * TV theme already carries those roles as 960 dp values.
 */
export function CinemaControls(props: {
  children?: JSX.Element;
  visible?: boolean;
  variant?: 'band' | 'overlay' | 'top-overlay' | 'media';
  /** Let clicks in empty overlay space reach the stage or error card behind it. */
  passThrough?: boolean;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}) {
  const top = () => props.variant === 'top-overlay';
  const media = () => props.variant === 'media';
  const overlay = () => props.variant === 'overlay' || top() || media();
  const band = () => props.variant === 'band';
  const motion = createMotion();
  const shown = signal(props.visible !== false);
  let revision = 0;
  cleanup(() => {
    revision++;
  });
  effect(() => {
    const visible = props.visible !== false;
    const current = ++revision;
    untracked(() => {
      if (visible) shown.set(true);
      void motion.opacity
        .timing(visible ? 1 : 0, { duration: reduceMotion() ? 0 : motionTokens.base })
        .then(() => {
          if (!visible && current === revision) shown.set(false);
        });
    });
  });
  return (
    <CinemaEnabled.Provider value={() => props.visible !== false}>
      <View
        testID={top() ? 'cinema-controls-top' : 'cinema-controls'}
        style={{
          opacity: motion.opacity,
          zIndex: overlay() ? 5 : undefined,
          ...(props.passThrough ? { pointerEvents: 'box-none' as const } : {}),
        }}
        accessibilityElementsHidden={props.visible === false}
        disabled={props.visible === false}
        onMouseEnter={props.onMouseEnter}
        onMouseLeave={props.onMouseLeave}
        class={!shown()
          ? 'hidden'
          : overlay()
          ? `absolute left-0 right-0 ${top() ? 'top-0' : 'bottom-0'}`
          : band()
          ? 'bg-cinema-control'
          : 'bg-cinema'}
      >
        <ThemeScope
          appearance='dark'
          style={props.passThrough ? { pointerEvents: 'box-none' } : undefined}
        >
          <If when={overlay()}>
            <Canvas
              class='absolute inset-0'
              style={props.passThrough ? { pointerEvents: 'none' } : undefined}
              draw={(cx, size) => {
                const gradient = cx.createLinearGradient(
                  0,
                  top() ? size.height : 0,
                  0,
                  top() ? 0 : size.height,
                );
                gradient.addColorStop(0, token('cinema-transparent'));
                gradient.addColorStop(0.35, token('cinema'));
                cx.fillStyle = gradient;
                cx.fillRect(0, 0, size.width, size.height);
              }}
            />
          </If>
          <View
            style={{
              paddingTop: media()
                ? 0
                : top()
                ? Math.max(space('sm'), safeFrameInsets().top)
                : space('md'),
              paddingBottom: media()
                ? 0
                : top()
                ? space('lg')
                : Math.max(space('sm'), safeFrameInsets().bottom),
              paddingLeft: media() ? 0 : Math.max(space('md'), safeFrameInsets().left),
              paddingRight: media() ? 0 : Math.max(space('md'), safeFrameInsets().right),
              gap: media() ? 0 : space('xs'),
              ...(props.passThrough ? { pointerEvents: 'box-none' as const } : {}),
            }}
          >
            {props.children}
          </View>
        </ThemeScope>
      </View>
    </CinemaEnabled.Provider>
  );
}

export function CinemaText(props: {
  children?: JSX.Element;
  variant?: 'title' | 'stage' | 'stage-info' | 'tag' | 'time' | 'preview';
  appearance?: 'cinema' | 'page';
  /** Centered copy for a stage-level state sitting on the picture, such as a playback failure. */
  align?: 'start' | 'center' | 'end';
  testID?: string;
  lines?: number;
  headingLevel?: number;
}) {
  /** The type role each cinema context reads at, so the size and its line height stay paired. */
  const role = () =>
    props.variant === 'stage'
      ? 'page'
      : props.variant === 'stage-info'
      ? 'body'
      : props.variant === 'tag'
      ? 'caption'
      : props.variant === 'title'
      ? 'title'
      : props.variant === 'preview'
      ? 'body'
      : 'meta';
  const roleSize = () => textSize(role());
  return (
    <Text
      testID={props.testID}
      role={props.variant === 'stage' || props.headingLevel ? 'header' : undefined}
      accessibilityLevel={props.headingLevel ?? (props.variant === 'stage' ? 1 : undefined)}
      class={props.variant === 'title' ? 'line-clamp-2' : ''}
      style={{
        fontSize: roleSize(),
        lineHeight: textLineHeight(role()),
        numberOfLines: props.lines,
        textAlign: props.align,
        fontWeight: props.variant === 'stage' || props.variant === 'title'
          ? textWeight('section')
          : props.variant === 'stage-info'
          ? textWeight('display')
          : textWeight('meta'),
        color: props.appearance === 'page'
          ? token(props.variant === 'time' ? 'muted-foreground' : 'foreground')
          : token(
            props.variant === 'time' || props.variant === 'tag'
              ? 'cinema-muted'
              : 'cinema-foreground',
          ),
      }}
    >
      {props.children}
    </Text>
  );
}

export function EpisodePanel(props: {
  open: boolean;
  onClose: () => void;
  cinema?: boolean;
  /** Accessible name of the dialog; it must match the heading the panel shows. */
  label: string;
  children?: JSX.Element;
}) {
  return (
    <Sheet
      open={props.open}
      accessibilityLabel={props.label}
      onOpenChange={({ open }) => {
        if (!open) props.onClose();
      }}
    >
      <SheetContent
        side='right'
        showCloseButton={false}
        class={`max-w-none ${props.cinema ? 'bg-cinema-control' : 'bg-popover'}`}
        style={{
          width: Math.min(440, windowSize().width),
          gap: 0,
          paddingTop: 0,
          paddingBottom: 0,
          paddingRight: 0,
        }}
        overlayClass='bg-cinema/40'
      >
        <RemoteFocusScope cinema={props.cinema} />
        <ThemeScope
          appearance={props.cinema ? 'dark' : undefined}
          class='flex-1'
          style={{
            paddingTop: Math.max(space('xl'), safeFrameInsets().top),
            paddingBottom: Math.max(space('xl'), safeFrameInsets().bottom),
            paddingLeft: Math.max(space('xl'), safeFrameInsets().left),
            paddingRight: Math.max(space('xl'), safeFrameInsets().right),
            gap: space('lg'),
          }}
        >
          {props.children}
        </ThemeScope>
      </SheetContent>
    </Sheet>
  );
}

export function CinemaStageAction(props: {
  label: string;
  showPlay?: boolean;
  disabled?: boolean;
  onPress: () => void;
  buttonRef?: (ref: ViewRef) => void;
}) {
  // A media surface accepts presses over the picture; it is not a restyled base button.
  return (
    <View
      ref={(ref) => props.buttonRef?.(ref)}
      role='button'
      accessibilityLabel={props.label}
      disabled={props.disabled}
      focusable={!props.disabled}
      onPress={props.disabled ? undefined : props.onPress}
      class={`absolute inset-0 items-center justify-center ${focusRingClass(4, 'cinema-focus')}`}
    >
      <If when={props.showPlay && !props.disabled}>
        <View
          class='items-center justify-center rounded-full bg-cinema/70'
          style={{
            width: space('3xl'),
            height: space('3xl'),
            backdropFilter: cinemaBackdropFilter,
          }}
          accessibilityElementsHidden
        >
          <Icon icon={Play} size={controlMetrics('lg').iconSize} class='text-cinema-foreground' />
        </View>
      </If>
    </View>
  );
}

/**
 * One episode target on the dark rail. It carries the same selected/disabled/locked semantics as
 * the light `Button episode="player"`, in the cinema pairing, so the rail never re-skins itself.
 */
export function CinemaEpisodeButton(props: {
  index: number;
  label: string;
  selected?: boolean;
  desktop?: boolean;
  locked?: boolean;
  disabled?: boolean;
  testID?: string;
  onPress: () => void;
}) {
  const enabled = CinemaEnabled();
  return (
    <Button
      disabled={props.disabled || props.locked || !enabled()}
      selected={props.selected}
      variant={props.desktop
        ? (props.selected ? 'default' : 'secondary')
        : (props.selected ? 'default' : 'outline')}
      class={props.desktop ? undefined : focusClass('chip')}
      testID={props.testID}
      onPress={props.onPress}
      accessibilityLabel={props.label}
    >
      <If when={props.locked}>
        <Icon icon={Lock} />
      </If>
      {props.desktop ? String(props.index).padStart(2, '0') : String(props.index)}
    </Button>
  );
}

export function CinemaSettingRow(props: {
  label: string;
  children?: JSX.Element;
  cinema?: boolean;
}) {
  const cinema = () => props.cinema !== false;
  return (
    <View class='flex-row items-center' style={{ gap: space('md') }}>
      <View style={{ minWidth: EPISODE_SETTING_LABEL_WIDTH }}>
        <If
          when={cinema()}
          else={
            <Text
              style={{
                fontSize: textSize('body'),
                lineHeight: textLineHeight('body'),
                color: token('foreground'),
              }}
            >
              {props.label}
            </Text>
          }
        >
          <CinemaText variant='preview'>{props.label}</CinemaText>
        </If>
      </View>
      <View class='flex-1'>{props.children}</View>
    </View>
  );
}

/** The page scrolls the rail with the picture, so its height follows the visible episodes. */
export function EpisodeRail(props: {
  children?: JSX.Element;
  width: number;
  /** A bounded desktop panel; compact footers leave the height to their content. */
  height?: number;
  inline?: boolean;
  cinema?: boolean;
  /** Shared edge when the rail is joined to the picture inside one surface. */
  joined?: 'left' | 'top';
}) {
  const cinema = () => props.cinema !== false;
  return (
    <View
      testID='player-episode-rail'
      class={props.inline
        ? 'shrink-0'
        : `shrink-0 overflow-hidden ${cinema() ? 'bg-cinema-control' : 'bg-card'} ${
          props.joined === 'left'
            ? 'border-l'
            : props.joined === 'top'
            ? 'border-t'
            : !cinema()
            ? 'border border-border'
            : ''
        }`}
      style={{
        width: props.width,
        ...(props.height ? { height: props.height } : {}),
        ...(props.inline
          ? { borderRadius: 0 }
          : props.joined === 'left'
          ? {
            borderLeftColor: cinema() ? token('cinema-active') : token('border'),
            borderTopRightRadius: radius('xl'),
            borderBottomRightRadius: radius('xl'),
          }
          : props.joined === 'top'
          ? {
            borderTopColor: cinema() ? token('cinema-active') : token('border'),
            borderBottomLeftRadius: radius('xl'),
            borderBottomRightRadius: radius('xl'),
          }
          : { borderRadius: radius('xl') }),
      }}
    >
      {props.children}
    </View>
  );
}

/**
 * The picture's resting composition. The poster fills its portrait frame, which fits the stage's
 * height. The side space takes a blurred, dimmed copy of the same poster rather than a second
 * image or a bare black field. Without a poster (or after it fails) the stage keeps only the dark
 * surface: a placeholder picture would be a claim the service did not make.
 */
export function CinemaStage(props: {
  image?: string;
  imageTitle: string;
  /** Show the readable poster while the video is preparing. */
  posterVisible?: boolean;
  /** Height of the picture area; the stage owns no aspect of its own. */
  height: number;
  /** Outer corners that follow the surrounding frame; joined edges stay square. */
  corners?: 'all' | 'left' | 'top' | 'none';
  children?: JSX.Element;
}) {
  const failed = linkedSignal(() => {
    void props.image;
    return false;
  });
  const showImage = () => !!props.image && !failed();
  return (
    <View
      class='relative overflow-hidden bg-cinema justify-center items-center'
      style={{
        height: props.height,
        ...(props.corners === 'none'
          ? { borderRadius: 0 }
          : props.corners === 'left'
          ? { borderTopLeftRadius: radius('xl'), borderBottomLeftRadius: radius('xl') }
          : props.corners === 'top'
          ? { borderTopLeftRadius: radius('xl'), borderTopRightRadius: radius('xl') }
          : { borderRadius: radius('xl') }),
      }}
    >
      <If when={showImage()}>
        <View
          accessibilityElementsHidden
          class='absolute inset-0'
          style={{
            opacity: 0.62,
            filter: 'blur(46px) saturate(1.2) brightness(0.42)',
            scale: 1.25,
          }}
        >
          <Image
            src={props.image!}
            onError={() => failed.set(true)}
            class='w-full h-full'
            style={{ objectFit: 'cover' }}
          />
        </View>
        <If when={props.posterVisible !== false}>
          <View
            class='h-full max-w-full overflow-hidden'
            style={{ aspectRatio: '2/3', borderRadius: radius('sm') }}
          >
            <Image
              src={props.image!}
              onError={() => failed.set(true)}
              accessibilityLabel={t('ui.player.stageCover', { title: props.imageTitle })}
              class='w-full h-full'
              style={{ objectFit: 'cover' }}
            />
          </View>
        </If>
      </If>
      <View
        accessibilityElementsHidden
        class='absolute inset-0'
        style={{
          backgroundImage:
            `radial-gradient(ellipse at 50% 45%, transparent 40%, color-mix(in srgb, ${
              token('cinema')
            } 45%, transparent))`,
        }}
      />
      {props.children}
    </View>
  );
}
