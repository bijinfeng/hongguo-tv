import { Icon } from 'nsh-icon';
import { Button } from 'nsh-ui';
import { ChevronRight } from 'nsh-icon-lucide';
import { fontScale, type JSX, reduceMotion, signal, Text, token, View, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { controlMetrics, radius, space } from '../foundation';
import { textLineHeight, textSize, textWeight } from '../typography';
import { CardRoot } from '../card-controls';
import { compactPosterMaxWidth, Cover, posterCoverHeight } from '../content';
import { MediaProgress, UiText } from '../display';
import { tvFocusClass } from './foundation';
import { SelectionMark } from './selection-mark';

const CONTINUE_CARD_MIN_HEIGHT = 170;
const CONTINUE_CARD_COVER_WIDTH = 108;
const CONTINUE_CARD_INSET = 20;
const POSTER_FALLBACK_HEIGHT = 352;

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
      class={`group ${
        compact() ? 'border-transparent' : 'flex-1'
      } ${'focus:outline-0 focus:ring-0 focus-visible:outline-0 focus-visible:ring-0'}`}
    >
      <View
        testID={`${props.testID}-focus-art`}
        class={`relative w-full ${reduceMotion() ? '' : 'transition-transform duration-100'} ${
          focused()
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
            // The viewport caps the cover to fit its text and surrounding controls; compact
            // cards keep their portrait ratio whenever the cap leaves it intact.
            posterCoverHeight(
              props.width ?? 180,
              props.availableHeight !== undefined && props.availableHeight > 0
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
        <If when={props.selected}>
          <View class='absolute top-2 right-2 bg-foreground text-background rounded-full p-1'>
            <SelectionMark selected />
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
  children?: JSX.Element;
}) {
  return (
    <View
      testID={props.testID}
      class={`grow flex-row items-center bg-surface-subtle ${
        props.interactive
          ? `hover:bg-surface-hover active:bg-surface-active ${''}`
          : ''
      }`}
      style={{ paddingRight: space('xs'), borderRadius: radius('xl') }}
    >
      {props.children}
    </View>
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
                class={tvFocusClass()}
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
      >
        <CardRoot
          ref={props.buttonRef}
          testID={props.testID}
          onPress={props.onPress}
          onFocus={() => resumeFocused.set(true)}
          onBlur={() => resumeFocused.set(false)}
          accessibilityLabel={props.accessibilityLabel}
          class={`flex-1 min-w-0 self-stretch flex-row items-center bg-transparent ${
            tvFocusClass('row')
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
            class={`shrink-0 hover:bg-transparent ${tvFocusClass('icon')}`}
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
        } ${tvFocusClass('row')}`}
      >
        {body()}
      </CardRoot>
    </If>
  );
}
