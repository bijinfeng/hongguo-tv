import { platform, token } from 'nsh';
import { textWeight } from './typography';

/** Product input/density family, independent of the host operating system. */
export type ProductTarget = 'desktop' | 'tv';

/** The official size scale; pointer/touch density comes from NSH, not the product target. */
export type ControlSize = import('nsh-longbridge').Size;

// Longbridge reduces each side by this share of its spacing token when an icon slot is used.
const iconPaddingReduction = { xs: 0.5, sm: 0.5, md: 1, lg: 2 } as const;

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
  const fontSize = Number(token(`font-size-${size}`));
  const lineHeight = controlLineHeight(fontSize);
  const paddingHorizontal = token(`button-padding-x-${size}`);
  return {
    height,
    fontSize,
    lineHeight,
    paddingHorizontal,
    iconPaddingHorizontal: paddingHorizontal - token('spacing') * iconPaddingReduction[size],
    paddingVertical: Math.max(0, (height - lineHeight - token('border-width') * 2) / 2),
    gap: token('spacing') * (size === 'xs' || size === 'sm' ? 1 : 2),
    radius: token('button-radius'),
    iconSize: token(`icon-size-${size}`),
  };
};

const spaceTokens = {
  none: 'space-none',
  xxs: 'space-xxs',
  xs: 'space-xs',
  sm: 'space-sm',
  md: 'space-md',
  lg: 'space-lg',
  xl: 'space-xl',
  '2xl': 'space-2xl',
  '3xl': 'space-3xl',
} as const;

export type SpaceToken = keyof typeof spaceTokens;

/** One step of the spacing scale in the current theme. */
export const space = (name: SpaceToken) => token(spaceTokens[name]);

const radiusTokens = {
  sm: 'radius-sm',
  md: 'radius-md',
  lg: 'radius-lg',
  xl: 'radius-xl',
  full: 'badge-radius',
} as const;

export type RadiusToken = keyof typeof radiusTokens;

/** One step of the corner radius scale in the current theme. */
export const radius = (name: RadiusToken) => token(radiusTokens[name]);

/** Hairline border, always one point. */
export const border = 1;

/** Independent focus outline, two hairline units. */
export const focusRing = border * 2;

/**
 * Android TV's remote adapter owns one indicator in each native window. An explicit zero
 * outline also mutes NSH's fallback when modal keys reach its native key dispatcher.
 * Desktop and web controls own their CSS focus indicator.
 */
export function focusRingClass(offset?: 2 | 4, tone: 'ring' | 'cinema-focus' = 'ring') {
  if (platform.os === 'android') return 'focus-visible:outline-0';
  const width = 'focus-visible:outline-2 focus-visible:outline-' + tone;
  return offset === undefined ? width : `${width} focus-visible:outline-offset-${offset}`;
}

/** TV preview uses the same contrast and clearance as the Android remote indicator. */
export function tvFocusClass() {
  return platform.os === 'android'
    ? 'focus-visible:outline-0'
    : 'focus-visible:outline-3 focus-visible:outline-foreground focus-visible:outline-offset-2';
}

/** The two label weights the type scale defines. */
export const weight = {
  regular: () => textWeight('body'),
  strong: () => Number(token('font-weight-semibold')),
} as const;
