import { Skeleton } from 'nsh-ui';
import { Icon } from 'nsh-icon';
import { ImageOff } from 'nsh-icon-lucide';
import {
  Canvas,
  fontScale,
  Image,
  type JSX,
  linkedSignal,
  reduceMotion,
  Text,
  token,
  View,
} from 'nsh';
import { t } from 'nsh/i18n';
import { controlMetrics, radius, space } from './foundation';
import { textLineHeight, textSize, textWeight } from './typography';

const POSTER_MIN_HEIGHT = 96;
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
  children?: JSX.Element;
}) {
  return (
    <View
      testID={props.testID}
      class='grow flex-row items-center bg-surface-subtle'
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
