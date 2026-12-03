// Generated from DESIGN.md by tooling/src/design-tokens.mjs. Do not edit; run pnpm design:codegen.
// Official controls own their typography; these are the app content roles.

export const typeTokens = {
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
