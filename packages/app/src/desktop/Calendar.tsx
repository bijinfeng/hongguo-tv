import { Calendar as SharedCalendar } from '../pages/Calendar';
import { PageScroll } from './PageScroll';
import { posterGap, posterGrid } from '../shell/poster-grid';
import { ProviderFilter, space } from '../../../ui/src/index';

import type { Store } from '../store';

/** Desktop release calendar composition owns the page scroll and pointer layout. */
export function Calendar(props: { store: Store }) {
  return (
    <SharedCalendar
      calendar={props.store.calendar}
      reservation={props.store}
      layout={{
        page: true,
        columns: () => posterGrid().columns,
        columnWidth: () => posterGrid().cardWidth,
        cardWidth: (columnWidth) => columnWidth,
        rowGap: posterGap(),
        cardGap: posterGap(),
        rowPadding: 0,
        captionLines: 2,
        descriptionLines: 4,
        skeletonWidth: 180,
        frame: ({ body, capture, scroll, scrollRef }) => (
          <PageScroll
            testID='release-calendar'
            top={space('lg')}
            gap={space('md')}
            onScrollSettled={capture}
            pagination={scroll}
            scrollRef={scrollRef}
          >
            {body()}
          </PageScroll>
        ),
      }}
      active={props.store.activePage('calendar')}
      onOpen={props.store.open}
      onSource={props.store.rememberSource}
      onNavigate={props.store.noteFocusIntent}
      focusGuard={props.store.focusGuard}
      onRegisterBack={props.store.registerCalendarBack}
      onPrimary={(ref) => props.store.primaryRef('calendar', ref)}
      sourceFilter={
        <ProviderFilter
          value={props.store.calendar.provider()}
          items={props.store.pageProviderOptions('calendar')}
          onChange={(value) => props.store.setPageProvider('calendar', value)}
          testID='calendar-provider'
          showSingle
          onSource={props.store.rememberSource}
          onNavigate={props.store.noteFocusIntent}
        />
      }
    />
  );
}
