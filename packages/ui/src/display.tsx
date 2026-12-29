import { Progress as OfficialProgress, Skeleton as OfficialSkeleton } from 'nsh-ui';
import { type JSX, Text, View, type ViewProps } from 'nsh';
import { t } from 'nsh/i18n';
import { space, weight } from './foundation';

import {
  textLetterSpacing,
  textLineHeight,
  type TextRole,
  textSize,
  textWeight,
} from './typography';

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
    <View selectable={props.selectable} class='min-w-0'>
      <Text
        testID={props.testID}
        role={['display', 'page', 'section', 'title'].includes(props.role ?? '')
          ? 'header'
          : undefined}
        accessibilityLevel={
          // Only `page` is a page heading by default; `display` is the featured title inside a
          // hero and sits one level below, so a page never exposes two level-1 headings. A draft
          // that marks another element h1 overrides the default explicitly (the TV home hero).
          props.accessibilityLevel
            ?? (props.role === 'page'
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
          fontWeight: props.weight === 'strong'
            ? weight.strong()
            : props.weight === 'regular'
            ? weight.regular()
            : textWeight(props.role),
          numberOfLines: props.lines ?? 0,
          textAlign: props.align ?? 'start',
        }}
        class={`${props.role === 'numeric' ? 'tabular-nums' : ''} ${
          textTone(props.tone, props.role)
        } selection:bg-accent ${
          props.tone === 'error' ? '' : 'group-focus/tv-focus:text-background'
        }`}
      >
        {props.children}
      </Text>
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
  const max = () => props.max ?? props.duration ?? 100;
  const value = () => props.value ?? props.position;
  const unknown = () =>
    props.indeterminate
      ?? (value() === undefined
        || !Number.isFinite(max())
        || max() <= 0
        || (props.position !== undefined && props.duration === undefined
          && props.value === undefined));
  const percentage = () =>
    !unknown() && Number.isFinite(value())
      ? Math.min(100, Math.max(0, (value()! / max()) * 100))
      : 0;
  return (
    <View testID={props.testID} style={{ gap: space('sm') }}>
      <If when={props.label}>
        <View class='flex-row flex-wrap items-center justify-between' style={{ gap: space('md') }}>
          <UiText>{props.label}</UiText>
          <If when={!unknown()}>
            <UiText role='meta'>{`${Math.round(percentage())}%`}</UiText>
          </If>
        </View>
      </If>
      <OfficialProgress
        class='group-focus/tv-focus:bg-background/20'
        indicatorClass='group-focus/tv-focus:bg-background'
        accessibilityLabel={props.accessibilityLabel ?? props.label ?? t('ui.progress.label')}
        value={percentage()}
        indeterminate={unknown()}
      />
      <If when={props.detail}>
        <UiText role='meta'>{props.detail}</UiText>
      </If>
    </View>
  );
}
