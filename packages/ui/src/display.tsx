import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
  Progress as OfficialProgress,
  Skeleton as OfficialSkeleton,
  Spinner,
  Button,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
  type IconName,
} from 'nsh-longbridge';
import { Text, View, type JSX, type ViewProps } from 'nsh';
import { t } from 'nsh/i18n';
import {
  focusClass,
  focusTextClass,
  space,
  UiTarget,
  weight,
  type ProductTarget,
} from './foundation';
import { Icon } from 'nsh-icon';
import { Check } from 'nsh-icon-lucide';
import { useErrorToast } from './error-toast';

import {
  textLetterSpacing,
  textLineHeight,
  textSize,
  textWeight,
  type TextRole,
} from './typography';

const INLINE_IMAGE_MIN_HEIGHT = 180;

export function SelectionMark(props: { selected?: boolean; target?: ProductTarget }) {
  const target = UiTarget();
  return (
    <If when={(props.target ?? target()) === 'tv'}>
      <Icon
        icon={Check}
        size={14}
        class={props.selected ? undefined : 'opacity-0'}
        accessibilityElementsHidden
      />
    </If>
  );
}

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
    ? 'text-destructive'
    : tone === 'selected'
      ? 'text-accent-foreground'
      : tone === 'cinema'
        ? 'text-cinema-foreground'
        : tone === 'muted' || (!tone && role === 'meta')
          ? 'text-muted-foreground'
          : 'text-foreground';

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
        }}
        class={`${props.role === 'numeric' ? 'tabular-nums' : ''} ${textTone(props.tone, props.role)} selection:bg-accent ${props.tone === 'error' ? '' : focusTextClass()}`}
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

/** Only a settled status that carries a mark draws one; a plain message keeps the text column. */
const statusIcon = (status?: InlineStatusProps['status']): IconName | undefined =>
  status === 'success' ? 'circle-check' : status === 'error' ? 'triangle-alert' : undefined;

/** Displays a readable state beside the relevant object, with an optional explicit recovery. */
export function InlineStatus(props: InlineStatusProps) {
  // A running task is a busy indicator rather than a notice: the official spinner keeps turning
  // with reduced motion and names itself for screen readers, which the alert's decorative icon
  // cannot express. It stands where the alert's icon would, so the state keeps one shape.
  const loading = () => props.status === 'loading';
  return (
    <Alert
      testID={props.testID}
      variant={props.status === 'error' ? 'destructive' : 'default'}
      role="summary"
      icon={statusIcon(props.status)}
    >
      <AlertDescription
        class={loading() ? 'flex-row items-center' : undefined}
        style={loading() ? { gap: space('sm') } : undefined}
      >
        <If when={loading()}>
          <Spinner size="md" />
        </If>
        {props.message}
      </AlertDescription>
      <If when={props.action}>
        <AlertAction>
          <Button
            class={focusClass()}
            onPress={() => props.action?.onPress()}
            variant="ghost"
            accessibilityLabel={props.action!.label}
          >
            {props.action!.label}
          </Button>
        </AlertAction>
      </If>
    </Alert>
  );
}

/** Legacy message/retry props remain supported while callers adopt explicit title and detail. */
export interface NoticeProps {
  message: string;
  title?: string;
  error?: boolean;
  retry?: () => void;
  retryLabel?: string;
  retryTestID?: string;
  testID?: string;
  /** `cinema` pairs the notice with the dark playback surface it sits on. */
  tone?: 'page' | 'cinema';
}

/** An in-place notice keeps error copy and retry together; it never animates on value changes. */
export function Notice(props: NoticeProps) {
  const cinema = () => props.tone === 'cinema';
  const toastErrors = useErrorToast(
    () => (props.error ? props.message : undefined),
    () => ({ title: props.title, testID: props.testID ? `${props.testID}-toast` : undefined }),
  );
  const retry = () => (
    <Button
      class={focusClass('primary')}
      testID={props.retryTestID}
      onPress={() => props.retry?.()}
      variant={cinema() || toastErrors ? 'ghost' : undefined}
      accessibilityLabel={props.retryLabel ?? t('ui.action.retry')}
    >
      {props.retryLabel ?? t('ui.action.retry')}
    </Button>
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
      <Alert
        testID={props.testID}
        variant={props.error ? 'destructive' : 'default'}
        role="summary"
        icon={props.error ? 'triangle-alert' : undefined}
        iconClass={cinema() && props.error ? 'text-destructive' : undefined}
        class={`shrink-0 min-w-0${cinema() ? ' bg-cinema-control text-cinema-foreground' : ''}`}
      >
        <If when={props.title}>
          <AlertTitle>{props.title}</AlertTitle>
        </If>
        <AlertDescription class={cinema() ? 'text-cinema-foreground' : undefined}>
          {props.message}
        </AlertDescription>
        <If when={props.retry}>
          <AlertAction>{retry()}</AlertAction>
        </If>
      </Alert>
    </If>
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
    <SkeletonRegion testID={props.testID} label={props.label ?? t('ui.skeleton.loadingContent')}>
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
  const target = UiTarget();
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
        class={target() === 'tv' ? 'group-focus/tv-focus:bg-background/20' : undefined}
        indicatorClass={target() === 'tv' ? 'group-focus/tv-focus:bg-background' : undefined}
        accessibilityLabel={props.accessibilityLabel ?? props.label ?? t('ui.progress.label')}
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
    <Item
      testID={props.testID}
      size="md"
      class={props.selected ? 'bg-surface-selected' : 'bg-card'}
    >
      <If when={props.leading}>
        <ItemMedia>{props.leading}</ItemMedia>
      </If>
      <ItemContent>
        <ItemTitle>
          <UiText role="title" tone={props.selected ? 'selected' : 'default'}>
            {props.title}
          </UiText>
        </ItemTitle>
        <If when={props.description}>
          <ItemDescription class="line-clamp-none">
            <UiText role="meta" tone={props.selected ? 'selected' : 'muted'}>
              {props.description}
            </UiText>
          </ItemDescription>
        </If>
      </ItemContent>
      <ItemActions class="flex-wrap">
        {props.children}
        <If when={props.action}>
          <Button
            variant="outline"
            class={focusClass()}
            onPress={() => props.action?.onPress()}
            accessibilityLabel={props.action!.label}
          >
            {props.action!.label}
          </Button>
        </If>
      </ItemActions>
    </Item>
  );
}
