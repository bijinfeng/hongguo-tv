import { Icon } from 'nsh-icon';
import { ChevronDown, ChevronRight, Heart, ImageOff, Play } from 'nsh-icon-lucide';
import { Image, type JSX, linkedSignal, reduceMotion, View, type ViewStyle } from 'nsh';
import { CardRoot } from '../card-controls';
import {
  MOBILE_ICON,
  MOBILE_PILL,
  MOBILE_RADIUS,
  mobileCardStyle,
  mobileColor,
  mobileMediaChipStyle,
} from './foundation';
import { MobileButton } from './button';
import { MobileProgressBar } from './controls';
import { MobileText } from './text';

/** Cover image with an honest failure fallback; radius and aspect stay caller-owned. */
export function MobileCover(props: {
  src?: string;
  title: string;
  radius?: number;
  aspectRatio?: number;
  testID?: string;
  class?: string;
  style?: ViewStyle;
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
          backgroundColor: mobileColor('secondary'),
          alignItems: 'center',
          justifyContent: 'center',
        },
        props.style,
      ]}
    >
      <If
        when={!!props.src && !failed()}
        else={<Icon icon={ImageOff} size={MOBILE_ICON.lg} class='text-muted-foreground' />}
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
  favorite?: boolean;
  /** Fixed column width in the caller's grid; defaults to filling the parent. */
  width?: number | `${number}%`;
  onPress: () => void;
  testID: string;
  accessibilityLabel?: string;
}) {
  const wide = () => props.density === 'wide';
  return (
    <CardRoot
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel ?? props.title}
      accessibilityDescription={props.caption}
      onPress={props.onPress}
      class='min-w-0 active:opacity-90'
      style={{ width: props.width ?? '100%' }}
    >
      <View class='w-full' style={{ gap: wide() ? 10 : 8 }}>
        <View class='relative w-full'>
          <MobileCover
            src={props.cover}
            title={props.title}
            radius={wide() ? MOBILE_RADIUS.posterWide : MOBILE_RADIUS.poster}
            aspectRatio={wide() ? 0.74 : 0.7}
            style={{
              boxShadow: [{
                x: 0,
                y: 10,
                blur: 22,
                spread: -16,
                color: 'rgba(40,20,10,0.5)',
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
          <MobileText role={wide() ? 'body' : 'meta'} weight='semibold' lines={2}>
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
  onPress: () => void;
  testID: string;
  accessibilityLabel?: string;
}) {
  return (
    <CardRoot
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel ?? props.title}
      accessibilityDescription={props.meta}
      onPress={props.onPress}
      class='active:opacity-90'
      style={[mobileCardStyle({ radius: MOBILE_RADIUS.card }), { width: 268 }]}
    >
      <View class='w-full flex-row items-center' style={{ gap: 12, padding: 12 }}>
        <View
          class='shrink-0 overflow-hidden'
          style={{ width: 62, height: 84, borderRadius: MOBILE_RADIUS.posterThumb }}
        >
          <MobileCover
            src={props.cover}
            title={props.title}
            radius={MOBILE_RADIUS.posterThumb}
            aspectRatio={62 / 84}
          />
        </View>
        <View class='flex-1 min-w-0' style={{ gap: 4, paddingVertical: 2 }}>
          <MobileText role='body' weight='semibold' lines={1}>{props.title}</MobileText>
          <MobileText role='caption' tone='muted'>{props.meta}</MobileText>
          <View style={{ marginTop: 6 }}>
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
  const body = (
    <View
      class='w-full flex-row items-center'
      style={{
        gap: 12,
        padding: 14,
        borderTopWidth: props.divided ? 1 : 0,
        borderColor: mobileColor('border'),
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
      <If when={!!props.trailing}>{props.trailing}</If>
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
    return <View testID={props.testID}>{body}</View>;
  }
  return (
    <CardRoot
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel ?? props.title}
      accessibilityDescription={props.meta}
      onPress={props.onPress}
      class='w-full active:opacity-90'
    >
      {body}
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
        borderColor: mobileColor('border'),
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

/**
 * Discover's filter entry card: a quiet opaque card with a paper icon tile, two text lines and an
 * accent "筛选 ⌄" cue that opens the filter sheet.
 */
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
      style={mobileCardStyle({ radius: MOBILE_RADIUS.card })}
    >
      <View
        class='w-full flex-row items-center'
        style={{ gap: 12, paddingHorizontal: 14, paddingVertical: 12 }}
      >
        <View
          class='shrink-0 items-center justify-center'
          style={{
            width: 38,
            height: 38,
            borderRadius: MOBILE_RADIUS.iconTile,
            backgroundColor: mobileColor('surface-strong'),
          }}
        >
          <Icon icon={props.icon} size={MOBILE_ICON.md} class='text-muted-foreground' />
        </View>
        <View class='flex-1 min-w-0' style={{ gap: 1 }}>
          <MobileText role='body' weight='semibold'>{props.title}</MobileText>
          <If when={!!props.subtitle}>
            <MobileText role='caption' tone='muted'>{props.subtitle}</MobileText>
          </If>
        </View>
        <If when={!!props.action}>
          <View class='flex-row items-center' style={{ gap: 2 }}>
            <MobileText role='meta' weight='semibold' tone='accent'>{props.action}</MobileText>
            <Icon icon={ChevronDown} size={14} class='text-accent-foreground' />
          </View>
        </If>
      </View>
    </CardRoot>
  );
}

/** Mine/Settings destination row: tinted icon tile, title + subtitle, optional value, chevron. */
export function MobileMenuRow(props: {
  icon: string;
  title: string;
  subtitle?: string;
  value?: string;
  divided?: boolean;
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
    >
      <View
        class='w-full flex-row items-center'
        style={{
          gap: 12,
          paddingHorizontal: 14,
          paddingVertical: 12,
          borderTopWidth: props.divided ? 1 : 0,
          borderColor: mobileColor('border'),
        }}
      >
        <View
          class='shrink-0 items-center justify-center'
          style={{
            width: 36,
            height: 36,
            borderRadius: MOBILE_RADIUS.iconTile,
            backgroundColor: mobileColor('accent'),
          }}
        >
          <Icon icon={props.icon} size={MOBILE_ICON.md} class='text-accent-foreground' />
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
      <View style={{ paddingHorizontal: 16, paddingVertical: 14, gap: 6 }}>
        <View class='flex-row items-center' style={{ gap: 6 }}>
          <Icon icon={props.icon} size={15} class='text-muted-foreground' />
          <MobileText role='caption' tone='muted'>{props.label}</MobileText>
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

/** Mine's account card: warm gradient surface, initial avatar, title + subtitle and chevron. */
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
      style={[
        mobileCardStyle({ radius: MOBILE_RADIUS.cardLarge }),
        {
          backgroundImage: `linear-gradient(135deg, ${mobileColor('accent')} 0%, ${
            mobileColor('card')
          } 64%)`,
        },
      ]}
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

/** Page brand mark: warm gradient tile with the play glyph and the serif wordmark. */
export function MobileBrand(props: { name: string; testID?: string }) {
  return (
    <View testID={props.testID} class='flex-row items-center' style={{ gap: 9 }}>
      <View
        class='items-center justify-center'
        style={{
          width: 34,
          height: 34,
          borderRadius: MOBILE_RADIUS.brand,
          backgroundImage: `linear-gradient(145deg, ${mobileColor('mobile-brand-start')} 0%, ${
            mobileColor('mobile-brand-end')
          } 100%)`,
          boxShadow: [{ x: 0, y: 8, blur: 18, spread: -8, color: mobileColor('mobile-brand-end') }],
        }}
      >
        <Icon icon={Play} size={17} class='text-primary-foreground' />
      </View>
      <MobileText role='brand'>{props.name}</MobileText>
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
  onPrimary: () => void;
  onDetail: () => void;
  primaryTestID?: string;
  detailTestID?: string;
  testID?: string;
}) {
  return (
    <View
      testID={props.testID}
      style={{
        position: 'relative',
        width: '100%',
        height: 250,
        borderRadius: 26,
        overflow: 'hidden',
        backgroundColor: mobileColor('cinema-control'),
      }}
    >
      <MobileCover
        src={props.cover}
        title={props.title}
        radius={0}
        aspectRatio={350 / 250}
        style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: 250 }}
      />
      <View
        class='absolute'
        style={{
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          backgroundImage: `linear-gradient(180deg, ${
            mobileColor('mobile-media-overlay')
          } 0%, transparent 34%, ${mobileColor('mobile-media-overlay')} 72%, ${
            mobileColor('mobile-media-overlay')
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
            ...mobileMediaChipStyle(),
            height: 24,
            paddingHorizontal: 10,
          }}
        >
          <MobileText role='caption' tone='onMedia' weight='semibold'>{props.kicker}</MobileText>
        </View>
        <If when={!!props.count}>
          <MobileText role='caption' tone='onMediaMuted'>{props.count}</MobileText>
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
        style={{ left: 18, right: 18, bottom: 16, gap: 6 }}
      >
        <MobileText role='display' tone='onMedia' lines={2}>{props.title}</MobileText>
        <If when={!!props.meta}>
          <MobileText role='caption' tone='onMediaMuted'>{props.meta}</MobileText>
        </If>
        <View class='flex-row items-center' style={{ gap: 8, marginTop: 6 }}>
          <MobileButton
            label={props.primaryLabel}
            icon={Play}
            variant='cream'
            size='sm'
            testID={props.primaryTestID}
            onPress={props.onPrimary}
          />
          <MobileButton
            label={props.detailLabel}
            variant='glass'
            size='sm'
            testID={props.detailTestID}
            onPress={props.onDetail}
          />
        </View>
      </View>
    </View>
  );
}
