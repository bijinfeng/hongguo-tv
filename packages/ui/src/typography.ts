import { token } from 'nsh';

const typeTokens = {
  display: {
    fontWeight: 500,
    lineHeight: 1.2,
    letterSpacingEm: -0.01,
  },
  page: {
    fontWeight: 600,
    lineHeight: 1.3333333333333333,
  },
  section: {
    fontWeight: 600,
    lineHeight: 1.4,
  },
  title: {
    fontWeight: 600,
    lineHeight: 1.5555555555555556,
  },
  'content-title': {
    fontWeight: 600,
    lineHeight: 1.5555555555555556,
  },
  body: {
    fontWeight: 400,
    lineHeight: 1.5,
  },
  meta: {
    fontWeight: 400,
    lineHeight: 1.4285714285714286,
  },
  caption: {
    fontWeight: 400,
    lineHeight: 1.3333333333333333,
  },
  numeric: {
    fontWeight: 400,
    lineHeight: 1.4285714285714286,
    fontFeature: '"tnum" 1',
  },
} as const;

export type TextRole = keyof typeof typeTokens;

type TypeRatios = { fontWeight: number; lineHeight: number; letterSpacingEm?: number };

const ratios: Record<TextRole, TypeRatios> = typeTokens;

const textTokens = {
  display: 'text-display',
  page: 'text-page',
  section: 'text-section',
  title: 'text-title',
  'content-title': 'text-content-title',
  body: 'text-body',
  meta: 'text-meta',
  caption: 'text-caption',
  numeric: 'text-numeric',
} as const;

/** Font size for one text role in the current theme. */
export const textSize = (role: TextRole = 'body'): number => token(textTokens[role]);

/** Line height for one text role, derived from its size and ratio. */
export const textLineHeight = (role: TextRole = 'body'): number =>
  textSize(role) * ratios[role].lineHeight;

/** Line-height ratio for one text role, for control text sized from `controlMetrics`. */
export const textLineHeightRatio = (role: TextRole = 'body'): number => ratios[role].lineHeight;

/** Font weight for one text role. */
export const textWeight = (role: TextRole = 'body'): number => ratios[role].fontWeight;

/** Letter spacing for one text role, in points. */
export const textLetterSpacing = (role: TextRole = 'body'): number | undefined => {
  const ratio = ratios[role].letterSpacingEm;
  return ratio === undefined ? undefined : textSize(role) * ratio;
};
