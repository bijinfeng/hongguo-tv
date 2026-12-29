import { tvFocusClass, tvFocusTextClass } from './foundation';
import { Icon } from 'nsh-icon';
import { Avatar } from 'nsh-ui';
import { ChevronRight } from 'nsh-icon-lucide';
import { reduceMotion, Text, View, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { CardRoot } from '../card-controls';
import { Cover } from '../content';
import { PosterCard } from './content';
import { UiText } from '../display';
import { border, controlMetrics, radius, space } from '../foundation';

import { motionTokens } from '../motion';
import { textLineHeight, textSize, textWeight } from '../typography';

/** One caller-owned ranking entry; the component never derives a position or fetches content. */
export interface RankingCardProps {
  /** Visible identity, retained in full in the accessible action name. */
  title: string;
  /** Public image URL; missing and failed images retain the readable identity. */
  cover?: string;
  /** Optional description under the identity; the draft clamps it to two lines. */
  subtitle?: string;
  /** Optional source-provided context shown on the title line, e.g. category and tone. */
  metadata?: string;
  /** A real positive integer rank; missing or invalid positions are omitted. */
  rank?: number;
  /**
   * Reserve the rank lane for a row without a position when another row in the same list has one.
   * A board whose rows all lack a position starts its posters at the leading edge instead of
   * leaving an empty column.
   */
  reserveRankLane?: boolean;
  /** Actors use the shared Avatar; drama entries use the shared Cover. */
  kind?: 'actor' | 'drama';
  /** Controlled selection is independent of keyboard focus. */
  selected: boolean;
  /** Visible action text and the last part of the accessible action name. */
  actionLabel: string;
  /** `inline` stacks the action under the copy, as the ranking draft draws it; `none` leaves
   * the whole row as the only affordance and keeps the action in the accessible name. */
  actionPlacement?: 'trailing' | 'inline' | 'none';
  /** Row geometry only: the compact recipe suits dense surfaces and smaller viewports. */
  density?: 'regular' | 'compact';
  presentation?: 'row' | 'poster';
  surface?: 'card';
  width?: number;
  /** Stable identity for input adapters and acceptance selectors. */
  testID: string;
  /** Exposes the whole-row input target for source-focus restoration. */
  buttonRef: (ref: ViewRef) => void;
  /** Reports focus without activating or changing selection. */
  onFocus?: () => void;
  /** Reports one activation; navigation and business effects belong to the caller. */
  onPress: () => void;
}

/** The draft's row rhythm: 20 between lanes, 22 above and below the pair. */
const rows = {
  regular: { lane: 42, cover: 86, height: 116, gap: 20, padding: 22, radius: 8 },
  compact: { lane: 36, cover: 70, height: 94, gap: 12, padding: 14, radius: 6 },
} as const;

/** The copy never shrinks below its own two-line description, so the row's height follows it. */
const MIN_ROW_HEIGHT = { regular: 156, compact: 118 } as const;

/**
 * Ranked media row with one input target and shared pointer, keyboard and remote behavior.
 * Geometry follows the ranking draft: a rank lane, a poster, copy, then the action.
 */
export function RankingCard(props: RankingCardProps) {
  const rank = () =>
    props.rank !== undefined && Number.isInteger(props.rank) && props.rank > 0
      ? props.rank
      : undefined;
  const row = () => rows[props.density ?? 'regular'];
  const inline = () => props.actionPlacement === 'inline';
  const card = () => props.surface === 'card';
  const subtitleTone = () => (props.selected ? 'selected' : 'muted');
  const accessibleLabel = () => {
    const position = rank();
    if (position === undefined) {
      return t('ui.ranking.actionLabel', { title: props.title, action: props.actionLabel });
    }
    return t('ui.ranking.actionLabelRanked', {
      rank: position,
      title: props.title,
      action: props.actionLabel,
    });
  };
  const accessibleDescription = () => {
    if (props.subtitle && props.metadata) {
      return t('ui.ranking.description', {
        subtitle: props.subtitle,
        metadata: props.metadata,
      });
    }
    return props.subtitle || props.metadata || undefined;
  };
  const posterCaption = () => {
    const position = rank();
    if (position === undefined) return props.metadata || undefined;
    return props.metadata
      ? t('ui.ranking.posterCaptionWithMeta', { rank: position, metadata: props.metadata })
      : t('ui.ranking.posterCaption', { rank: position });
  };
  const action = () => (
    <View class='flex-row items-center shrink-0' style={{ gap: controlMetrics().gap }}>
      <UiText
        role={card() ? 'meta' : 'body'}
        tone={props.selected ? 'selected' : card() ? 'muted' : 'default'}
      >
        {props.actionLabel}
      </UiText>
      <Icon
        icon={ChevronRight}
        class={`${
          props.selected ? 'text-accent-foreground' : 'text-foreground'
        } ${tvFocusTextClass()}`}
      />
    </View>
  );
  return (
    <If
      when={props.presentation === 'poster'}
      else={
        <CardRoot
          ref={(ref) => props.buttonRef(ref)}
          testID={props.testID}
          accessibilityLabel={accessibleLabel()}
          accessibilityDescription={accessibleDescription()}
          selected={props.selected}
          onFocus={props.onFocus}
          onPress={props.onPress}
          class={`flex-row items-center border-b-border ${tvFocusClass('row')} ${
            props.selected
              ? 'bg-surface-selected'
              : card()
              ? 'bg-surface-subtle hover:bg-surface-hover active:bg-surface-active'
              : 'bg-transparent hover:bg-surface-hover active:bg-surface-active'
          }`}
          style={{
            minHeight: MIN_ROW_HEIGHT[props.density ?? 'regular'],
            paddingVertical: row().padding,
            gap: row().gap,
            paddingHorizontal: card() ? space('md') : 0,
            borderRadius: card() ? radius('xl') : undefined,
            borderTopWidth: 0,
            borderRightWidth: 0,
            borderBottomWidth: card() ? 0 : border,
            borderLeftWidth: 0,
            transitionProperty: 'colors',
            transitionDuration: reduceMotion() ? 0 : motionTokens.fast,
          }}
        >
          {/* The lane exists only when the source supplied a real position: an empty lane would read as
          a missing datum and would push the poster off the row's leading edge. */}
          <If when={rank() !== undefined}>
            <View
              accessibilityElementsHidden
              class='shrink-0 items-center'
              style={{ minWidth: row().lane }}
            >
              <Text
                class={`tabular-nums ${
                  props.selected
                    ? 'text-accent-foreground'
                    : (rank() ?? 0) <= 3
                    ? 'text-primary'
                    : 'text-muted-foreground'
                } ${tvFocusTextClass()}`}
                style={{
                  fontSize: textSize('section'),
                  lineHeight: textLineHeight('section'),
                  fontWeight: textWeight('numeric'),
                }}
              >
                {String(rank())}
              </Text>
            </View>
          </If>
          <If when={card() && rank() === undefined && props.reserveRankLane}>
            <View accessibilityElementsHidden style={{ width: row().lane }} />
          </If>
          <View accessibilityElementsHidden class='shrink-0' style={{ width: row().cover }}>
            <If
              when={props.kind === 'actor'}
              else={
                <View
                  style={{
                    height: row().height,
                    borderRadius: row().radius,
                    overflow: 'hidden',
                  }}
                >
                  <Cover
                    src={props.cover}
                    title={props.title}
                    height={row().height}
                    compactPlaceholder={card()}
                    class='w-full'
                  />
                </View>
              }
            >
              {/* The avatar stays in the poster lane so actor and drama rows share one copy spine. */}
              <View class='items-center justify-center' style={{ height: row().height }}>
                <Avatar src={props.cover} name={props.title} size='lg' accessibilityLabel='' />
              </View>
            </If>
          </View>
          <View class='flex-1 min-w-0' style={{ gap: space(card() ? 'xxs' : 'xs') }}>
            <View
              style={{
                display: 'flex',
                flexDirection: 'row',
                flexWrap: 'wrap',
                alignItems: 'baseline',
                columnGap: space('sm'),
                rowGap: space('xxs'),
              }}
            >
              <Text
                class={`${
                  props.selected ? 'text-accent-foreground' : 'text-foreground'
                } ${tvFocusTextClass()}`}
                style={{
                  flexShrink: 1,
                  fontSize: textSize(card() ? 'content-title' : 'title'),
                  lineHeight: textLineHeight(card() ? 'content-title' : 'title'),
                  fontWeight: textWeight(card() ? 'content-title' : 'title'),
                  numberOfLines: 2,
                }}
              >
                {props.title}
              </Text>
              <If when={props.metadata}>
                <UiText role='meta' tone={subtitleTone()} lines={1}>
                  {props.metadata}
                </UiText>
              </If>
            </View>
            <If when={props.subtitle}>
              <UiText role='meta' tone={subtitleTone()} lines={2}>
                {props.subtitle}
              </UiText>
            </If>
            <If when={inline()}>
              <View class='flex-row items-center' style={{ paddingTop: space('xxs') }}>
                {action()}
              </View>
            </If>
          </View>
          <If when={!inline() && props.actionPlacement !== 'none'}>{action()}</If>
        </CardRoot>
      }
    >
      <PosterCard
        density='compact'
        title={props.title}
        cover={props.cover}
        width={props.width}
        caption={posterCaption()}
        selected={props.selected}
        testID={props.testID}
        buttonRef={props.buttonRef}
        onFocus={props.onFocus}
        onPress={props.onPress}
      />
    </If>
  );
}
