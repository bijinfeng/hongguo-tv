import { platform, token, type ViewStyle } from 'nsh';
import { Haptics } from 'nsh/mobile';

/**
 * Mobile-only tokens are not part of the desktop/TV token augmentation, so the mobile layer
 * reads them through names typed once here; every value still comes from the app theme.
 */
/** Selection haptic that is honest about the Web harness having no haptics. */
export function mobileHapticSelection() {
  if (platform.os === 'android' || platform.os === 'ios') Haptics.selection();
}

export function mobileColor(name: string): string {
  return token(name as never) as unknown as string;
}

export function mobileNumber(name: string): number {
  const value = token(name as never) as unknown as number | string;
  return typeof value === 'number' ? value : Number.parseFloat(String(value));
}

/** Which material a host can actually draw behind a floating surface. */
export type MobileGlassTier = 'system' | 'blur' | 'opaque';
/** The user's preferred bottom-navigation style; capability may still fall it back. */
export type MobileNavStyle = 'glass' | 'classic';
/** Cinema glass is always dark, whatever the page appearance is. */
export type MobileGlassTone = 'page' | 'cinema';

export const MOBILE_PILL = 9999;

/** The confirmed V1 mobile geometry (see the design canvas' design-system row). */
export const MOBILE_RADIUS = {
  poster: 14,
  posterWide: 18,
  card: 18,
  cardLarge: 24,
  sheet: 30,
  field: 14,
  episode: 11,
  iconTile: 12,
  posterThumb: 10,
  brand: 11,
  control: 16,
} as const;

/** Icon sizes in points; Lucide glyphs read best at these sizes on a phone. */
export const MOBILE_ICON = {
  sm: 15,
  md: 18,
  lg: 20,
  xl: 22,
  xxl: 24,
} as const;

/** Bottom navigation geometry: compact 52 high, 18 side, 20 bottom, max 388 wide. */
export const MOBILE_NAV = {
  side: 18,
  bottom: 20,
  padding: 6,
  gap: 0,
  icon: 19,
} as const;

export const MOBILE_GLASS_BACKDROP = 'blur(24px) saturate(1.6)';
export const MOBILE_PLAYER_GLASS_BACKDROP = 'blur(24px) saturate(1.75)';
export const MOBILE_SERIF_FONT =
  '"Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", "SimSun", Georgia, "Times New Roman", serif';

/**
 * Material tiers follow the host's real backdrop capability, never a feature flag:
 * Android 13+ / iOS 26+ draw the system glass material with a blur fallback;
 * Android 12 and the Web harness use the blur + tint fallback; Android 8-11 and
 * hosts without backdrop blur stay opaque. Pure so tests and host adapters agree.
 */
export function glassTierFor(os: string, version: string): MobileGlassTier {
  if (os === 'android') {
    const api = Number.parseInt(version, 10);
    if (!Number.isFinite(api)) return 'opaque';
    if (api >= 33) return 'system';
    if (api >= 31) return 'blur';
    return 'opaque';
  }
  if (os === 'ios' || os === 'macos') {
    const major = Number.parseInt(version, 10);
    if (!Number.isFinite(major)) return os === 'ios' ? 'blur' : 'opaque';
    return major >= 26 ? 'system' : 'blur';
  }
  if (os === 'web') return 'blur';
  return 'opaque';
}

export function mobileGlassTier(): MobileGlassTier {
  return glassTierFor(platform.os, platform.version);
}

/** Classic always stays opaque; a glass request degrades when the host has no blur. */
export function effectiveNavStyle(
  style: MobileNavStyle = 'glass',
  tier: MobileGlassTier = mobileGlassTier(),
): MobileNavStyle {
  return style === 'classic' || tier === 'opaque' ? 'classic' : 'glass';
}

/**
 * The one floating-glass material. Only floating chrome uses it (bottom navigation,
 * player control layers, sheets, the speed card, the collapsed detail header and toasts);
 * content cards and rows stay on `mobileCardStyle`.
 *
 * Official guidance: Android 13+ / iOS 26+ / macOS 26+ draw the platform glass material
 * (`glassEffect` + `glassTintColor`); leave the fill transparent and do not paint gradients,
 * solid borders or heavy shadows over it. Web and older hosts use the blur fallback with a
 * neutral translucent tint, hairline and single soft shadow.
 */
export function mobileGlassStyle(
  options: {
    tone?: MobileGlassTone;
    tier?: MobileGlassTier;
    radius?: number;
    classic?: boolean;
    interactive?: boolean;
  } = {},
): ViewStyle {
  const tone = options.tone ?? 'page';
  const tier = options.tier ?? mobileGlassTier();
  const radius = options.radius ?? MOBILE_RADIUS.cardLarge;
  const cinema = tone === 'cinema';
  const borderCurve = radius >= MOBILE_PILL ? 'circular' as const : 'continuous' as const;
  if (options.classic || tier === 'opaque') {
    return {
      borderRadius: radius,
      borderCurve,
      backgroundColor: cinema ? mobileColor('cinema-control') : mobileColor('card'),
      borderWidth: 1,
      borderColor: cinema ? mobileColor('cinema-active') : mobileColor('border'),
      boxShadow: cinema
        ? [{ x: 0, y: 14, blur: 34, color: mobileColor('mobile-player-glass-shadow') }]
        : [
          { x: 0, y: 12, blur: 26, spread: -12, color: mobileColor('mobile-card-shadow') },
          { x: 0, y: 1, blur: 2, color: mobileColor('mobile-card-shadow-soft') },
        ],
    };
  }
  const shadow = mobileColor(cinema ? 'mobile-player-glass-shadow' : 'mobile-glass-shadow');
  if (tier === 'system') {
    return {
      borderRadius: radius,
      borderCurve,
      backgroundColor: 'transparent',
      glassEffect: options.interactive ? 'regular interactive' : 'regular',
      glassTintColor: mobileColor(
        cinema ? 'mobile-player-glass-tint-color' : 'mobile-glass-tint-color',
      ),
      backdropFilter: cinema ? MOBILE_PLAYER_GLASS_BACKDROP : MOBILE_GLASS_BACKDROP,
      boxShadow: [{ x: 0, y: 12, blur: 30, spread: -16, color: shadow }],
    };
  }
  const tint = mobileColor(cinema ? 'mobile-player-glass-tint' : 'mobile-glass-tint');
  const border = mobileColor(cinema ? 'mobile-player-glass-border' : 'mobile-glass-border');
  const rim = mobileColor(cinema ? 'mobile-player-glass-rim' : 'mobile-glass-rim');
  const soft = mobileColor(
    cinema ? 'mobile-player-glass-shadow-soft' : 'mobile-glass-shadow-soft',
  );
  return {
    borderRadius: radius,
    borderCurve,
    backgroundColor: tint,
    backdropFilter: cinema ? MOBILE_PLAYER_GLASS_BACKDROP : MOBILE_GLASS_BACKDROP,
    borderWidth: 1,
    borderColor: border,
    boxShadow: [
      { x: 0, y: 14, blur: 34, spread: -14, color: shadow },
      { x: 0, y: 2, blur: 8, color: soft },
      { x: 0, y: 1, blur: 0, inset: true, color: rim },
    ],
  };
}

/** Opaque content surface: cards, list groups and settings panels never use glass. */
export function mobileCardStyle(options: { radius?: number } = {}): ViewStyle {
  return {
    borderRadius: options.radius ?? MOBILE_RADIUS.card,
    backgroundColor: mobileColor('card'),
    borderWidth: 1,
    borderColor: mobileColor('divider-subtle'),
    boxShadow: [
      { x: 0, y: 8, blur: 22, spread: -14, color: mobileColor('mobile-card-shadow') },
      { x: 0, y: 1, blur: 2, color: mobileColor('mobile-card-shadow-soft') },
    ],
  };
}

/** A pill-shaped floating chip over media (kicker, count, hold banner). */
export function mobileMediaChipStyle(): ViewStyle {
  const tier = mobileGlassTier();
  if (tier === 'system') {
    return {
      borderRadius: MOBILE_PILL,
      borderCurve: 'circular',
      backgroundColor: 'transparent',
      glassEffect: 'regular',
      glassTintColor: mobileColor('mobile-glass-tint-color'),
      backdropFilter: 'blur(16px) saturate(1.6)',
    };
  }
  const opaque = tier === 'opaque';
  return {
    borderRadius: MOBILE_PILL,
    borderCurve: 'circular',
    borderWidth: 1,
    borderColor: mobileColor(opaque ? 'cinema-active' : 'mobile-glass-border'),
    backgroundColor: mobileColor(opaque ? 'cinema-control' : 'mobile-glass-tint'),
    ...(opaque ? {} : { backdropFilter: 'blur(16px) saturate(1.6)' }),
  };
}
