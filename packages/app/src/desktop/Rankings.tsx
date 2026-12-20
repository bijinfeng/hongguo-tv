import { Rankings as SharedRankings, type RankingsLayout } from '../pages/Rankings';
import { PageScroll } from './PageScroll';
import { RANKING_ROW_SAFE } from '../pages/rankings/layout';
import { ProviderFilter, space } from '../../../ui/src/index';

import type { Store } from '../store';

/** Desktop ranking geometry: one wide row per entry inside the page scroll. */
export const desktopRankingsLayout: RankingsLayout = {
  bounded: false,
  rowExtra: 8,
  list: {
    columns: () => 1,
    columnWidth: (width) => width,
    cardWidth: (columnWidth) => columnWidth,
    listStyle: { marginHorizontal: -RANKING_ROW_SAFE },
    estimatedRow: () => 138,
    contentGap: 0,
    controlsClass: 'w-full gap-6',
    slotClass: 'flex-1',
    presentation: 'row',
    actionPlacement: 'trailing',
    surface: 'card',
    pending: 'rows',
  },
  toolbar: {
    bounded: false,
    orientation: 'horizontal',
    collapse: true,
    skeleton: {
      padTop: space('xs'),
      padHorizontal: space('md'),
      chipHeight: 28,
      showLabel: true,
      showToggle: false,
    },
  },
  frame: ({ title, toolbar, state, results, capture, scroll, pageRef, onHeight }) => (
    <PageScroll
      testID='rankings-page'
      top={space('lg')}
      bottom={space('2xl')}
      gap={space('sm')}
      onViewportLayout={onHeight}
      // Only a settled gesture costs a layout read; the page owns the scroll.
      onScrollSettled={capture}
      pagination={scroll}
      scrollRef={pageRef}
    >
      {title}
      {toolbar}
      {state}
      {results}
    </PageScroll>
  ),
};

/** Desktop ranking composition keeps the wide table and pointer scrolling contract. */
export function Rankings(props: { store: Store }) {
  return (
    <SharedRankings
      rankings={props.store.rankings}
      layout={desktopRankingsLayout}
      active={props.store.activePage('rankings')}
      onOpen={props.store.open}
      onActor={props.store.openActor}
      onSource={props.store.rememberSource}
      onNavigate={props.store.noteFocusIntent}
      focusGuard={props.store.focusGuard}
      onPrimary={(ref) => props.store.primaryRef('rankings', ref)}
      sourceFilter={
        <ProviderFilter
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
