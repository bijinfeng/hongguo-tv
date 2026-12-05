import { Icon } from 'nsh-icon';
import {
  Select as OfficialSelect,
  Button,
  Card,
  CardContent,
  CardFooter,
  Skeleton,
} from 'nsh-longbridge';
import { ChevronRight, ImageOff } from 'nsh-icon-lucide';
import {
  Image,
  Canvas,
  Text,
  View,
  signal,
  effect,
  fontScale,
  reduceMotion,
  token,
  type JSX,
  type ViewRef,
} from 'nsh';
import { controlMetrics, radius, space, focusRingClass } from './foundation';
import { textLineHeight, textSize, textWeight } from './typography';

import { CardRoot } from './card-controls';
import { CinemaButton } from './player';
import { MediaProgress, UiText } from './display';

/** Continue cards keep a fixed thumbnail lane and a generous inset around the copy. */
const CONTINUE_CARD_MIN_HEIGHT = 170;
const CONTINUE_CARD_COVER_WIDTH = 108;
const CONTINUE_CARD_INSET = 20;

const POSTER_MIN_HEIGHT = 96;
const POSTER_FALLBACK_HEIGHT = 352;
const posterHeight = (width: number, maximum = Number.POSITIVE_INFINITY) =>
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
  /** Poster art keeps the full source frame; feature and inline media retain their crop recipe. */
  fit?: 'cover' | 'contain';
  /** Small cells use a symbol to keep the placeholder legible in a narrow crop. */
  compactPlaceholder?: boolean;
}

/** Image failure never removes a card's readable title or action. No per-cell entrance animation. */
export function Cover(props: CoverProps) {
  const failed = signal(false);
  effect(() => {
    void props.src;
    failed.set(false);
  });
  return (
    <View
      // The card already carries the drama's name and its own action; a cover that also announced
      // "《title》封面" made a row of posters read as two labels per card, and on failure it said
      // "封面" while the visible text said the cover was unavailable.
      accessibilityElementsHidden
      style={{
        pointerEvents: 'none',
        ...(props.height ? { height: props.height } : {}),
        borderRadius:
          props.variant === 'feature' || props.variant === 'inline'
            ? 0
            : radius(props.variant === 'compact-poster' ? 'lg' : 'xl'),
      }}
      class={`overflow-hidden ${props.variant === 'feature' ? 'bg-cinema-control' : 'bg-muted'} justify-center items-center ${props.class ?? ''}`}
    >
      <If
        when={props.src && !failed()}
        else={
          <If
            when={props.compactPlaceholder}
            else={
              <Text
                class={`${props.variant === 'feature' ? 'text-cinema-muted' : 'text-muted-foreground'} text-center`}
                style={{
                  fontSize: textSize('meta'),
                  lineHeight: textLineHeight('meta'),
                  padding: space('md'),
                }}
              >
                封面暂不可用
              </Text>
            }
          >
            <Icon icon={ImageOff} class="text-muted-foreground" />
          </If>
        }
      >
        <Image
          src={props.src}
          fadeDuration={reduceMotion() ? 0 : 100}
          onError={() => failed.set(true)}
          style={
            props.variant === 'feature'
              ? { objectPosition: 'center 28%' }
              : props.variant === 'inline'
                ? { objectPosition: 'top' }
                : { objectPosition: 'center 30%' }
          }
          class={`w-full h-full ${props.fit === 'contain' ? 'object-contain' : 'object-cover'}`}
        />
      </If>
    </View>
  );
}

/** A regular poster's cover and two text lines, without an interactive card. */
export function PosterCardSkeleton(props: { width: number; testID?: string }) {
  return (
    <View accessibilityElementsHidden class="flex-1 min-w-0" style={{ gap: space('sm') }}>
      <Skeleton
        testID={props.testID}
        style={{ width: '100%', height: posterHeight(props.width), borderRadius: radius('xl') }}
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
  fit?: CoverProps['fit'];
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
  onPress: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  selected?: boolean;
  testID: string;
  buttonRef?: (ref: ViewRef) => void;
}) {
  return (
    <CardRoot
      ref={(ref) => props.buttonRef?.(ref)}
      testID={props.testID}
      onPress={props.onPress}
      onFocus={props.onFocus}
      onBlur={props.onBlur}
      selected={props.selected}
      accessibilityLabel={props.title}
      accessibilityDescription={props.caption}
      style={{
        borderRadius: props.density === 'compact' ? radius('lg') : controlMetrics().radius,
        gap: space('sm'),
        ...(props.density === 'compact' ? { width: props.width ?? 132, maxWidth: '100%' } : {}),
      }}
      class={`group ${props.density === 'compact' ? '' : 'flex-1'} ${focusRingClass(4)}`}
    >
      <Cover
        src={props.cover}
        title={props.title}
        variant={props.density === 'compact' ? 'compact-poster' : 'poster'}
        fit={props.fit}
        class={`w-full group-hover:opacity-95 group-active:opacity-85 ${reduceMotion() ? '' : 'transition-opacity duration-100'}`}
        height={
          // The cover always keeps the 2:2.7 ratio of its column width. A viewport cap may only
          // shrink that height, never stretch a narrow column into a landscape band — and a cap
          // that shrinks the height while the width stays put letterboxes a real portrait cover
          // between two bars, which reads as a broken image. The TV grid therefore gives its
          // cards the room their ratio needs (see the filter block's budget), rather than
          // squashing them here.
          posterHeight(
            props.width ?? 180,
            props.density !== 'compact' &&
              props.availableHeight !== undefined &&
              props.availableHeight > 0
              ? (props.availableHeight || POSTER_FALLBACK_HEIGHT) -
                  (textLineHeight('content-title') * 2 + textLineHeight('meta') * 2) * fontScale() -
                  space('sm') -
                  space('xxs') -
                  12
              : undefined,
          )
        }
      />
      <View style={{ gap: space('xxs') }}>
        <Text
          style={{
            fontSize: textSize('content-title'),
            lineHeight: textLineHeight('content-title'),
            fontWeight: textWeight('content-title'),
            color: token('foreground'),
          }}
          class="line-clamp-2"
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
  onChange: (value: number) => void;
}) {
  const rangeTitle = (index: number) =>
    `${index * props.pageSize + 1}–${Math.min((index + 1) * props.pageSize, props.count)} 集`;
  const ranges = () => Array.from({ length: Math.ceil(props.count / props.pageSize) }, (_, i) => i);
  if (props.inline)
    return (
      <View
        testID="episode-range-inline"
        accessibilityLabel="集数区间"
        class="flex-row flex-wrap items-center"
        style={{ gap: space('xs') }}
      >
        <Each of={ranges()} key={(index) => String(index)}>
          {(index) => (
            <If
              when={props.cinema}
              else={
                <Button
                  variant="outline"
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
  return (
    <OfficialSelect
      testID="episode-range"
      accessibilityLabel="集数区间"
      value={String(props.value)}
      items={ranges().map((i) => ({ value: String(i), title: rangeTitle(i) }))}
      onChange={({ value }) => {
        if (value !== null) props.onChange(Number(value));
      }}
    />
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
  fit?: CoverProps['fit'];
  testID?: string;
}) {
  // An unknown total draws no bar at all. A bar without a denominator animates forever, which at
  // viewing distance reads as "still loading" rather than "no position yet".
  const known = () => props.duration !== undefined && props.duration > 0;
  return (
    <If
      when={props.density === 'compact'}
      else={
        <View
          accessibilityLabel={props.accessibilityLabel}
          class="flex-row border border-border bg-card overflow-hidden"
          style={{
            minHeight: CONTINUE_CARD_MIN_HEIGHT,
            borderRadius: controlMetrics().radius,
          }}
        >
          <View style={{ width: CONTINUE_CARD_COVER_WIDTH }} class="shrink-0">
            <Cover
              src={props.image}
              title={props.title}
              fit={props.fit}
              variant="inline"
              class="w-full h-full"
            />
          </View>
          <View
            class="flex-1 justify-center"
            style={{ padding: CONTINUE_CARD_INSET, gap: space('xxs') }}
          >
            <Text
              class="line-clamp-2"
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
              class="text-muted-foreground"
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
            <View class="items-start" style={{ paddingTop: space('sm') }}>
              <Button
                variant="outline"

                onPress={props.onPress}
                ref={(node) => props.buttonRef?.(node)}
                accessibilityLabel={props.label}
                icon="chevron-right"
              >
                {props.label}
              </Button>
            </View>
          </View>
        </View>
      }
    >
      <Card>
        <CardContent>
          <CardRoot
            ref={props.buttonRef}
            testID={props.testID}
            onPress={props.onPress}
            accessibilityLabel={props.accessibilityLabel}
            class={`flex-row items-center bg-transparent hover:bg-muted active:bg-border ${focusRingClass(4)}`}
            style={{ gap: space('sm'), padding: 0, borderRadius: radius('lg') }}
          >
            <View accessibilityElementsHidden style={{ width: 56, flexShrink: 0 }}>
              <Cover
                src={props.image}
                title={props.title}
                variant="compact-poster"
                fit={props.fit}
                height={76}
              />
            </View>
            <View class="flex-1 min-w-0" style={{ gap: space('xxs') }}>
              <UiText role="content-title" lines={2}>
                {props.title}
              </UiText>
              <UiText role="meta" lines={2}>
                {props.subtitle}
              </UiText>
              <If when={known()}>
                <MediaProgress position={props.position} duration={props.duration} />
              </If>
            </View>
          </CardRoot>
        </CardContent>
        <If when={props.onDetail}>
          <CardFooter>
            <Button
              size="sm"
              variant="ghost"
              testID={props.testID ? `${props.testID}-detail` : undefined}
              onPress={() => props.onDetail?.()}
              ref={(ref) => props.detailButtonRef?.(ref)}
              accessibilityLabel="选集与详情"
              icon="chevron-right"
            >
              {'选集与详情'}
            </Button>
          </CardFooter>
        </If>
      </Card>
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
      class="relative overflow-hidden bg-cinema"
      style={{
        minHeight: props.detail ? DETAIL_CARD_MIN_HEIGHT : CARD_MIN_HEIGHT,
        borderRadius: radius('xl'),
      }}
    >
      <View class="absolute right-0 top-0 bottom-0 w-[48%]">
        <Cover
          src={props.image}
          title={props.title}
          variant="feature"
          class="w-full h-full rounded-none"
        />
        <Canvas
          class="absolute inset-0"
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
          class="line-clamp-2"
        >
          {props.title}
        </Text>
        <Text
          style={{ fontSize: textSize('title'), lineHeight: textLineHeight('title') }}
          class="text-cinema-muted"
        >
          {props.meta}
        </Text>
        <If when={props.description}>
          <Text
            style={{
              fontSize: textSize('content-title'),
              lineHeight: textLineHeight('content-title'),
            }}
            class="text-cinema-foreground line-clamp-2"
          >
            {props.description}
          </Text>
        </If>
        <View class="items-start">{props.children}</View>
        <If when={props.footer}>
          <Text
            style={{ fontSize: textSize('title'), lineHeight: textLineHeight('title') }}
            class="text-cinema-muted"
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
}) {
  const filled = () => props.surface === 'card';
  const background = () => (props.selected ? 'bg-accent' : 'bg-muted/30');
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
          class="flex-row items-center shrink-0"
          style={{ gap: space('xs') }}
          accessibilityElementsHidden
        >
          <UiText role={filled() ? 'meta' : 'body'} tone="muted">
            查看详情
          </UiText>
          <Icon icon={ChevronRight} class="text-muted-foreground" size={token('icon-size-sm')} />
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
        accessibilityLabel={props.label ?? '记录'}
        accessibilityDescription="查看详情"
        onPress={() => props.onPress?.()}
        style={rowStyle()}
        class={`flex-row items-center hover:bg-muted active:bg-border ${filled() ? background() : 'border border-transparent border-b-border'} ${focusRingClass(4)}`}
      >
        {body()}
      </CardRoot>
    </If>
  );
}
