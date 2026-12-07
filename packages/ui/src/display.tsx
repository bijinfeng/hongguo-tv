import { Icon } from 'nsh-icon';
import {
  Spinner as OfficialSpinner,
  Progress as OfficialProgress,
  Skeleton as OfficialSkeleton,
  Button,
  ThemeScope,
} from 'nsh-longbridge';
import { Check, CircleAlert } from 'nsh-icon-lucide';
import { Text, View, signal, token, type JSX, type ViewProps, type ViewRef } from 'nsh';
import { controlMetrics, radius, space, weight } from './foundation';
import { useErrorToast } from './error-toast';

import {
  textLetterSpacing,
  textLineHeight,
  textSize,
  textWeight,
  type TextRole,
} from './typography';

const INLINE_MIN_WIDTH = 360;
const INLINE_IMAGE_MIN_HEIGHT = 180;

export type { TextRole } from './typography';
/** Semantic foregrounds; consumers cannot supply fonts or colors. */
export type TextTone = 'default' | 'muted' | 'error' | 'selected' | 'cinema';
/** Shared text owns typography; callers own its content and surrounding layout. */
export interface UiTextProps {
  role?: TextRole;
  tone?: TextTone;
  children?: JSX.Element;
  lines?: number;
  selectable?: boolean;
  align?: 'start' | 'center' | 'end';
  /** Overrides the role's default heading level; a draft that names another element h1 uses it. */
  accessibilityLevel?: number;
  testID?: string;
  /** Optional emphasis for labels whose semantic role stays body-sized. */
  weight?: 'regular' | 'strong';
}

const textTone = (tone?: TextTone, role?: TextRole) =>
  tone === 'error'
    ? 'destructive'
    : tone === 'selected'
      ? 'accent-foreground'
      : tone === 'cinema'
        ? 'cinema-foreground'
        : tone === 'muted' || (!tone && role === 'meta')
          ? 'muted-foreground'
          : 'foreground';

/** Renders one shared text role, retaining system font scaling and native selection. */
export function UiText(props: UiTextProps) {
  return (
    <View selectable={props.selectable} class="min-w-0">
      <Text
        testID={props.testID}
        role={
          ['display', 'page', 'section', 'title'].includes(props.role ?? '') ? 'header' : undefined
        }
        accessibilityLevel={
          // Only `page` is a page heading by default; `display` is the featured title inside a
          // hero and sits one level below, so a page never exposes two level-1 headings. A draft
          // that marks another element h1 overrides the default explicitly (the TV home hero).
          props.accessibilityLevel ??
          (props.role === 'page'
            ? 1
            : props.role === 'display'
              ? 2
              : props.role === 'section'
                ? 2
                : props.role === 'title'
                  ? 3
                  : undefined)
        }
        style={{
          fontSize: textSize(props.role),
          lineHeight: textLineHeight(props.role),
          letterSpacing: textLetterSpacing(props.role),
          fontWeight:
            props.weight === 'strong'
              ? weight.strong()
              : props.weight === 'regular'
                ? weight.regular()
                : textWeight(props.role),
          numberOfLines: props.lines ?? 0,
          textAlign: props.align ?? 'start',
          color: token(textTone(props.tone, props.role)),
        }}
        class={`${props.role === 'numeric' ? 'tabular-nums' : ''} selection:bg-accent`}
      >
        {props.children}
      </Text>
    </View>
  );
}

/** Inline feedback retains the caller's result and its recovery action. */
export interface InlineStatusProps {
  message: string;
  status?: 'info' | 'loading' | 'success' | 'error';
  action?: { label: string; onPress: () => void };
  testID?: string;
}

/** Displays a readable state beside the relevant object, with an optional explicit recovery. */
export function InlineStatus(props: InlineStatusProps) {
  return (
    <View
      testID={props.testID}
      style={{ minHeight: controlMetrics().height, gap: space('sm') }}
      class="flex-row flex-wrap items-center"
    >
      <If
        when={props.status === 'loading'}
        else={
          <If when={props.status === 'success' || props.status === 'error'}>
            <Icon
              icon={props.status === 'error' ? CircleAlert : Check}
              class={props.status === 'error' ? 'text-destructive' : 'text-foreground'}
            />
          </If>
        }
      >
        <OfficialSpinner />
      </If>
      <Text
        android={{ accessibilityLiveRegion: 'polite' }}
        style={{ fontSize: textSize(), lineHeight: textSize() * 1.5 }}
        class={props.status === 'error' ? 'text-destructive' : 'text-foreground'}
      >
        {props.message}
      </Text>
      <If when={props.action}>
        <Button
          onPress={() => props.action?.onPress()}
          variant="ghost"
          accessibilityLabel={props.action!.label}
        >
          {props.action!.label}
        </Button>
      </If>
    </View>
  );
}

/** Legacy message/retry props remain supported while callers adopt explicit title and detail. */
export interface NoticeProps {
  message: string;
  title?: string;
  error?: boolean;
  retry?: () => void;
  retryLabel?: string;
  testID?: string;
  /** `cinema` pairs the notice with the dark playback surface it sits on. */
  tone?: 'page' | 'cinema';
}

/** An in-place notice keeps error copy and retry together; it never animates on value changes. */
export function Notice(props: NoticeProps) {
  const width = signal(Infinity);
  const inline = () => width() >= INLINE_MIN_WIDTH;
  const cinema = () => props.tone === 'cinema';
  const toastErrors = useErrorToast(
    () => (props.error ? props.message : undefined),
    () => ({ title: props.title, testID: props.testID ? `${props.testID}-toast` : undefined }),
  );
  const retry = () => (
    <ThemeScope appearance={cinema() ? 'dark' : undefined}>
      <Button
        onPress={() => props.retry?.()}
        variant={cinema() || toastErrors ? 'ghost' : undefined}
        accessibilityLabel={props.retryLabel ?? '重试'}
      >
        {props.retryLabel ?? '重试'}
      </Button>
    </ThemeScope>
  );
  return (
    <If
      when={!toastErrors || !props.error}
      else={
        <If when={props.retry}>
          <View testID={props.testID} class="items-start shrink-0">
            {retry()}
          </View>
        </If>
      }
    >
      <View
        testID={props.testID}
        onLayout={({ bounds }) => {
          if (bounds.size.width > 0) width.set(bounds.size.width);
        }}
        style={{
          gap: space('md'),
          paddingHorizontal: space('lg'),
          paddingVertical: space('md'),
          borderRadius: radius('xl'),
        }}
        class={`${inline() ? 'flex-row items-center' : 'items-start'} shrink-0 w-full min-w-0 ${cinema() ? 'bg-cinema-control' : 'bg-muted'}`}
      >
        <If when={props.error}>
          <Icon icon={CircleAlert} class="text-destructive" />
        </If>
        <View class={`${inline() ? 'flex-1' : 'w-full'} min-w-0`} style={{ gap: space('xxs') }}>
          <If when={props.title}>
            <UiText role="body" tone={cinema() ? 'cinema' : undefined}>
              {props.title}
            </UiText>
          </If>
          <Text
            android={{ accessibilityLiveRegion: 'polite' }}
            style={{
              fontSize: textSize(props.title ? 'meta' : 'body'),
              lineHeight: textLineHeight(props.title ? 'meta' : 'body'),
              fontWeight: textWeight(props.title ? 'meta' : 'body'),
            }}
            class={
              cinema()
                ? 'text-cinema-foreground'
                : props.error && !props.title
                  ? 'text-destructive'
                  : 'text-muted-foreground'
            }
          >
            {props.message}
          </Text>
        </View>
        <If when={props.retry}>{retry()}</If>
      </View>
    </If>
  );
}

/** A next step for an empty or failed region, without removing surrounding controls. */
export interface EmptyProps {
  title: string;
  description?: string;
  /** An icon constant from `nsh-icon-lucide`. It sits in a ring at the block's head, so an empty
   * region names its own subject instead of reading as a failed one. */
  icon?: string;
  error?: boolean;
  action?: {
    label: string;
    onPress: () => void;
    /** The action's own selector and focus handle, for a page that has to restore focus to it. */
    testID?: string;
    buttonRef?: (ref: ViewRef) => void;
  };
  testID?: string;
}

/** Explains what is missing and, when available, offers one recovery action. */
export function Empty(props: EmptyProps) {
  // The ring is the same mark the signed-out pages use, so "nothing here yet" looks the same
  // wherever a reader meets it, whether the cause is a filter, an account or a new library.
  const markSide = () => controlMetrics().height + space('lg');
  return (
    <View
      testID={props.testID}
      style={{
        minHeight: INLINE_IMAGE_MIN_HEIGHT,
        paddingVertical: space('lg'),
        paddingHorizontal: space('md'),
        gap: space('sm'),
      }}
      class="items-center justify-center"
    >
      <If when={props.error}>
        <Icon icon={CircleAlert} class="text-muted-foreground" />
      </If>
      <If when={!!props.icon && !props.error}>
        <View
          class="rounded-full border border-border items-center justify-center shrink-0"
          style={{ width: markSide(), height: markSide() }}
        >
          <Icon icon={props.icon!} class="text-muted-foreground" size={token('icon-size-lg')} />
        </View>
      </If>
      <UiText role="body" align="center">
        {props.title}
      </UiText>
      <If when={props.description}>
        <UiText role="meta" align="center">
          {props.description}
        </UiText>
      </If>
      <If when={props.action}>
        <Button
          variant="outline"

          testID={props.action!.testID}
          ref={props.action!.buttonRef}
          onPress={() => props.action?.onPress()}
          accessibilityLabel={props.action!.label}
        >
          {props.action!.label}
        </Button>
      </If>
    </View>
  );
}

/** Placeholder geometry for pending product content, drawn by official skeletons. */
export interface ContentSkeletonProps {
  variant?: 'text' | 'result' | 'poster';
  label?: string;
  testID?: string;
}

/** Preserves the expected content geometry and exposes one loading announcement. */
export function ContentSkeleton(props: ContentSkeletonProps) {
  return (
    <SkeletonRegion testID={props.testID} label={props.label ?? '正在加载内容'}>
      <If when={props.variant === 'poster'}>
        <OfficialSkeleton style={{ height: INLINE_IMAGE_MIN_HEIGHT }} />
      </If>
      <If when={props.variant === 'result'}>
        <OfficialSkeleton style={{ width: 72, height: 96 }} />
      </If>
      <If when={props.variant !== 'poster'}>
        <View style={{ gap: space('md') }}>
          <Each of={['68%', '88%', '44%']}>
            {(width) => (
              <OfficialSkeleton
                style={{ width: width() as `${number}%`, height: textSize('body') }}
              />
            )}
          </Each>
        </View>
      </If>
    </SkeletonRegion>
  );
}

/** One loading region: inert blocks with a single busy announcement. */
export interface SkeletonRegionProps {
  /** Read once when the region appears, e.g. “正在加载精选内容”. */
  label: string;
  testID?: string;
  class?: string;
  style?: ViewProps['style'];
  children?: JSX.Element;
}

/** Groups placeholder blocks so the region is announced once and never steals focus. */
export function SkeletonRegion(props: SkeletonRegionProps) {
  return (
    <View
      accessible
      accessibilityLabel={props.label}
      accessibilityState={{ busy: true }}
      testID={props.testID}
      class={props.class}
      style={props.style}
    >
      {props.children}
    </View>
  );
}

/** Determinate input is value/max; position/duration are retained for existing playback consumers. */
export interface MediaProgressProps {
  value?: number;
  max?: number;
  label?: string;
  /** Names a progress bar whose visible context is supplied by its owner. */
  accessibilityLabel?: string;
  detail?: string;
  indeterminate?: boolean;
  position?: number;
  duration?: number;
  testID?: string;
}

/** Native range semantics and bounded motion; unknown totals never produce a percentage. */
export function MediaProgress(props: MediaProgressProps) {
  const max = () => props.max ?? props.duration ?? 100;
  const value = () => props.value ?? props.position;
  const unknown = () =>
    props.indeterminate ??
    (value() === undefined ||
      !Number.isFinite(max()) ||
      max() <= 0 ||
      (props.position !== undefined && props.duration === undefined && props.value === undefined));
  const percentage = () =>
    !unknown() && Number.isFinite(value())
      ? Math.min(100, Math.max(0, (value()! / max()) * 100))
      : 0;
  return (
    <View testID={props.testID} style={{ gap: space('sm') }}>
      <If when={props.label}>
        <View class="flex-row flex-wrap items-center justify-between" style={{ gap: space('md') }}>
          <UiText>{props.label}</UiText>
          <If when={!unknown()}>
            <UiText role="meta">{`${Math.round(percentage())}%`}</UiText>
          </If>
        </View>
      </If>
      <OfficialProgress
        accessibilityLabel={props.accessibilityLabel ?? props.label ?? '进度'}
        value={percentage()}
        indeterminate={unknown()}
      />
      <If when={props.detail}>
        <UiText role="meta">{props.detail}</UiText>
      </If>
    </View>
  );
}

/** A stable row frame; domain actions and data remain with its caller. */
export interface ResultRowProps {
  title: string;
  description?: string;
  leading?: JSX.Element;
  children?: JSX.Element;
  action?: { label: string; onPress: () => void };
  selected?: boolean;
  testID?: string;
}

/** Gives identity, copy and trailing actions consistent lanes without nesting press targets. */
export function ResultRow(props: ResultRowProps) {
  return (
    <View
      testID={props.testID}
      style={{ padding: space('md'), gap: space('md'), borderRadius: radius('xl') }}
      class={`flex-row items-center ${props.selected ? 'bg-accent' : 'bg-card'}`}
    >
      {props.leading}
      <View class="flex-1 min-w-0" style={{ gap: space('xs') }}>
        <UiText role="title" tone={props.selected ? 'selected' : 'default'}>
          {props.title}
        </UiText>
        <If when={props.description}>
          <UiText role="meta">{props.description}</UiText>
        </If>
      </View>
      <View class="flex-row flex-wrap items-center" style={{ gap: space('sm') }}>
        {props.children}
        <If when={props.action}>
          <Button
            variant="outline"

            onPress={() => props.action?.onPress()}
            accessibilityLabel={props.action!.label}
          >
            {props.action!.label}
          </Button>
        </If>
      </View>
    </View>
  );
}
