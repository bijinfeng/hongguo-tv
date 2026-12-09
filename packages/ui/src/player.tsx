import { Icon } from 'nsh-icon';
import { focusRingClass, tvFocusClass } from './foundation';
import { Select, Slider, Button, ThemeScope } from 'nsh-longbridge';
import { Lock, Play } from 'nsh-icon-lucide';
import { bindModalEscape } from './modal-dismiss';
import { RemoteFocusScope } from './remote-focus-scope';
import { safeFrameInsets } from './safe-frame';
import {
  Canvas,
  Image,
  Text,
  View,
  createMotion,
  context,
  effect,
  cleanup,
  reduceMotion,
  signal,
  token,
  windowSize,
  type JSX,
  type ViewRef,
} from 'nsh';
import { Sheet } from 'nsh/base';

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
  iconOnly?: boolean;
  /** Transparent resting fill for dismissive actions such as closing the player. */
  quiet?: boolean;
  /** Desktop transport uses the official icon-button hit area and a pointer tooltip. */
  transport?: boolean;
  disabled?: boolean;
  pending?: boolean;
  selected?: boolean;
  /** Bounded visible label; the accessible name stays `label`. */
  displayLabel?: string;
  /** A list trigger: the chevron trails the label instead of leading it. */
  dropdown?: boolean;
  onPress: () => void;
  buttonRef?: (ref: ViewRef) => void;
  testID?: string;
}) {
  const enabled = CinemaEnabled();
  return (
    <Button
      variant={props.quiet ? 'ghost' : 'secondary'}
      selected={props.selected}
      loading={props.pending}
      disabled={props.disabled || !enabled()}
      testID={props.testID}
      class={props.transport ? undefined : tvFocusClass('player')}
      ref={(node) => props.buttonRef?.(node)}
      onPress={props.onPress}
      style={
        props.transport && props.iconOnly
          ? { width: controlMetrics().height, paddingHorizontal: 0 }
          : undefined
      }
      tooltip={props.transport && props.iconOnly ? props.label : undefined}
      accessibilityLabel={props.label}
      iconEnd={props.dropdown ? 'chevron-down' : undefined}
    >
      <If when={props.icon && !props.dropdown}>
        <Icon icon={props.icon!} size={props.transport ? controlMetrics().iconSize : undefined} />
      </If>
      <If when={!props.iconOnly}>{props.displayLabel ?? props.label}</If>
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
      class="flex-row flex-wrap items-center"
      style={{ gap: space('xs') }}
    >
      <Each of={props.items} key={(item) => item.value}>
        {(item) => (
          <CinemaButton
            testID={
              props.itemTestID?.(item().value, props.value === item().value) ??
              (props.testID ? `${props.testID}-${item().value}` : undefined)
            }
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
      class={`flex-1 min-w-0 ${props.tv ? `group ${tvFocusClass('slider')}` : focusRingClass(4)}`}
      trackClass={props.tv ? 'group-focus:h-1.5 group-focus:bg-foreground' : undefined}
      thumbClass={props.tv ? 'group-focus:scale-150 group-focus:bg-foreground' : undefined}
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
  /** Align desktop transport menus inward, above their controls. */
  transport?: boolean;
}) {
  const enabled = CinemaEnabled();
  return (
    <Select
      accessibilityLabel={props.label}
      value={props.value}
      items={props.items}
      placement={props.transport ? 'top' : undefined}
      align={props.transport ? 'end' : undefined}
      cover={props.transport ? false : undefined}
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
  variant?: 'band' | 'overlay' | 'top-overlay';
}) {
  const top = () => props.variant === 'top-overlay';
  const overlay = () => props.variant === 'overlay' || top();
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
    if (visible) shown.set(true);
    void motion.opacity
      .timing(visible ? 1 : 0, { duration: reduceMotion() ? 0 : motionTokens.base })
      .then(() => {
        if (!visible && current === revision) shown.set(false);
      });
  });
  return (
    <CinemaEnabled.Provider value={() => props.visible !== false}>
      <View
        testID={top() ? 'cinema-controls-top' : 'cinema-controls'}
        style={{ opacity: motion.opacity }}
        accessibilityElementsHidden={props.visible === false}
        disabled={props.visible === false}
        class={
          !shown()
            ? 'hidden'
            : overlay()
              ? `absolute left-0 right-0 ${top() ? 'top-0' : 'bottom-0'}`
              : band()
                ? 'bg-cinema-control'
                : 'bg-cinema'
        }
      >
        <ThemeScope appearance="dark">
          <If when={overlay()}>
            <Canvas
              class="absolute inset-0"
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
              paddingTop: top() ? Math.max(space('sm'), safeFrameInsets().top) : space('md'),
              paddingBottom: top() ? space('lg') : Math.max(space('sm'), safeFrameInsets().bottom),
              paddingLeft: Math.max(space('md'), safeFrameInsets().left),
              paddingRight: Math.max(space('md'), safeFrameInsets().right),
              gap: space('xs'),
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
  variant?: 'title' | 'stage' | 'time' | 'preview';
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
        fontWeight:
          props.variant === 'stage' || props.variant === 'title'
            ? textWeight('section')
            : textWeight('meta'),
        color:
          props.appearance === 'page'
            ? token(props.variant === 'time' ? 'muted-foreground' : 'foreground')
            : token(props.variant === 'time' ? 'cinema-muted' : 'cinema-foreground'),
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
  desktop?: boolean;
  /** Accessible name of the dialog; it must match the heading the panel shows. */
  label: string;
  children?: JSX.Element;
}) {
  const cancel = () => props.onClose();
  bindModalEscape(() => props.open, cancel);
  return (
    <Sheet
      open={props.open}
      closeOnEscape={false}
      onCancel={cancel}
      side="right"
      onOpenChange={({ open }) => {
        if (!open) props.onClose();
      }}
      popupClass={props.cinema || props.desktop ? 'bg-cinema-control' : 'bg-popover'}
      popupStyle={{ width: Math.min(440, windowSize().width) }}
      backdropClass="bg-cinema/40"
    >
      <RemoteFocusScope cinema={props.cinema} />
      <ThemeScope
        appearance={props.cinema ? 'dark' : undefined}
        role="dialog"
        accessibilityLabel={props.label}
        class="flex-1"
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
      role="button"
      accessibilityLabel={props.label}
      disabled={props.disabled}
      focusable={!props.disabled}
      onPress={props.disabled ? undefined : props.onPress}
      class={`absolute inset-0 items-center justify-center ${focusRingClass(4, 'cinema-focus')}`}
    >
      <If when={props.showPlay && !props.disabled}>
        <View
          class="items-center justify-center rounded-full bg-cinema/70"
          style={{ width: space('3xl'), height: space('3xl') }}
          accessibilityElementsHidden
        >
          <Icon icon={Play} size={controlMetrics('lg').iconSize} class="text-cinema-foreground" />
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
      variant={props.desktop ? (props.selected ? 'default' : 'secondary') : 'outline'}
      class={props.desktop ? undefined : tvFocusClass('chip')}
      testID={props.testID}
      onPress={props.onPress}
      accessibilityLabel={props.label}
    >
      <If when={props.locked}>
        <Icon icon={Lock} />
      </If>
      {String(props.index)}
    </Button>
  );
}

export function CinemaSettingRow(props: { label: string; children?: JSX.Element }) {
  return (
    <View class="flex-row items-center" style={{ gap: space('md') }}>
      <View style={{ minWidth: EPISODE_SETTING_LABEL_WIDTH }}>
        <CinemaText variant="preview">{props.label}</CinemaText>
      </View>
      <View class="flex-1">{props.children}</View>
    </View>
  );
}

/** The page scrolls the rail with the picture, so its height follows the visible episodes. */
export function EpisodeRail(props: {
  children?: JSX.Element;
  width: number;
  inline?: boolean;
  cinema?: boolean;
}) {
  const cinema = () => props.cinema !== false;
  return (
    <View
      testID="player-episode-rail"
      class={
        props.inline
          ? 'shrink-0'
          : `shrink-0 overflow-hidden ${cinema() ? 'bg-cinema-control' : 'bg-card'}`
      }
      style={{
        width: props.width,
        borderRadius: props.inline ? 0 : radius('xl'),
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
  children?: JSX.Element;
}) {
  const failed = signal(false);
  effect(() => {
    void props.image;
    failed.set(false);
  });
  const showImage = () => !!props.image && !failed();
  return (
    <View
      class="relative overflow-hidden bg-cinema justify-center items-center"
      style={{ height: props.height, borderRadius: radius('xl') }}
    >
      <If when={showImage()}>
        <View
          accessibilityElementsHidden
          class="absolute inset-0"
          style={{
            opacity: 0.62,
            filter: 'blur(46px) saturate(1.2) brightness(0.42)',
            scale: 1.25,
          }}
        >
          <Image
            src={props.image!}
            onError={() => failed.set(true)}
            class="w-full h-full"
            style={{ objectFit: 'cover' }}
          />
        </View>
        <If when={props.posterVisible !== false}>
          <View
            class="h-full overflow-hidden"
            style={{ aspectRatio: '2/3', borderRadius: radius('sm') }}
          >
            <Image
              src={props.image!}
              onError={() => failed.set(true)}
              accessibilityLabel={`${props.imageTitle}封面`}
              class="w-full h-full"
              style={{ objectFit: 'cover' }}
            />
          </View>
        </If>
      </If>
      <View
        accessibilityElementsHidden
        class="absolute inset-0"
        style={{
          backgroundImage: `radial-gradient(ellipse at 50% 45%, transparent 40%, color-mix(in srgb, ${token('cinema')} 45%, transparent))`,
        }}
      />
      {props.children}
    </View>
  );
}
