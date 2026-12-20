import { Icon } from 'nsh-icon';
import {
  Button,
  Select as OfficialSelect,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
  ThemeScope,
} from 'nsh-longbridge';
import { ChevronRight, ImageOff } from 'nsh-icon-lucide';
import {
  Canvas,
  fontScale,
  Image,
  type JSX,
  linkedSignal,
  platform,
  reduceMotion,
  signal,
  Text,
  token,
  View,
  type ViewRef,
} from 'nsh';
import { t } from 'nsh/i18n';
import { controlMetrics, focusClass, focusRingClass, radius, space, UiTarget } from './foundation';
import { textLineHeight, textSize, textWeight } from './typography';

import { CardRoot } from './card-controls';
import { CinemaButton } from './player';
import { MediaProgress, SelectionMark, UiText } from './display';

/** Continue cards keep a fixed thumbnail lane and a generous inset around the copy. */
const CONTINUE_CARD_MIN_HEIGHT = 170;
const CONTINUE_CARD_COVER_WIDTH = 108;
const CONTINUE_CARD_INSET = 20;

const POSTER_MIN_HEIGHT = 96;
const POSTER_FALLBACK_HEIGHT = 352;
/** Compact poster cards keep one shared width when their column is wider. */
export const compactPosterMaxWidth = 132;
/** The compact poster occupies at most its column and never becomes negative. */
export const compactPosterWidth = (available: number) =>
  Math.min(compactPosterMaxWidth, Math.max(0, available));
/** Shared portrait geometry for covers, skeletons and virtual-list measurements. */
export const posterCoverHeight = (width: number, maximum = Number.POSITIVE_INFINITY) =>
  Math.max(POSTER_MIN_HEIGHT, Math.min(width * 1.35, maximum));
const CARD_MIN_HEIGHT = 340;
const DETAIL_CARD_MIN_HEIGHT = 380;

export interface CoverProps {
  src?: string;
  title: string;
  class?: string;
  height?: number;
  /** Standalone poster, flush continuation image, or cinema image. */
  variant?: 'poster' | 'compact-poster' | 'inline' | 'feature';
  /** Small cells use a symbol to keep the placeholder legible in a narrow crop. */
  compactPlaceholder?: boolean;
  testID?: string;
}

/** Image failure never removes a card's readable title or action. No per-cell entrance animation. */
export function Cover(props: CoverProps) {
  const failed = linkedSignal(() => {
    void props.src;
    return false;
  });
  return (
    <View
      testID={props.testID}
      // The card already carries the drama's name and its own action; a cover that also announced
      // "《title》封面" made a row of posters read as two labels per card, and on failure it said
      // "封面" while the visible text said the cover was unavailable.
      accessibilityElementsHidden
      style={{
        pointerEvents: 'none',
        ...(props.height ? { height: props.height } : {}),
        borderRadius: props.variant === 'feature' || props.variant === 'inline'
          ? 0
          : radius(props.variant === 'compact-poster' ? 'lg' : 'xl'),
      }}
      class={`overflow-hidden ${
        props.variant === 'feature' ? 'bg-cinema-control' : 'bg-muted'
      } justify-center items-center ${props.class ?? ''}`}
    >
      <If
        when={props.src && !failed()}
        else={
          <If
            when={props.compactPlaceholder}
            else={
              <Text
                class={`${
                  props.variant === 'feature' ? 'text-cinema-muted' : 'text-muted-foreground'
                } text-center`}
                style={{
                  fontSize: textSize('meta'),
                  lineHeight: textLineHeight('meta'),
                  padding: space('md'),
                }}
              >
                {t('ui.cover.unavailable')}
              </Text>
            }
          >
            <Icon icon={ImageOff} class='text-muted-foreground' />
          </If>
        }
      >
        <Image
          src={props.src}
          fadeDuration={reduceMotion() ? 0 : 100}
          onError={() => failed.set(true)}
          style={props.variant === 'feature'
            ? { objectPosition: 'center 28%' }
            : props.variant === 'inline'
            ? { objectPosition: 'top' }
            : { objectPosition: 'center 30%' }}
          class='w-full h-full object-cover'
        />
      </If>
    </View>
  );
}

/** A regular poster's cover and two text lines, without an interactive card. */
export function PosterCardSkeleton(props: { width: number; testID?: string }) {
  return (
    <View accessibilityElementsHidden class='flex-1 min-w-0' style={{ gap: space('sm') }}>
      <Skeleton
        testID={props.testID}
        style={{
          width: '100%',
          height: posterCoverHeight(props.width),
          borderRadius: radius('xl'),
        }}
      />
      <View style={{ gap: space('xxs') }}>
        <Skeleton style={{ width: '70%', height: textLineHeight('content-title') * fontScale() }} />
        <Skeleton style={{ width: '30%', height: textLineHeight('meta') * fontScale() }} />
      </View>
    </View>
  );
}

export function PosterCard(props: {
  title: string;
  cover?: string;
  availableHeight?: number;
  density?: 'regular' | 'compact';
  width?: number;
  caption?: string;
  /**
   * How many lines the caption may take, two by default.
   *
   * A caption that wraps to a second line only on some cards makes those cards taller than their
   * neighbours, and a list measures a row by what it actually laid out. On the TV calendar that
   * pushed the paging control 18 points past the lane's bottom edge, where it was clipped and
   * could not be scrolled into view. One line keeps a row's cards equal; the full text stays in
   * the card's accessible description.
   */
  captionLines?: 1 | 2;
  /** Names the same title unambiguously when another source offers it too. */
  accessibilityLabel?: string;
  /** Small source label on the cover when one grid mixes providers. */
  badge?: string;
  onPress: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  selected?: boolean;
  testID: string;
  buttonRef?: (ref: ViewRef) => void;
}) {
  const focused = signal(false);
  const compact = () => props.density === 'compact';
  const target = UiTarget();
  return (
    <CardRoot
      ref={(ref) => props.buttonRef?.(ref)}
      testID={props.testID}
      onPress={props.onPress}
      onFocus={() => {
        focused.set(true);
        props.onFocus?.();
      }}
      onBlur={() => {
        focused.set(false);
        props.onBlur?.();
      }}
      selected={props.selected}
      accessibilityLabel={props.accessibilityLabel ?? props.title}
      accessibilityDescription={props.caption}
      style={{
        borderRadius: props.density === 'compact' ? radius('lg') : controlMetrics().radius,
        gap: space('sm'),
        ...(props.density === 'compact'
          ? { width: props.width ?? compactPosterMaxWidth, maxWidth: '100%', borderWidth: 2 }
          : {}),
      }}
      class={`group ${compact() ? 'border-transparent' : 'flex-1'} ${
        target() === 'tv'
          ? 'focus:outline-0 focus:ring-0 focus-visible:outline-0 focus-visible:ring-0'
          : focusRingClass(4)
      }`}
    >
      <View
        testID={`${props.testID}-focus-art`}
        class={`relative w-full ${reduceMotion() ? '' : 'transition-transform duration-100'} ${
          target() === 'tv' && focused()
            ? `ring-2 ring-foreground ${reduceMotion() ? '' : 'scale-[1.04] origin-bottom'}`
            : ''
        }`}
        style={{ borderRadius: radius(props.density === 'compact' ? 'lg' : 'xl') }}
      >
        <Cover
          src={props.cover}
          title={props.title}
          variant={props.density === 'compact' ? 'compact-poster' : 'poster'}
          class='w-full group-hover:opacity-95 group-active:opacity-85'
          height={
            // Compact cards keep the portrait ratio of their column. The viewport may cap
            // regular cards to account for their text and surrounding controls.
            posterCoverHeight(
              props.width ?? 180,
              props.density !== 'compact'
                && props.availableHeight !== undefined
                && props.availableHeight > 0
                ? (props.availableHeight || POSTER_FALLBACK_HEIGHT)
                  - (textLineHeight('content-title') * 2 + textLineHeight('meta') * 2)
                    * fontScale()
                  - space('sm')
                  - space('xxs')
                  - 12
                : undefined,
            )
          }
        />
        <If when={props.badge}>
          <View
            testID={`${props.testID}-source-badge`}
            class='absolute'
            style={{
              top: space('xs'),
              left: space('xs'),
              backgroundColor: token('cinema-control'),
              borderRadius: radius('sm'),
              paddingHorizontal: space('xs'),
              paddingVertical: 2,
            }}
          >
            <Text
              style={{
                fontSize: textSize('caption'),
                lineHeight: textLineHeight('caption'),
                fontWeight: textWeight('caption'),
                color: token('cinema-foreground'),
              }}
            >
              {props.badge}
            </Text>
          </View>
        </If>
        <If when={target() === 'tv' && props.selected}>
          <View class='absolute top-2 right-2 bg-foreground text-background rounded-full p-1'>
            <SelectionMark selected target='tv' />
          </View>
        </If>
      </View>
      <View style={{ gap: space('xxs') }}>
        <Text
          style={{
            fontSize: textSize('content-title'),
            lineHeight: textLineHeight('content-title'),
            fontWeight: textWeight('content-title'),
            color: token('foreground'),
            ...(compact() ? { minHeight: textLineHeight('content-title') * 2 * fontScale() } : {}),
          }}
          class='line-clamp-2'
        >
          {props.title}
        </Text>
        <If when={props.caption}>
          <Text
            style={{
              fontSize: textSize('meta'),
              lineHeight: textLineHeight('meta'),
              fontWeight: textWeight('meta'),
              color: token('muted-foreground'),
            }}
            class={props.captionLines === 1 ? 'line-clamp-1' : 'line-clamp-2'}
          >
            {props.caption}
          </Text>
        </If>
      </View>
    </CardRoot>
  );
}

export function EpisodeRange(props: {
  value: number;
  count: number;
  pageSize: number;
  /** Cinema pairing for the dark player rail; the light page keeps the default trigger. */
  cinema?: boolean;
  /**
   * Lay the ranges on the row instead of behind a trigger. TV passes this: every range is one
   * press away, and the current range stays readable after a choice. A 75-episode season is four
   * ranges, so the row is short; a season long enough to wrap is still cheaper than a popup a
   * remote must enter, walk and leave.
   */
  inline?: boolean;
  /** The player's plain-text range row; each range filters the one episode grid below it. */
  tabs?: boolean;
  onChange: (value: number) => void;
}) {
  const rangeTabLabel = (index: number) =>
    `${index * props.pageSize + 1}-${Math.min((index + 1) * props.pageSize, props.count)}`;
  const rangeTitle = (index: number) =>
    t('ui.episodes.rangeTitle', {
      start: index * props.pageSize + 1,
      end: Math.min((index + 1) * props.pageSize, props.count),
    });
  const ranges = () => Array.from({ length: Math.ceil(props.count / props.pageSize) }, (_, i) => i);
  if (props.tabs) {
    return (
      <View class='flex-row items-center w-full' style={{ gap: space('sm') }}>
        <View class='flex-1 min-w-0'>
          <ThemeScope
            tokens={{
              'tabs-line-indicator-width': 0,
              'tabs-list-padding': 0,
              'tabs-trigger-padding-x': 0,
            }}
          >
            <Tabs
              value={String(props.value)}
              onChange={({ value }) => {
                const index = Number(value);
                if (Number.isInteger(index) && index !== props.value) props.onChange(index);
              }}
            >
              <TabsList
                testID='episode-range-tabs'
                variant='line'
                size='md'
                role='radiogroup'
                accessibilityLabel={t('ui.episodes.rangeGroup')}
                class='w-full justify-start'
                style={{ gap: space('xl') }}
              >
                <Each of={ranges()} key={(index) => String(index)}>
                  {(index) => (
                    <TabsTrigger
                      class={`flex-none ${focusClass('chip')}`}
                      testID={`episode-range-${index()}`}
                      value={String(index())}
                      accessibilityLabel={rangeTitle(index())}
                      labelStyle={{
                        fontSize: textSize('body'),
                        lineHeight: textLineHeight('body'),
                        fontWeight: props.value === index()
                          ? textWeight('display')
                          : textWeight('body'),
                      }}
                    >
                      {rangeTabLabel(index())}
                    </TabsTrigger>
                  )}
                </Each>
              </TabsList>
            </Tabs>
          </ThemeScope>
        </View>
        <Button
          testID='episode-range-next'
          class={focusClass('icon')}
          variant='ghost'
          size='md'
          iconOnly
          accessibilityLabel={t('ui.episodes.nextGroup')}
          onPress={() => props.onChange((props.value + 1) % ranges().length)}
        >
          <Icon icon={ChevronRight} size={controlMetrics('md').iconSize} />
        </Button>
      </View>
    );
  }
  if (props.inline) {
    return (
      <View
        testID='episode-range-inline'
        accessibilityLabel={t('ui.episodes.rangeGroup')}
        class='flex-row flex-wrap items-center'
        style={{ gap: space('xs') }}
      >
        <Each of={ranges()} key={(index) => String(index)}>
          {(index) => (
            <If
              when={props.cinema}
              else={
                <Button
                  class={focusClass('chip')}
                  variant='outline'
                  testID={`episode-range-${index()}`}
                  selected={props.value === index()}
                  onPress={() => {
                    if (props.value !== index()) props.onChange(index());
                  }}
                  accessibilityLabel={rangeTitle(index())}
                >
                  {rangeTitle(index())}
                </Button>
              }
            >
              <CinemaButton
                testID={`episode-range-${index()}`}
                label={rangeTitle(index())}
                selected={props.value === index()}
                onPress={() => {
                  if (props.value !== index()) props.onChange(index());
                }}
              />
            </If>
          )}
        </Each>
      </View>
    );
  }
  return (
    <OfficialSelect
      testID='episode-range'
      accessibilityLabel={t('ui.episodes.rangeGroup')}
      value={String(props.value)}
      items={ranges().map((i) => ({ value: String(i), title: rangeTitle(i) }))}
      onChange={({ value }) => {
        if (value !== null) props.onChange(Number(value));
      }}
    />
  );
}

const CONTINUE_THUMBNAIL_WIDTH = 96;
const CONTINUE_THUMBNAIL_HEIGHT = 128;
const CONTINUE_DETAIL_SIZE = 'md';

const compactContinueBody = () => ({
  gap: space('sm'),
  paddingVertical: space('xs'),
  paddingHorizontal: space('sm'),
  borderRadius: radius('xl'),
});

function CompactContinueSurface(props: {
  testID?: string;
  interactive?: boolean;
  resumeFocused?: boolean;
  children?: JSX.Element;
}) {
  const target = UiTarget();
  return (
    <View
      testID={props.testID}
      class={`grow flex-row items-center bg-surface-subtle ${
        props.interactive
          ? `hover:bg-surface-hover active:bg-surface-active ${
            target() === 'desktop' ? 'focus-within:bg-surface-hover' : ''
          }`
          : ''
      } ${
        target() === 'desktop' && props.resumeFocused && platform.os !== 'android'
          ? 'outline-3 outline-foreground outline-offset-2'
          : ''
      }`}
      style={{ paddingRight: space('xs'), borderRadius: radius('xl') }}
    >
      {props.children}
    </View>
  );
}

export function ContinueCardSkeleton() {
  return (
    <CompactContinueSurface>
      <View class='flex-1 min-w-0 flex-row items-center' style={compactContinueBody()}>
        <Skeleton
          class='shrink-0'
          style={{ width: CONTINUE_THUMBNAIL_WIDTH, height: CONTINUE_THUMBNAIL_HEIGHT }}
        />
        <View class='flex-1 min-w-0' style={{ gap: space('xxs') }}>
          <Skeleton
            style={{ width: '72%', height: textLineHeight('content-title') * fontScale() }}
          />
          <Skeleton style={{ width: '46%', height: textLineHeight('meta') * fontScale() }} />
        </View>
      </View>
      <Skeleton
        class='shrink-0'
        style={{
          width: controlMetrics(CONTINUE_DETAIL_SIZE).height,
          height: controlMetrics(CONTINUE_DETAIL_SIZE).height,
        }}
      />
    </CompactContinueSurface>
  );
}

export function ContinueCard(props: {
  title: string;
  image?: string;
  subtitle: string;
  position: number;
  duration?: number;
  label: string;
  onPress: () => void;
  /** A separate destination beside the resume target; never nested inside it. */
  onDetail?: () => void;
  buttonRef?: (ref: ViewRef) => void;
  detailButtonRef?: (ref: ViewRef) => void;
  accessibilityLabel: string;
  density?: 'regular' | 'compact';
  testID?: string;
}) {
  // An unknown total draws no bar at all. A bar without a denominator animates forever, which at
  // viewing distance reads as "still loading" rather than "no position yet".
  const known = () => props.duration !== undefined && props.duration > 0;
  const resumeFocused = signal(false);
  return (
    <If
      when={props.density === 'compact'}
      else={
        <View
          accessibilityLabel={props.accessibilityLabel}
          class='flex-row border border-border bg-card overflow-hidden'
          style={{
            minHeight: CONTINUE_CARD_MIN_HEIGHT,
            borderRadius: controlMetrics().radius,
          }}
        >
          <View style={{ width: CONTINUE_CARD_COVER_WIDTH }} class='shrink-0'>
            <Cover src={props.image} title={props.title} variant='inline' class='w-full h-full' />
          </View>
          <View
            class='flex-1 justify-center'
            style={{ padding: CONTINUE_CARD_INSET, gap: space('xxs') }}
          >
            <Text
              class='line-clamp-2'
              style={{
                fontSize: textSize('content-title'),
                lineHeight: textLineHeight('content-title'),
                fontWeight: textWeight('content-title'),
                color: token('foreground'),
              }}
            >
              {props.title}
            </Text>
            <Text
              class='text-muted-foreground'
              style={{
                fontSize: textSize('meta'),
                lineHeight: textLineHeight('meta'),
                fontWeight: textWeight('meta'),
              }}
            >
              {props.subtitle}
            </Text>
            <View style={{ paddingTop: space('sm') }}>
              <If when={known()}>
                <MediaProgress position={props.position} duration={props.duration} />
              </If>
            </View>
            <View class='items-start' style={{ paddingTop: space('sm') }}>
              <Button
                class={focusClass()}
                variant='outline'
                onPress={props.onPress}
                ref={(node) => props.buttonRef?.(node)}
                accessibilityLabel={props.label}
                icon='chevron-right'
              >
                {props.label}
              </Button>
            </View>
          </View>
        </View>
      }
    >
      <CompactContinueSurface
        testID={props.testID ? `${props.testID}-focus-surface` : undefined}
        interactive
        resumeFocused={resumeFocused()}
      >
        <CardRoot
          ref={props.buttonRef}
          testID={props.testID}
          onPress={props.onPress}
          onFocus={() => resumeFocused.set(true)}
          onBlur={() => resumeFocused.set(false)}
          accessibilityLabel={props.accessibilityLabel}
          class={`flex-1 min-w-0 self-stretch flex-row items-center bg-transparent ${
            focusClass('row') || 'focus-visible:outline-0'
          }`}
          style={compactContinueBody()}
        >
          <View class='shrink-0' style={{ width: CONTINUE_THUMBNAIL_WIDTH }}>
            <Cover
              src={props.image}
              title={props.title}
              variant='compact-poster'
              height={CONTINUE_THUMBNAIL_HEIGHT}
              compactPlaceholder
            />
          </View>
          <View class='flex-1 min-w-0' style={{ gap: space('xxs') }}>
            <UiText role='content-title' lines={2}>
              {props.title}
            </UiText>
            <UiText role='meta' lines={1}>
              {props.subtitle}
            </UiText>
            <If when={known()}>
              <MediaProgress position={props.position} duration={props.duration} />
            </If>
          </View>
        </CardRoot>
        <If when={props.onDetail}>
          <Button
            size={CONTINUE_DETAIL_SIZE}
            variant='ghost'
            iconOnly
            class={`shrink-0 hover:bg-transparent ${focusClass('icon')}`}
            testID={props.testID ? `${props.testID}-detail` : undefined}
            onPress={() => props.onDetail?.()}
            ref={(ref) => props.detailButtonRef?.(ref)}
            accessibilityLabel={t('ui.continue.episodesAndDetails')}
            icon='chevron-right'
          />
        </If>
      </CompactContinueSurface>
    </If>
  );
}

export function StoryFeature(props: {
  title: string;
  image?: string;
  meta: string;
  description?: string;
  footer?: string;
  detail?: boolean;
  children?: JSX.Element;
}) {
  return (
    <View
      class='relative overflow-hidden bg-cinema'
      style={{
        minHeight: props.detail ? DETAIL_CARD_MIN_HEIGHT : CARD_MIN_HEIGHT,
        borderRadius: radius('xl'),
      }}
    >
      <View class='absolute right-0 top-0 bottom-0 w-[48%]'>
        <Cover
          src={props.image}
          title={props.title}
          variant='feature'
          class='w-full h-full rounded-none'
        />
        <Canvas
          class='absolute inset-0'
          draw={(cx, size) => {
            const gradient = cx.createLinearGradient(0, 0, size.width * 0.7, 0);
            gradient.addColorStop(0, token('cinema'));
            gradient.addColorStop(1, token('cinema-transparent'));
            cx.fillStyle = gradient;
            cx.fillRect(0, 0, size.width, size.height);
          }}
        />
      </View>
      <View
        style={{ width: '65%', padding: space('xl'), paddingLeft: space('2xl'), gap: space('md') }}
      >
        <Text
          style={{
            fontSize: textSize('page'),
            lineHeight: textLineHeight('page'),
            fontWeight: textWeight('page'),
            color: token('cinema-foreground'),
          }}
          class='line-clamp-2'
        >
          {props.title}
        </Text>
        <Text
          style={{ fontSize: textSize('title'), lineHeight: textLineHeight('title') }}
          class='text-cinema-muted'
        >
          {props.meta}
        </Text>
        <If when={props.description}>
          <Text
            style={{
              fontSize: textSize('content-title'),
              lineHeight: textLineHeight('content-title'),
            }}
            class='text-cinema-foreground line-clamp-2'
          >
            {props.description}
          </Text>
        </If>
        <View class='items-start'>{props.children}</View>
        <If when={props.footer}>
          <Text
            style={{ fontSize: textSize('title'), lineHeight: textLineHeight('title') }}
            class='text-cinema-muted'
          >
            {props.footer}
          </Text>
        </If>
      </View>
    </View>
  );
}
export function ResultCard(props: {
  children?: JSX.Element;
  onPress?: () => void;
  selected: boolean;
  testID: string;
  buttonRef: (ref: ViewRef) => void;
  label?: string;
  surface?: 'card';
  detailHint?: 'chevron';
}) {
  const filled = () => props.surface === 'card';
  const background = () => (props.selected ? 'bg-surface-selected' : 'bg-surface-subtle');
  const interaction = () => props.selected ? '' : 'hover:bg-surface-hover active:bg-surface-active';
  const detailTone = () => (props.selected ? 'selected' : 'muted');
  const rowStyle = () => ({
    paddingVertical: space(filled() ? 'sm' : 'md'),
    paddingHorizontal: filled() ? space('md') : undefined,
    gap: space('md'),
    borderRadius: filled() ? radius('xl') : undefined,
  });
  const body = () => (
    <>
      {props.children}
      <If when={props.onPress}>
        <View
          class='flex-row items-center shrink-0'
          style={{ gap: space('xs') }}
          accessibilityElementsHidden
        >
          <If when={props.detailHint !== 'chevron'}>
            <UiText role={filled() ? 'meta' : 'body'} tone={detailTone()}>
              {t('ui.result.viewDetails')}
            </UiText>
          </If>
          <Icon
            icon={ChevronRight}
            class={props.selected ? 'text-accent-foreground' : 'text-muted-foreground'}
            size={token('icon-size-sm')}
          />
        </View>
      </If>
    </>
  );
  return (
    <If
      when={props.onPress}
      else={
        <View
          ref={props.buttonRef}
          testID={props.testID}
          class={`flex-row items-center ${filled() ? background() : 'border-b border-border'}`}
          style={rowStyle()}
        >
          {body()}
        </View>
      }
    >
      <CardRoot
        ref={props.buttonRef}
        testID={props.testID}
        selected={props.selected}
        accessibilityLabel={props.label ?? t('ui.result.recordLabel')}
        accessibilityDescription={t('ui.result.viewDetails')}
        onPress={() => props.onPress?.()}
        style={rowStyle()}
        class={`flex-row items-center ${interaction()} ${
          filled() ? background() : 'border border-transparent border-b-border'
        } ${focusClass('row') || focusRingClass(4)}`}
      >
        {body()}
      </CardRoot>
    </If>
  );
}
