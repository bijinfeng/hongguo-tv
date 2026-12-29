import { t } from 'nsh/i18n';
import { Button, Skeleton } from 'nsh-ui';
import { LabeledChoiceList, SkeletonRegion, space, UiText } from '../../../ui/src/desktop';
import { Scroll, View, type ViewRef } from 'nsh';
import { Icon } from 'nsh-icon';
import { ChevronDown, ChevronUp } from 'nsh-icon-lucide';
import type { RankingChoices } from '../rankings';
import { rankingDimensionLabel as dimensionLabel } from '../pages/rankings/model';

type RankingGroupSelectorProps = {
  group: RankingChoices;
  collection: string;
  active: boolean;
  onChange: (group: string, value: string) => void;
  onSource: (restore: () => void) => void;
  onNavigate: () => void;
  onPrimary: (ref: ViewRef) => void;
  onMeasureRow: (height: number) => void;
};

/** One filter row: the shared labelled option list, with this page's focus and reveal behaviour. */
function RankingGroupSelector(props: RankingGroupSelectorProps) {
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
        title={dimensionLabel(props.group)}
        orientation='horizontal'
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

export function RankingsToolbar(props: {
  groups: RankingChoices[];
  collection: string;
  active: boolean;
  height: number;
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
  const shown = () => collapsed() ? props.groups.slice(0, props.visible) : props.groups;
  const rows = () => (
    <Each of={shown()} key={(group) => group.id}>
      {(group) => (
        <RankingGroupSelector
          group={group()}
          collection={props.collection}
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

/** The first response keeps the three collapsed desktop selector rows in place. */
export function RankingsToolbarSkeleton(props: { rowHeight: number }) {
  const rows = [0, 1, 2];
  const rowHeight = Math.max(props.rowHeight, 38);
  const widths = [[72, 64, 56, 68], [72, 64], [72, 64]];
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
          paddingTop: space('xs'),
          paddingBottom: space('xs'),
          paddingHorizontal: space('md'),
        }}
      >
        <Each of={rows}>
          {(row) => (
            <View class='flex-row flex-wrap items-center gap-2' style={{ minHeight: rowHeight }}>
              <Skeleton style={{ width: 72, height: 14 }} />
              <Each of={widths[row()]}>
                {(width) => <Skeleton style={{ width: width(), height: 28 }} />}
              </Each>
            </View>
          )}
        </Each>
      </View>
    </SkeletonRegion>
  );
}
