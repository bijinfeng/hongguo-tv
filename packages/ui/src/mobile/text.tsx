import { type JSX, Text, type TextStyle, View } from 'nsh';
import { Icon } from 'nsh-icon';
import { ChevronRight } from 'nsh-icon-lucide';
import { Button } from 'nsh-ui';
import { textSize } from '../typography';
import { MOBILE_SERIF_FONT, mobileColor } from './foundation';

export type MobileTextRole =
  | 'brand'
  | 'display'
  | 'page'
  | 'section'
  | 'title'
  | 'body'
  | 'meta'
  | 'caption'
  | 'numeric'
  | 'metric';

export type MobileTextTone =
  | 'ink'
  | 'muted'
  | 'accent'
  | 'onAccent'
  | 'onMedia'
  | 'onMediaMuted'
  | 'mediaInk';

export type MobileTextWeight = 'regular' | 'medium' | 'semibold' | 'bold';

interface RoleSpec {
  size: () => number;
  ratio: number;
  weight: number;
  serif?: boolean;
}

const ROLE_SPEC: Record<MobileTextRole, RoleSpec> = {
  brand: { size: () => 22, ratio: 1.18, weight: 700, serif: true },
  display: { size: () => textSize('display'), ratio: 1.2, weight: 700, serif: true },
  page: { size: () => textSize('page'), ratio: 1.18, weight: 700, serif: true },
  section: { size: () => textSize('section'), ratio: 1.3, weight: 700 },
  title: { size: () => textSize('title'), ratio: 1.38, weight: 600 },
  body: { size: () => textSize('body'), ratio: 1.5, weight: 400 },
  meta: { size: () => textSize('meta'), ratio: 1.5, weight: 400 },
  caption: { size: () => textSize('caption'), ratio: 1.5, weight: 400 },
  numeric: { size: () => textSize('numeric'), ratio: 1.5, weight: 500 },
  metric: { size: () => 24, ratio: 1.2, weight: 700 },
};

const WEIGHT: Record<MobileTextWeight, number> = {
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
};

function toneColor(tone: MobileTextTone | undefined, role: MobileTextRole): string {
  switch (tone) {
    case 'muted':
      return mobileColor('muted-foreground');
    case 'accent':
      return mobileColor('accent-foreground');
    case 'onAccent':
      return mobileColor('primary-foreground');
    case 'onMedia':
      return mobileColor('cinema-foreground');
    case 'onMediaMuted':
      return mobileColor('mobile-on-media-muted');
    case 'mediaInk':
      return mobileColor('mobile-media-ink');
    case 'ink':
      return mobileColor('foreground');
    default:
      return role === 'meta' || role === 'caption'
        ? mobileColor('muted-foreground')
        : mobileColor('foreground');
  }
}

/**
 * Mobile type scale: serif display/page/brand headings, system sans for everything
 * else. Sizes read the mobile theme tokens; weights and line heights are paired here
 * so every text style sets both.
 */
export function mobileTextStyle(
  role: MobileTextRole = 'body',
  options: { tone?: MobileTextTone; weight?: MobileTextWeight } = {},
): TextStyle {
  const spec = ROLE_SPEC[role];
  const size = spec.size();
  return {
    fontSize: size,
    lineHeight: Math.round(size * spec.ratio),
    fontWeight: options.weight ? WEIGHT[options.weight] : spec.weight,
    color: toneColor(options.tone, role),
    ...(spec.serif ? { fontFamily: MOBILE_SERIF_FONT } : {}),
    ...(role === 'numeric'
      ? { fontVariant: ['tabular-nums'] as const as unknown as TextStyle['fontVariant'] }
      : {}),
  };
}

export interface MobileTextProps {
  role?: MobileTextRole;
  tone?: MobileTextTone;
  weight?: MobileTextWeight;
  lines?: number;
  align?: 'start' | 'center' | 'end';
  serif?: boolean;
  testID?: string;
  class?: string;
  children?: JSX.Element;
}

/** One shared mobile text role; callers own content and layout only. */
export function MobileText(props: MobileTextProps) {
  return (
    <Text
      testID={props.testID}
      class={props.class}
      style={{
        ...mobileTextStyle(props.role ?? 'body', {
          tone: props.tone,
          weight: props.weight,
        }),
        ...(props.serif ? { fontFamily: MOBILE_SERIF_FONT } : {}),
        ...(props.lines !== undefined ? { numberOfLines: props.lines } : {}),
        ...(props.align ? { textAlign: props.align } : {}),
      }}
    >
      {props.children}
    </Text>
  );
}

export type MobileTagTone = 'neutral' | 'accent' | 'onMedia';

/** A non-interactive category or status pill (24 high, 12-point label). */
export function MobileTag(props: { label: string; tone?: MobileTagTone; testID?: string }) {
  const tone = () => props.tone ?? 'neutral';
  const background = () =>
    tone() === 'accent'
      ? mobileColor('accent')
      : tone() === 'onMedia'
      ? mobileColor('mobile-media-overlay')
      : mobileColor('secondary');
  return (
    <Text
      testID={props.testID}
      style={{
        ...mobileTextStyle('caption', {
          tone: tone() === 'accent' ? 'accent' : tone() === 'onMedia' ? 'onMedia' : 'muted',
          weight: 'medium',
        }),
        minHeight: 24,
        lineHeight: 20,
        paddingVertical: 2,
        paddingHorizontal: 10,
        borderRadius: 9999,
        backgroundColor: background(),
        overflow: 'hidden',
      }}
    >
      {props.label}
    </Text>
  );
}

/** Section heading with an optional trailing link ("全部 ›"). */
export function MobileSectionHeading(props: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  actionTestID?: string;
  testID?: string;
}) {
  return (
    <View
      testID={props.testID}
      class='flex-row items-center justify-between'
      style={{ gap: 12 }}
    >
      <Text class='flex-1 min-w-0' style={mobileTextStyle('section')}>{props.title}</Text>
      <If when={props.actionLabel}>
        <Button
          variant='ghost'
          size='sm'
          class='shrink-0'
          style={{ paddingHorizontal: 8, gap: 2, height: 40 }}
          hitSlop={4}
          accessibilityLabel={props.actionLabel}
          testID={props.actionTestID}
          onPress={() => props.onAction?.()}
        >
          <Text style={mobileTextStyle('caption', { tone: 'muted', weight: 'medium' })}>
            {props.actionLabel}
          </Text>
          <Icon icon={ChevronRight} size={14} class='text-muted-foreground' />
        </Button>
      </If>
    </View>
  );
}
