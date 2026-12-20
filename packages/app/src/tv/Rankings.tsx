import { Rankings as SharedRankings, type RankingsLayout } from '../pages/Rankings';
import { fontScale, View } from 'nsh';
import { rankingCardWidth, rankingColumns, rankingGutter } from '../pages/rankings/RankingsList';
import {
  compactPosterWidth,
  posterCoverHeight,
  ProviderFilter,
  tvSpace,
} from '../../../ui/src/index';

import type { Store } from '../store';

/** TV ranking geometry: poster columns in the entries lane, filters in their own rail. */
export const tvRankingsLayout: RankingsLayout = {
  bounded: true,
  rowExtra: 4,
  list: {
    columns: (width) => rankingColumns(width),
    columnWidth: (width, columns) => rankingCardWidth(width, columns, rankingGutter('poster')),
    cardWidth: (columnWidth) => compactPosterWidth(columnWidth),
    listStyle: { width: '100%' },
    estimatedRow: (columnWidth) => posterCoverHeight(columnWidth) + 76,
    contentGap: 4,
    controlsClass: 'w-full items-stretch gap-4',
    controlsGap: 16,
    slotClass: 'flex-1 flex-col',
    presentation: 'poster',
    actionPlacement: 'none',
    pending: 'poster',
  },
  toolbar: {
    bounded: true,
    choiceTarget: 'tv',
    orientation: 'vertical',
    collapse: false,
    skeleton: {
      padTop: 0,
      padHorizontal: 0,
      chipHeight: 36,
      showLabel: false,
      showToggle: false,
    },
  },
  frame: ({ title, toolbar, state, results, onHeight }) => (
    <View
      testID='rankings-page'
      onLayout={({ bounds }) => onHeight(bounds.size.height)}
      class='flex-1 min-h-0'
      style={{
        gap: tvSpace('heading'),
      }}
    >
      {title}
      <View class='flex-1 min-h-0 flex-row' style={{ gap: tvSpace('page') }}>
        <View class='min-h-0' style={{ width: fontScale() >= 1.25 ? 216 : 176, flexShrink: 0 }}>
          {toolbar}
        </View>
        <View class='flex-1 min-h-0' style={{ gap: tvSpace('heading') }}>
          {state}
          {results}
        </View>
      </View>
    </View>
  ),
};

/** TV ranking composition keeps the row focus model and remote-sized columns. */
export function Rankings(props: { store: Store }) {
  return (
    <SharedRankings
      rankings={props.store.rankings}
      layout={tvRankingsLayout}
      active={props.store.activePage('rankings')}
      onOpen={props.store.open}
      onActor={props.store.openActor}
      onSource={props.store.rememberSource}
      onNavigate={props.store.noteFocusIntent}
      focusGuard={props.store.focusGuard}
      onPrimary={(ref) => props.store.primaryRef('rankings', ref)}
      sourceFilter={
        <ProviderFilter
          target='tv'
          value={props.store.rankings.provider()}
          items={props.store.pageProviderOptions('rankings')}
          onChange={(value) => props.store.setPageProvider('rankings', value)}
          testID='rankings-provider'
          showSingle
          onSource={props.store.rememberSource}
          onNavigate={props.store.noteFocusIntent}
        />
      }
    />
  );
}
