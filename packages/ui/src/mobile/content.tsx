import { Icon } from 'nsh-icon';
import { ChevronDown, ChevronRight, Heart, ImageOff, Play } from 'nsh-icon-lucide';
import {
  Image,
  type ImageAsset,
  type JSX,
  linkedSignal,
  reduceMotion,
  Text,
  View,
  type ViewStyle,
} from 'nsh';
import { CardRoot } from '../card-controls';
import {
  MOBILE_ICON,
  MOBILE_PILL,
  MOBILE_RADIUS,
  mobileCardStyle,
  mobileColor,
} from './foundation';
import { MobileButton, MobileTextButton } from './button';
import { MobileProgressBar } from './controls';
import { MobileText, mobileTextStyle } from './text';

/** Cover image with an honest failure fallback; radius and aspect stay caller-owned. */
export function MobileCover(props: {
  src?: string;
  title: string;
  radius?: number;
  aspectRatio?: number;
  testID?: string;
  class?: string;
  style?: ViewStyle;
  /** Dark media fallback for text laid over the cover (hero). */
  fallbackTone?: 'default' | 'media';
}) {
  const failed = linkedSignal(() => {
    void props.src;
    return false;
  });
  return (
    <View
      testID={props.testID}
      accessibilityElementsHidden
      class={`relative w-full overflow-hidden ${props.class ?? ''}`}
      style={[
        {
          aspectRatio: props.aspectRatio ?? 0.7,
          borderRadius: props.radius ?? MOBILE_RADIUS.poster,
          backgroundColor: props.fallbackTone === 'media'
            ? mobileColor('cinema-control')
            : mobileColor('secondary'),
          ...(props.fallbackTone === 'media'
            ? {
              backgroundImage: `linear-gradient(145deg, ${mobileColor('cinema-control')} 0%, ${
                mobileColor('cinema')
              } 100%)`,
            }
            : {}),
          alignItems: 'center',
          justifyContent: 'center',
        },
        props.style,
      ]}
    >
      <If
        when={!!props.src && !failed()}
        else={
          <Icon
            icon={ImageOff}
            size={MOBILE_ICON.lg}
            class={props.fallbackTone === 'media' ? 'text-cinema-muted' : 'text-muted-foreground'}
          />
        }
      >
        <Image
          src={props.src!}
          fadeDuration={reduceMotion() ? 0 : 100}
          onError={() => failed.set(true)}
          class='absolute'
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: 'center 28%',
          }}
        />
      </If>
    </View>
  );
}

/** Poster card: three-column grid by default, two-column wide variant in Discover. */
export function MobilePosterCard(props: {
  title: string;
  cover?: string;
  caption?: string;
  density?: 'grid' | 'wide';
  /** Five-column landscape grid: tighter titles, poster radius. */
  compact?: boolean;
  favorite?: boolean;
  /** Fixed column width in the caller's grid; defaults to filling the parent. */
  width?: number | `${number}%`;
  onPress: () => void;
  testID: string;
  accessibilityLabel?: string;
}) {
  const wide = () => props.density === 'wide';
  const compact = () => props.compact === true;
  const posterRadius = () =>
    compact() ? MOBILE_RADIUS.poster : wide() ? MOBILE_RADIUS.posterWide : MOBILE_RADIUS.poster;
  return (
    <CardRoot
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel ?? props.title}
      accessibilityDescription={props.caption}
      onPress={props.onPress}
      class='min-w-0 active:opacity-90'
      style={{ width: props.width ?? '100%' }}
    >
      <View class='w-full' style={{ gap: compact() ? 6 : wide() ? 10 : 8 }}>
        <View class='relative w-full'>
          <MobileCover
            src={props.cover}
            title={props.title}
            radius={posterRadius()}
            aspectRatio={wide() || compact() ? 0.74 : 0.7}
            style={{
              boxShadow: [{
                x: 0,
                y: 8,
                blur: 18,
                spread: -12,
                color: mobileColor('mobile-card-shadow'),
              }],
            }}
          />
          <If when={props.favorite}>
            <View
              class='absolute items-center justify-center'
              style={{
                top: 8,
                right: 8,
                width: 28,
                height: 28,
                borderRadius: MOBILE_PILL,
                backgroundColor: mobileColor('mobile-media-overlay'),
              }}
            >
              <Icon icon={Heart} size={15} class='text-cinema-foreground' />
            </View>
          </If>
        </View>
        <View style={{ gap: 2 }}>
          <MobileText role={wide() && !compact() ? 'body' : 'meta'} weight='semibold' lines={2}>
            {props.title}
          </MobileText>
          <If when={!!props.caption}>
            <MobileText role='caption' tone='muted' lines={1}>{props.caption}</MobileText>
          </If>
        </View>
      </View>
    </CardRoot>
  );
}

/** Horizontal continue-watching card with its progress rail. */
export function MobileContinueCard(props: {
  title: string;
  cover?: string;
  meta: string;
  progress: number;
  /** Landscape rail card: fills its column at 66 points high. */
  compact?: boolean;
  onPress: () => void;
  testID: string;
  accessibilityLabel?: string;
}) {
  const compact = () => props.compact === true;
  return (
    <CardRoot
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel ?? props.title}
      accessibilityDescription={props.meta}
      onPress={props.onPress}
      class='active:opacity-90'
      style={[
        mobileCardStyle({ radius: compact() ? 16 : MOBILE_RADIUS.card }),
        compact() ? { width: '100%', height: 66 } : { width: 268 },
      ]}
    >
      <View
        class='w-full flex-row items-center'
        style={{ gap: compact() ? 10 : 12, padding: compact() ? 7 : 12 }}
      >
        <View
          class='shrink-0 overflow-hidden'
          style={{
            width: compact() ? 38 : 62,
            height: compact() ? 52 : 84,
            borderRadius: compact() ? 8 : MOBILE_RADIUS.posterThumb,
          }}
        >
          <MobileCover
            src={props.cover}
            title={props.title}
            radius={compact() ? 8 : MOBILE_RADIUS.posterThumb}
            aspectRatio={compact() ? 38 / 52 : 62 / 84}
          />
        </View>
        <View
          class='flex-1 min-w-0'
          style={{ gap: compact() ? 3 : 4, paddingVertical: compact() ? 0 : 2 }}
        >
          <MobileText
            role={compact() ? 'meta' : 'body'}
            weight='semibold'
            lines={1}
          >
            {props.title}
          </MobileText>
          <MobileText role='caption' tone='muted' lines={1}>{props.meta}</MobileText>
          <View style={{ marginTop: compact() ? 3 : 6 }}>
            <MobileProgressBar
              value={props.progress}
              accessibilityLabel={props.meta}
              testID={`${props.testID}-progress`}
            />
          </View>
        </View>
      </View>
    </CardRoot>
  );
}

/**
 * A record/result row: optional cover thumbnail or leading element, title, meta, optional
 * progress rail, and either a caller-supplied trailing element or the forward chevron.
 * The whole row is pressable when `onPress` is given; interactive trailing controls should
 * be composed by the page instead of nested inside a pressable row.
 */
export function MobileListRow(props: {
  title: string;
  meta?: string;
  cover?: string;
  leading?: JSX.Element;
  trailing?: JSX.Element;
  trailingIcon?: string;
  hideChevron?: boolean;
  progress?: number;
  divided?: boolean;
  onPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const content = (includeTrailing: boolean) => (
    <View
      class='w-full flex-row items-center'
      style={{
        gap: 12,
        padding: 14,
        borderTopWidth: includeTrailing && props.divided ? 1 : 0,
        borderColor: mobileColor('divider-subtle'),
      }}
    >
      <If when={!!props.cover}>
        <View
          class='shrink-0 overflow-hidden'
          style={{ width: 58, height: 80, borderRadius: MOBILE_RADIUS.posterThumb }}
        >
          <MobileCover
            src={props.cover}
            title={props.title}
            radius={MOBILE_RADIUS.posterThumb}
            aspectRatio={58 / 80}
          />
        </View>
      </If>
      <If when={!!props.leading}>{props.leading}</If>
      <View class='flex-1 min-w-0' style={{ gap: 3 }}>
        <MobileText role='body' weight='semibold' lines={1}>{props.title}</MobileText>
        <If when={!!props.meta}>
          <MobileText role='caption' tone='muted'>{props.meta}</MobileText>
        </If>
        <If when={props.progress !== undefined}>
          <View style={{ marginTop: 4 }}>
            <MobileProgressBar value={props.progress ?? 0} accessibilityLabel={props.meta} />
          </View>
        </If>
      </View>
      <If when={includeTrailing && !!props.trailing}>{props.trailing}</If>
      <If when={!props.trailing && props.onPress && !props.hideChevron}>
        <Icon
          icon={props.trailingIcon ?? ChevronRight}
          size={MOBILE_ICON.md}
          class='text-muted-foreground'
        />
      </If>
    </View>
  );
  if (!props.onPress) {
    return <View testID={props.testID}>{content(true)}</View>;
  }
  if (props.trailing) {
    // The row action and the trailing control are siblings, never nested presses.
    return (
      <View
        class='w-full flex-row items-center'
        style={{
          borderTopWidth: props.divided ? 1 : 0,
          borderColor: mobileColor('divider-subtle'),
        }}
      >
        <CardRoot
          testID={props.testID}
          accessibilityLabel={props.accessibilityLabel ?? props.title}
          accessibilityDescription={props.meta}
          onPress={props.onPress}
          class='flex-1 min-w-0 active:opacity-90'
        >
          {content(false)}
        </CardRoot>
        <View style={{ paddingRight: 10 }}>{props.trailing}</View>
      </View>
    );
  }
  return (
    <CardRoot
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel ?? props.title}
      accessibilityDescription={props.meta}
      onPress={props.onPress}
      class='w-full active:opacity-90'
    >
      {content(true)}
    </CardRoot>
  );
}

/** A media record row with a separate trailing action (follow/unfollow, reserve/cancel, mark read). */
export function MobileCoverRow(props: {
  title: string;
  meta?: string;
  cover?: string;
  onPress?: () => void;
  trailing?: JSX.Element;
  divided?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const body = (
    <View class='flex-1 min-w-0 flex-row items-center' style={{ gap: 12 }}>
      <If when={!!props.cover}>
        <View
          class='shrink-0 overflow-hidden'
          style={{ width: 58, height: 80, borderRadius: MOBILE_RADIUS.posterThumb }}
        >
          <MobileCover
            src={props.cover}
            title={props.title}
            radius={MOBILE_RADIUS.posterThumb}
            aspectRatio={58 / 80}
          />
        </View>
      </If>
      <View class='flex-1 min-w-0' style={{ gap: 3 }}>
        <MobileText role='body' weight='semibold' lines={2}>{props.title}</MobileText>
        <If when={!!props.meta}>
          <MobileText role='caption' tone='muted' lines={2}>{props.meta}</MobileText>
        </If>
      </View>
    </View>
  );
  return (
    <View
      testID={props.testID}
      class='w-full flex-row items-center'
      style={{
        gap: 12,
        padding: 14,
        borderTopWidth: props.divided ? 1 : 0,
        borderColor: mobileColor('divider-subtle'),
      }}
    >
      <If
        when={!!props.onPress}
        else={<View class='flex-1 min-w-0'>{body}</View>}
      >
        <CardRoot
          accessibilityLabel={props.accessibilityLabel ?? props.title}
          accessibilityDescription={props.meta}
          onPress={() => props.onPress?.()}
          class='flex-1 min-w-0 active:opacity-90'
        >
          {body}
        </CardRoot>
      </If>
      {props.trailing}
    </View>
  );
}

/** A compact filter entry with one quiet surface and a trailing disclosure chevron. */
export function MobileFilterCard(props: {
  icon: string;
  title: string;
  subtitle?: string;
  action?: string;
  onPress: () => void;
  testID?: string;
  accessibilityLabel?: string;
}) {
  return (
    <CardRoot
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel ?? props.title}
      accessibilityDescription={props.subtitle}
      onPress={props.onPress}
      class='w-full active:opacity-85'
      style={mobileCardStyle({ radius: MOBILE_RADIUS.field })}
    >
      <View
        class='w-full flex-row items-center'
        style={{ gap: 10, minHeight: 48, paddingHorizontal: 14, paddingVertical: 10 }}
      >
        <Icon icon={props.icon} size={MOBILE_ICON.md} class='text-muted-foreground' />
        <View class='flex-1 min-w-0' style={{ gap: 1 }}>
          <MobileText role='body' weight='semibold'>{props.title}</MobileText>
          <If when={!!props.subtitle}>
            <MobileText role='caption' tone='muted'>{props.subtitle}</MobileText>
          </If>
        </View>
        <View class='flex-row items-center' style={{ gap: 2 }}>
          <If when={!!props.action}>
            <MobileText role='meta' weight='semibold' tone='accent'>{props.action}</MobileText>
          </If>
          <Icon
            icon={ChevronDown}
            size={16}
            class={props.action ? 'text-accent-foreground' : 'text-muted-foreground'}
          />
        </View>
      </View>
    </CardRoot>
  );
}

/** Compact landscape filter trigger: summary inline with a separate clear action. */
export function MobileFilterBar(props: {
  icon: string;
  title: string;
  summary?: string;
  clearLabel?: string;
  onClear?: () => void;
  clearTestID?: string;
  summaryTestID?: string;
  onPress: () => void;
  testID?: string;
  accessibilityLabel?: string;
}) {
  return (
    <View
      class='w-full flex-row items-center'
      style={[
        mobileCardStyle({ radius: 14 }),
        { paddingRight: props.clearLabel ? 4 : 8 },
      ]}
    >
      <CardRoot
        testID={props.testID}
        accessibilityLabel={props.accessibilityLabel ?? props.title}
        accessibilityDescription={props.summary}
        onPress={props.onPress}
        class='flex-1 min-w-0 active:opacity-85'
      >
        <View
          class='w-full flex-row items-center'
          style={{ gap: 9, paddingLeft: 10, paddingRight: 4, paddingVertical: 6, minHeight: 44 }}
        >
          <View
            class='shrink-0 items-center justify-center'
            style={{
              width: 30,
              height: 30,
              borderRadius: 9,
              backgroundColor: mobileColor('secondary'),
            }}
          >
            <Icon icon={props.icon} size={16} class='text-accent-foreground' />
          </View>
          <MobileText role='meta' weight='semibold'>{props.title}</MobileText>
          <If when={!!props.summary}>
            <MobileText
              testID={props.summaryTestID}
              role='caption'
              tone='muted'
              lines={1}
              class='flex-1 min-w-0'
            >
              {props.summary ?? ''}
            </MobileText>
          </If>
          <Icon icon={ChevronRight} size={17} class='text-muted-foreground' />
        </View>
      </CardRoot>
      <If when={!!props.clearLabel && !!props.onClear}>
        <MobileTextButton
          label={props.clearLabel ?? ''}
          onPress={() => props.onClear?.()}
          testID={props.clearTestID}
        />
      </If>
    </View>
  );
}

/** Mine/Settings destination row: tinted icon tile, title + subtitle, optional value, chevron. */
export function MobileMenuRow(props: {
  icon: string;
  title: string;
  subtitle?: string;
  value?: string;
  divided?: boolean;
  /** Landscape rail list: 48-point rows with a 30-point icon tile. */
  compact?: boolean;
  onPress: () => void;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const compact = () => props.compact === true;
  return (
    <CardRoot
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel ?? props.title}
      accessibilityDescription={props.subtitle}
      onPress={props.onPress}
      class='w-full active:opacity-85'
    >
      <View
        class='w-full flex-row items-center'
        style={{
          gap: compact() ? 10 : 10,
          paddingHorizontal: compact() ? 12 : 12,
          paddingVertical: compact() ? 6 : 9,
          minHeight: compact() ? 48 : 54,
          borderTopWidth: props.divided ? 1 : 0,
          borderColor: mobileColor('divider-subtle'),
        }}
      >
        <View
          class='shrink-0 items-center justify-center'
          style={{
            width: compact() ? 30 : 32,
            height: compact() ? 30 : 32,
            borderRadius: compact() ? 10 : 11,
            backgroundColor: mobileColor('accent'),
          }}
        >
          <Icon
            icon={props.icon}
            size={compact() ? 16 : 17}
            class='text-accent-foreground'
          />
        </View>
        <View class='flex-1 min-w-0' style={{ gap: 1 }}>
          <MobileText role='body' weight='semibold'>{props.title}</MobileText>
          <If when={!!props.subtitle}>
            <MobileText role='caption' tone='muted'>{props.subtitle}</MobileText>
          </If>
        </View>
        <If when={props.value !== undefined}>
          <MobileText role='meta' tone='muted'>{props.value}</MobileText>
        </If>
        <Icon icon={ChevronRight} size={MOBILE_ICON.md} class='text-muted-foreground' />
      </View>
    </CardRoot>
  );
}

/** A quiet count tile on Mine: icon + label over a numeric value. */
export function MobileStatTile(props: {
  icon: string;
  label: string;
  value: string;
  unit?: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <CardRoot
      testID={props.testID}
      accessibilityLabel={`${props.label} ${props.value}${props.unit ? ` ${props.unit}` : ''}`}
      onPress={props.onPress}
      class='flex-1 min-w-0 active:opacity-90'
      style={mobileCardStyle({ radius: MOBILE_RADIUS.card })}
    >
      <View style={{ paddingHorizontal: 14, paddingVertical: 11, gap: 5 }}>
        <View class='flex-row items-center' style={{ gap: 6 }}>
          <Icon icon={props.icon} size={15} class='text-muted-foreground' />
          <MobileText role='caption' tone='muted' lines={2} class='flex-1 min-w-0'>
            {props.label}
          </MobileText>
        </View>
        <View class='flex-row items-baseline' style={{ gap: 3 }}>
          <MobileText role='metric' weight='bold'>{props.value}</MobileText>
          <If when={!!props.unit}>
            <MobileText role='caption' tone='muted'>{props.unit ?? ''}</MobileText>
          </If>
        </View>
      </View>
    </CardRoot>
  );
}

/** Mine's account card: opaque neutral surface, accent avatar, title + subtitle and chevron. */
export function MobileAccountCard(props: {
  avatar: string;
  icon?: string;
  title: string;
  subtitle: string;
  disabled?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  testID?: string;
}) {
  return (
    <CardRoot
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel ?? props.title}
      accessibilityDescription={props.subtitle}
      disabled={props.disabled}
      onPress={props.onPress}
      class='w-full active:opacity-90'
      style={mobileCardStyle({ radius: MOBILE_RADIUS.cardLarge })}
    >
      <View class='w-full flex-row items-center' style={{ gap: 14, padding: 18 }}>
        <View
          class='shrink-0 items-center justify-center'
          style={{
            width: 52,
            height: 52,
            borderRadius: MOBILE_PILL,
            backgroundColor: mobileColor('accent'),
          }}
        >
          <If
            when={!!props.icon}
            else={
              <MobileText role='section' tone='accent' weight='bold'>{props.avatar}</MobileText>
            }
          >
            <Icon icon={props.icon!} size={22} class='text-accent-foreground' />
          </If>
        </View>
        <View class='flex-1 min-w-0' style={{ gap: 3 }}>
          <MobileText role='body' weight='bold' lines={1}>{props.title}</MobileText>
          <MobileText role='caption' tone='muted'>{props.subtitle}</MobileText>
        </View>
        <Icon icon={ChevronRight} size={MOBILE_ICON.md} class='text-muted-foreground' />
      </View>
    </CardRoot>
  );
}

const MOBILE_BRAND_MARK = 34;
const MOBILE_BRAND_MARK_LAUNCH = 64;
const MOBILE_BRAND_GAP = 9;
const MOBILE_BRAND_GAP_LAUNCH = 14;
const MOBILE_BRAND_WORDMARK_LAUNCH = 30;
const MOBILE_BRAND_WORDMARK_LINE_LAUNCH = 36;

/**
 * Mobile brand lockup: the default row uses the accent tile; the launch stack uses the
 * approved app bitmap and a larger serif wordmark.
 */
export function MobileBrand(props: {
  name: string;
  mark?: ImageAsset;
  size?: 'default' | 'launch';
  orientation?: 'row' | 'stack';
  testID?: string;
}) {
  const launch = () => props.size === 'launch';
  const stacked = () => props.orientation === 'stack';
  const markSize = () => launch() ? MOBILE_BRAND_MARK_LAUNCH : MOBILE_BRAND_MARK;
  const wordmarkStyle = () => {
    const base = mobileTextStyle('brand');
    return launch()
      ? {
        ...base,
        fontSize: MOBILE_BRAND_WORDMARK_LAUNCH,
        lineHeight: MOBILE_BRAND_WORDMARK_LINE_LAUNCH,
      }
      : base;
  };
  return (
    <View
      testID={props.testID}
      class={stacked() ? 'items-center' : 'flex-row items-center'}
      style={{ gap: stacked() ? MOBILE_BRAND_GAP_LAUNCH : MOBILE_BRAND_GAP }}
    >
      <View accessibilityElementsHidden class='shrink-0'>
        <If
          when={!!props.mark}
          else={
            <View
              class='items-center justify-center'
              style={{
                width: markSize(),
                height: markSize(),
                borderRadius: launch() ? MOBILE_RADIUS.card : MOBILE_RADIUS.brand,
                backgroundImage: `linear-gradient(145deg, ${
                  mobileColor('mobile-brand-start')
                } 0%, ${mobileColor('mobile-brand-end')} 100%)`,
                boxShadow: [{
                  x: 0,
                  y: 8,
                  blur: 18,
                  spread: -8,
                  color: mobileColor('mobile-brand-end'),
                }],
              }}
            >
              <Icon
                icon={Play}
                size={launch() ? MOBILE_ICON.xxl : 17}
                class='text-primary-foreground'
              />
            </View>
          }
        >
          <Image src={props.mark!} style={{ width: markSize(), height: markSize() }} />
        </If>
      </View>
      <Text style={wordmarkStyle()}>{props.name}</Text>
    </View>
  );
}

/**
 * The home hero card: cover with scrim, kicker + count + slide dots, serif title and two
 * actions (cream primary, glass detail). Swiping/snap belongs to the page's rail.
 */
export function MobileHeroCard(props: {
  title: string;
  cover?: string;
  kicker: string;
  count?: string;
  meta?: string;
  primaryLabel: string;
  detailLabel: string;
  dots?: number;
  activeDot?: number;
  /** Landscape home feature: shorter radius, 292 high, 26-point title. */
  landscape?: boolean;
  onPrimary: () => void;
  onDetail: () => void;
  primaryTestID?: string;
  detailTestID?: string;
  testID?: string;
}) {
  const height = () => props.landscape ? 292 : 250;
  const radius = () => props.landscape ? 22 : 26;
  return (
    <View
      testID={props.testID}
      style={{
        position: 'relative',
        width: '100%',
        height: height(),
        borderRadius: radius(),
        overflow: 'hidden',
        backgroundColor: mobileColor('cinema-control'),
      }}
    >
      <MobileCover
        src={props.cover}
        title={props.title}
        radius={0}
        aspectRatio={props.landscape ? 420 / 292 : 350 / 250}
        fallbackTone='media'
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: '100%',
          height: height(),
        }}
      />
      <View
        class='absolute'
        style={{
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          backgroundImage: `linear-gradient(180deg, ${
            mobileColor('mobile-player-glass-tint')
          } 0%, transparent 30%, ${mobileColor('mobile-scrim')} 58%, ${
            mobileColor('mobile-player-glass-tint')
          } 100%)`,
        }}
      />
      <View
        class='absolute flex-row items-center'
        style={{ top: 14, left: 14, right: 14, gap: 8 }}
      >
        <View
          class='items-center justify-center'
          style={{
            height: 26,
            paddingHorizontal: 11,
            borderRadius: MOBILE_PILL,
            borderCurve: 'circular',
            borderWidth: 1,
            borderColor: mobileColor('mobile-player-glass-border'),
            backgroundColor: mobileColor('mobile-player-glass-tint'),
            backdropFilter: 'blur(12px) saturate(1.4)',
          }}
        >
          <MobileText role='caption' tone='onMedia' weight='semibold'>{props.kicker}</MobileText>
        </View>
        <If when={!!props.count}>
          <MobileText role='caption' tone='onMediaMuted' weight='medium'>{props.count}</MobileText>
        </If>
        <View class='flex-1' />
        <If when={(props.dots ?? 0) > 1}>
          <View class='flex-row items-center' style={{ gap: 5 }}>
            <Each of={Array.from({ length: props.dots ?? 0 }, (_, i) => i)} key={(i) => i}>
              {(i) => (
                <View
                  style={{
                    width: i() === (props.activeDot ?? 0) ? 16 : 6,
                    height: 6,
                    borderRadius: MOBILE_PILL,
                    backgroundColor: i() === (props.activeDot ?? 0)
                      ? mobileColor('cinema-foreground')
                      : mobileColor('mobile-on-media-muted'),
                    opacity: i() === (props.activeDot ?? 0) ? 1 : 0.55,
                  }}
                />
              )}
            </Each>
          </View>
        </If>
      </View>
      <View
        class='absolute'
        style={{
          left: 18,
          right: 18,
          bottom: 16,
          gap: props.landscape ? 5 : 6,
        }}
      >
        <MobileText
          role='display'
          tone='onMedia'
          lines={2}
        >
          {props.title}
        </MobileText>
        <If when={!!props.meta}>
          <MobileText role='caption' tone='onMediaMuted'>{props.meta}</MobileText>
        </If>
        <View class='flex-row items-center' style={{ gap: 8, marginTop: 4 }}>
          <MobileButton
            label={props.primaryLabel}
            icon={Play}
            variant='cream'
            size='sm'
            testID={props.primaryTestID}
            style={{ height: 48, paddingHorizontal: 16 }}
            onPress={props.onPrimary}
          />
          <MobileButton
            label={props.detailLabel}
            variant='glass'
            size='sm'
            testID={props.detailTestID}
            style={{ height: 48, paddingHorizontal: 16 }}
            onPress={props.onDetail}
          />
        </View>
      </View>
    </View>
  );
}
