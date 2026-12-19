import { context, platform, reduceMotion, token } from 'nsh';
import { textWeight } from './typography';

/** Product input/density family, independent of the host operating system. */
export type ProductTarget = 'desktop' | 'tv';

export const UiTarget = context<() => ProductTarget>(() =>
  platform.os === 'android' ? 'tv' : 'desktop'
);

/** The official size scale; pointer/touch density comes from NSH, not the product target. */
export type ControlSize = import('nsh-longbridge').Size;

// Longbridge reduces each side by this share of its spacing token when an icon slot is used.
const iconPaddingReduction = { xs: 0.5, sm: 0.5, md: 1, lg: 2 } as const;
const controlTextInset = { xs: 2, sm: 1, md: 0, lg: 0 } as const;
const buttonPaddingSteps = { xs: 2, sm: 3, md: 4, lg: 6 } as const;
const controlGapSteps = { xs: 1, sm: 1, md: 2, lg: 2 } as const;

/** Hairline border, always one point. */
export const border = 1;

/** Content fade for a scroll edge without a separator; one short value across the app. */
export const scrollFade = 12;

/** Legibility material for translucent controls over playing media. */
export const cinemaBackdropFilter = 'blur(20px)';

/** Official Tailwind line-height pairing, also used by product content that embeds control text. */
export const controlLineHeight = (fontSize: number) =>
  fontSize <= 18
    ? Math.max(fontSize, 2 * fontSize - 8)
    : fontSize <= 24
    ? Math.round(fontSize / 3) * 4
    : Math.round(fontSize * 1.2);

/** Metrics for app-owned combinations; the official component remains the drawing owner. */
export const controlMetrics = (
  size: ControlSize = 'md',
  input: 'pointer' | 'touch' = platform.desktop ? 'pointer' : 'touch',
) => {
  const height = token(`control-height-${input === 'pointer' ? '' : 'touch-'}${size}`);
  const fontSize = token('text-control') - controlTextInset[size];
  const lineHeight = controlLineHeight(fontSize);
  const spacing = token('spacing');
  const paddingHorizontal = spacing * buttonPaddingSteps[size];
  return {
    height,
    fontSize,
    lineHeight,
    paddingHorizontal,
    iconPaddingHorizontal: paddingHorizontal - spacing * iconPaddingReduction[size],
    paddingVertical: Math.max(0, (height - lineHeight - border * 2) / 2),
    gap: spacing * controlGapSteps[size],
    radius: radius('md'),
    iconSize: token(`icon-size-${size}`),
  };
};

const spaceSteps = {
  none: 0,
  xxs: 1,
  xs: 2,
  sm: 3,
  md: 4,
  lg: 6,
  xl: 8,
  '2xl': 10,
  '3xl': 12,
} as const;

export type SpaceToken = keyof typeof spaceSteps;

/** One step of the spacing scale in the current theme. */
export const space = (name: SpaceToken) => token('spacing') * spaceSteps[name];

const tvSpacingSteps = {
  page: 'lg',
  section: 'xl',
  heading: 'md',
  control: 'sm',
  content: 'xs',
} as const;

export type TvSpacingRole = keyof typeof tvSpacingSteps;

export const tvSpace = (role: TvSpacingRole) => space(tvSpacingSteps[role]);

const radiusOffsets = {
  sm: -4,
  md: -2,
  lg: 0,
  xl: 4,
} as const;

export type RadiusToken = keyof typeof radiusOffsets | 'full';

/** One step of the corner radius scale in the current theme. */
export const radius = (name: RadiusToken) =>
  name === 'full' ? 9999 : Math.max(0, token('radius') + radiusOffsets[name]);

/** Independent focus outline, two hairline units. */
export const focusRing = border * 2;

/**
 * Reading regions retain a quiet native indicator. Interactive TV controls own their visuals.
 */
export function focusRingClass(offset?: 2 | 4, tone: 'ring' | 'cinema-focus' = 'ring') {
  if (platform.os === 'android') return 'focus-visible:outline-0';
  const width = 'focus-visible:outline-2 focus-visible:outline-' + tone;
  return offset === undefined ? width : `${width} focus-visible:outline-offset-${offset}`;
}

/** TV focus roles: the component that owns the state chooses its own visual language. */
export type TvFocusRole =
  | 'action'
  | 'primary'
  | 'secondary'
  | 'icon'
  | 'chip'
  | 'row'
  | 'back'
  | 'key'
  | 'player'
  | 'avatar'
  | 'slider'
  | 'input';

const TV_FOCUS_RESET = 'focus:outline-0 focus:ring-0 focus-visible:outline-0 focus-visible:ring-0';

const TV_FOCUS_FILL =
  `group/tv-focus ${TV_FOCUS_RESET} focus:bg-foreground focus:text-background focus:border-foreground focus-visible:border-foreground active:opacity-85`;

const TV_FOCUS_CLASSES: Record<TvFocusRole, string> = {
  action: TV_FOCUS_FILL,
  primary: `${TV_FOCUS_FILL} focus:ring-2 focus:ring-background focus:ring-inset`,
  secondary: TV_FOCUS_FILL,
  icon: TV_FOCUS_FILL,
  chip: TV_FOCUS_FILL,
  row: TV_FOCUS_FILL,
  back: TV_FOCUS_FILL,
  key: TV_FOCUS_FILL,
  player: TV_FOCUS_FILL,
  avatar: TV_FOCUS_FILL,
  slider: TV_FOCUS_RESET,
  input:
    `${TV_FOCUS_RESET} focus:outline-2 focus:outline-foreground focus:outline-offset-0 focus:border-foreground focus-visible:outline-2 focus-visible:outline-foreground focus-visible:outline-offset-0 invalid:border-destructive invalid:focus:border-destructive invalid:focus:outline-destructive`,
};

/**
 * TV focus visuals: the component changes itself instead of drawing a detached ring.
 * Android remote focus sets `focus:` (not `focus-visible` when the D-pad adapter moves it);
 * the Web TV preview uses the same classes so both hosts show one language.
 */
export function tvFocusClass(role: TvFocusRole = 'action') {
  return `${TV_FOCUS_CLASSES[role]} ${
    role === 'row' || role === 'input' || role === 'slider' || reduceMotion()
      ? ''
      : 'focus:scale-[1.04] transition-transform duration-100'
  }`;
}

export function focusClass(role: TvFocusRole = 'action') {
  return UiTarget()() === 'tv' ? tvFocusClass(role) : '';
}

export function focusTextClass() {
  return UiTarget()() === 'tv' ? 'group-focus/tv-focus:text-background' : '';
}

/** The two label weights the type scale defines. */
export const weight = {
  regular: () => textWeight('body'),
  strong: () => 600,
} as const;
