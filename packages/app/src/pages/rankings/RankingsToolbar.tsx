import { t } from 'nsh/i18n';
import { Skeleton } from 'nsh-longbridge';
import { Button } from 'nsh-longbridge';
import {
  ChoiceList,
  controlMetrics,
  LabeledChoiceList,
  SidePanel,
  SkeletonRegion,
  space,
  textLineHeight,
  tvFocusClass,
  tvSpace,
  UiText,
} from '../../../../ui/src/index';
import { Scroll, signal, Text, View, type ViewRef } from 'nsh';
import { Icon } from 'nsh-icon';
import { ChevronDown, ChevronRight, ChevronUp } from 'nsh-icon-lucide';

import type { RankingChoices } from '../../rankings';

/** The target-owned filter rail geometry; the page keeps the ranking selection itself. */
export interface RankingsToolbarLayout {
  bounded: boolean;
  choiceTarget?: 'tv';
  orientation: 'vertical' | 'horizontal';
  collapse: boolean;
  skeleton: {
    padTop: number;
    padHorizontal: number;
    chipHeight: number;
    showLabel: boolean;
    showToggle: boolean;
  };
}

/**
 * One visible name per selector row. A sub-rank says "子榜" because its upstream label is the
 * parent ranking it narrows; a panel keeps the upstream group name ("总榜", "受众", "题材"),
 * which is the only thing that distinguishes several panel rows from each other.
 */
const dimensionLabel = (group: RankingChoices) =>
  group.dimension === 'rank'
    ? t('rankings.dimension.rank')
    : group.dimension === 'rank_sub'
    ? t('rankings.dimension.subRank')
    : group.label;

type RankingGroupSelectorProps = {
  group: RankingChoices;
  collection: string;
  layout: RankingsToolbarLayout;
  active: boolean;
  onChange: (group: string, value: string) => void;
  onSource: (restore: () => void) => void;
  onNavigate: () => void;
  onPrimary: (ref: ViewRef) => void;
  onMeasureRow: (height: number) => void;
};

function TvRankingGroupSelector(props: RankingGroupSelectorProps) {
  const open = signal(false);
  const refs = new Map<string, ViewRef>();
  let trigger: ViewRef | undefined;
  let collection = props.collection;
  const value = () => props.group.value ?? props.group.options[0]?.id ?? '';
  const chosen = () => props.group.options.find((option) => option.id === value());
  const source = () => {
    const key = props.collection;
    return () => {
      if (props.active && key === props.collection) trigger?.focus();
    };
  };
  return (
    <View
      onLayout={({ bounds }) => props.onMeasureRow(bounds.size.height)}
      style={{ gap: tvSpace('content') }}
    >
      <UiText role='meta' tone='muted' lines={1}>{dimensionLabel(props.group)}</UiText>
      <Button
        testID={`ranking-filter-${encodeURIComponent(props.group.id)}`}
        class={`w-full justify-between ${tvFocusClass()}`}
        variant='outline'
        expanded={open()}
        hasPopup
        disabled={!props.group.options.length}
        accessibilityLabel={`${dimensionLabel(props.group)} · ${chosen()?.label ?? ''}`}
        ref={(ref) => {
          trigger = ref;
          if (props.group.dimension === 'rank') props.onPrimary(ref);
        }}
        onFocus={() => {
          trigger?.reveal({ vertical: 'nearest', animated: false });
          props.onSource(source());
        }}
        onPress={() => {
          props.onNavigate();
          collection = props.collection;
          open.set(true);
        }}
      >
        <Text class='flex-1 min-w-0' style={{ numberOfLines: 1 }}>{chosen()?.label ?? ''}</Text>
        <Icon icon={ChevronRight} size={controlMetrics('md').iconSize} />
      </Button>
      <View class='absolute'>
        <SidePanel
          open={open() && props.active && collection === props.collection}
          title={dimensionLabel(props.group)}
          testID={`ranking-options-${encodeURIComponent(props.group.id)}`}
          onOpenChange={({ open: next }) => open.set(next)}
          onClose={() => open.set(false)}
          initialFocus={() => refs.get(value())?.focus()}
          returnFocus={() => {
            if (props.active && collection === props.collection) trigger?.focus();
          }}
        >
          <ChoiceList
            target='tv'
            orientation='vertical'
            label={dimensionLabel(props.group)}
            testID={`ranking-choice-${encodeURIComponent(props.group.id)}`}
            value={value()}
            items={props.group.options.map((option) => ({ value: option.id, title: option.label }))}
            onOptionRef={(id, ref) => refs.set(id, ref)}
            onOptionFocus={(ref) => ref.reveal({ vertical: 'center', animated: false })}
            onNavigate={props.onNavigate}
            onChange={(next) => {
              if (!props.active || collection !== props.collection) return;
              props.onNavigate();
              props.onChange(props.group.id, next);
              collection = props.collection;
              props.onSource(source());
              open.set(false);
            }}
          />
        </SidePanel>
      </View>
    </View>
  );
}

/** One filter row: the shared labelled option list, with this page's focus and reveal behaviour. */
function RankingGroupSelector(props: RankingGroupSelectorProps) {
  if (props.layout.bounded) return <TvRankingGroupSelector {...props} />;
  const refs = new Map<string, ViewRef>();
  let row: ViewRef | undefined;
  const primaryFor = (group: RankingChoices) => {
    // Collapsed upstream state has no value: the first option is the one in effect.
    const first = group.options[0]?.id;
    return group.value === undefined ? first : group.value;
  };
  /** A restore only reaches a live collection: a superseded ranking may not steal the focus. */
  const restoreFor = (value: string) => {
    const collection = props.collection;
    return () => {
      if (props.active && collection === props.collection) refs.get(value)?.focus();
    };
  };
  return (
    <View
      ref={(ref) => {
        row = ref;
      }}
      onLayout={({ bounds }) => props.onMeasureRow(bounds.size.height)}
    >
      <LabeledChoiceList
        target={props.layout.choiceTarget}
        title={dimensionLabel(props.group)}
        orientation={props.layout.orientation}
        label={props.group.label}
        value={props.group.value ?? props.group.options[0]?.id ?? ''}
        items={props.group.options.map((option) => ({ value: option.id, title: option.label }))}
        testID={`ranking-choice-${encodeURIComponent(props.group.id)}`}
        onNavigate={props.onNavigate}
        onOptionRef={(value, ref) => {
          refs.set(value, ref);
          if (props.group.dimension === 'rank' && value === primaryFor(props.group)) {
            props.onPrimary(ref);
          }
        }}
        onOptionFocus={() => row?.reveal({ vertical: 'nearest', animated: false })}
        restoreFor={restoreFor}
        onSource={(restore) => props.onSource(restore)}
        onChange={(value) => props.onChange(props.group.id, value)}
      />
    </View>
  );
}

/**
 * Named filter rows with a height budget so the entry list keeps the remaining space.
 *
 * A ranking can carry dozens of panel groups, so only the first three are shown until the reader
 * asks for the rest. The toggle stays on its own line under the rows and reports how many
 * choices are active in the hidden groups, because a collapsed group keeps its selection.
 *
 * TV keeps all groups in a dedicated scroll lane beside the entries.
 */
export function RankingsToolbar(props: {
  groups: RankingChoices[];
  collection: string;
  layout: RankingsToolbarLayout;
  active: boolean;
  height: number;
  rowHeight: number;
  gap: number;
  /** Groups shown before the reader asks for the rest. */
  visible: number;
  canExpand: boolean;
  expanded: boolean;
  /** Choices active in the groups the collapsed view hides. */
  hiddenChoices: number;
  onExpandedChange: (expanded: boolean) => void;
  onChange: (group: string, value: string) => void;
  onSource: (restore: () => void) => void;
  onNavigate: () => void;
  onPrimary: (ref: ViewRef) => void;
  onMeasureRow: (id: string, height: number) => void;
}) {
  const collapsed = () => !props.expanded && props.canExpand;
  /** Only the groups the reader asked for are measured and rendered. */
  const shown = () =>
    props.layout.collapse && collapsed() ? props.groups.slice(0, props.visible) : props.groups;
  const rows = () => (
    <Each of={shown()} key={(group) => group.id}>
      {(group) => (
        <RankingGroupSelector
          group={group()}
          collection={props.collection}
          layout={props.layout}
          active={props.active}
          onChange={props.onChange}
          onSource={props.onSource}
          onNavigate={props.onNavigate}
          onPrimary={props.onPrimary}
          onMeasureRow={(height) => props.onMeasureRow(group().id, height)}
        />
      )}
    </Each>
  );
  /**
   * The options wrap instead of scrolling sideways, so no long category row hides behind a
   * horizontal scrollbar. Collapsed, the few rows render at their own height; expanded, the
   * group list gets the page's bounded budget as a vertical scroller so a dense ranking cannot
   * push its entries off the page.
   */
  const scrolled = () => props.height > 0;
  if (props.layout.bounded) {
    return (
      <Scroll
        testID='ranking-filters'
        class='flex-1 min-h-0 rounded-xl bg-surface-subtle'
        contentStyle={{ gap: tvSpace('heading'), padding: tvSpace('heading') }}
      >
        {rows()}
      </Scroll>
    );
  }
  return (
    <View class='rounded-xl bg-surface-subtle' style={{ flexShrink: 0 }}>
      <If
        when={scrolled()}
        else={
          <View
            testID='ranking-filters'
            style={{ gap: props.gap, paddingHorizontal: space('md'), paddingVertical: space('xs') }}
          >
            {rows()}
          </View>
        }
      >
        <Scroll
          testID='ranking-filters'
          style={{ height: props.height, flexGrow: 0 }}
          contentStyle={{
            gap: props.gap,
            paddingHorizontal: space('md'),
            paddingVertical: space('xs'),
          }}
        >
          {rows()}
        </Scroll>
      </If>
      <If when={props.canExpand}>
        <View
          class={`flex-row items-center ${
            collapsed() && props.hiddenChoices > 0 ? 'justify-between' : 'justify-end'
          }`}
          style={{ paddingHorizontal: space('md'), paddingBottom: space('xs') }}
        >
          <If when={collapsed() && props.hiddenChoices > 0}>
            <UiText role='meta' tone='muted' lines={1}>
              {t('rankings.filters.selectedCount', { count: props.hiddenChoices })}
            </UiText>
          </If>
          <Button
            testID='ranking-filters-toggle'
            size='sm'
            variant='outline'
            expanded={props.expanded}
            selected={props.expanded}
            accessibilityHint={props.hiddenChoices
              ? t('rankings.filters.collapsedHint', { count: props.hiddenChoices })
              : t('rankings.filters.showMoreHint')}
            onFocus={() => props.onSource(() => {})}
            onPress={() => {
              props.onNavigate();
              props.onExpandedChange(!props.expanded);
            }}
            accessibilityLabel={props.expanded
              ? t('rankings.filters.collapse')
              : t('rankings.filters.expand')}
          >
            {props.expanded ? t('rankings.filters.collapse') : t('rankings.filters.expand')}
            <Icon icon={props.expanded ? ChevronUp : ChevronDown} />
          </Button>
        </View>
      </If>
    </View>
  );
}

/** Filter rows keep their shape while the first response is unknown: three collapsed rows. */
export function RankingsToolbarSkeleton(props: {
  layout: RankingsToolbarLayout;
  rowHeight: number;
}) {
  const rows = [0, 1, 2];
  const layout = props.layout;
  const rowHeight = Math.max(props.rowHeight, 38);
  const widths = [
    [72, 64, 56, 68],
    [72, 64],
    [72, 64],
  ];
  if (layout.bounded) {
    return (
      <SkeletonRegion
        label={t('rankings.filters.loading')}
        testID='ranking-filters-pending'
        class='flex-1 min-h-0 rounded-xl bg-surface-subtle'
      >
        <Scroll
          class='flex-1 min-h-0'
          contentStyle={{ gap: tvSpace('heading'), padding: tvSpace('heading') }}
        >
          <Each of={rows}>
            {(row) => (
              <View style={{ gap: space('xs') }}>
                <Skeleton style={{ width: 72, height: textLineHeight('meta') }} />
                <Skeleton
                  testID={`ranking-filter-pending-${row()}-value`}
                  style={{ width: '100%', height: layout.skeleton.chipHeight }}
                />
              </View>
            )}
          </Each>
        </Scroll>
      </SkeletonRegion>
    );
  }
  return (
    <SkeletonRegion
      label={t('rankings.filters.loading')}
      testID='ranking-filters-pending'
      class='rounded-xl bg-surface-subtle'
      style={{ flexShrink: 0 }}
    >
      <View
        style={{
          gap: space('xxs'),
          paddingTop: layout.skeleton.padTop,
          paddingBottom: space('xs'),
          paddingHorizontal: layout.skeleton.padHorizontal,
        }}
      >
        <Each of={rows}>
          {(row) => (
            <View class='flex-row flex-wrap items-center gap-2' style={{ minHeight: rowHeight }}>
              <If when={layout.skeleton.showLabel}>
                <Skeleton style={{ width: 72, height: 14 }} />
              </If>
              <Each of={widths[row()]}>
                {(width) => (
                  <Skeleton style={{ width: width(), height: layout.skeleton.chipHeight }} />
                )}
              </Each>
            </View>
          )}
        </Each>
        {/* The collapsed view's own toggle keeps its line while the groups are unknown. */}
        <If when={layout.skeleton.showToggle}>
          <Skeleton style={{ width: 96, height: 32 }} />
        </If>
      </View>
    </SkeletonRegion>
  );
}
