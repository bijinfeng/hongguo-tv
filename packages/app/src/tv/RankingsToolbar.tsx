import { t } from 'nsh/i18n';
import { Button, Skeleton } from 'nsh-ui';
import {
  ChoiceList,
  controlMetrics,
  SidePanel,
  SkeletonRegion,
  space,
  textLineHeight,
  tvFocusClass,
  tvSpace,
  UiText,
} from '../../../ui/src/tv';
import { Scroll, signal, Text, View, type ViewRef } from 'nsh';
import { Icon } from 'nsh-icon';
import { ChevronRight } from 'nsh-icon-lucide';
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
};

function RankingGroupSelector(props: RankingGroupSelectorProps) {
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

/** Every selector owns a panel; the TV rail scrolls independently of the results. */
export function RankingsToolbar(props: {
  groups: RankingChoices[];
  collection: string;
  active: boolean;
  onChange: (group: string, value: string) => void;
  onSource: (restore: () => void) => void;
  onNavigate: () => void;
  onPrimary: (ref: ViewRef) => void;
}) {
  return (
    <Scroll
      testID='ranking-filters'
      class='flex-1 min-h-0 rounded-xl bg-surface-subtle'
      contentStyle={{ gap: tvSpace('heading'), padding: tvSpace('heading') }}
    >
      <Each of={props.groups} key={(group) => group.id}>
        {(group) => (
          <RankingGroupSelector
            group={group()}
            collection={props.collection}
            active={props.active}
            onChange={props.onChange}
            onSource={props.onSource}
            onNavigate={props.onNavigate}
            onPrimary={props.onPrimary}
          />
        )}
      </Each>
    </Scroll>
  );
}

/** Loading uses the same bounded remote filter rail. */
export function RankingsToolbarSkeleton() {
  const rows = [0, 1, 2];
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
                style={{ width: '100%', height: 36 }}
              />
            </View>
          )}
        </Each>
      </Scroll>
    </SkeletonRegion>
  );
}
