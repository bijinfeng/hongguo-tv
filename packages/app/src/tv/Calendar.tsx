import { Calendar as SharedCalendar } from '../pages/Calendar';
import { View, platform } from 'nsh';
import { tvColumns } from '../shell/tv-layout';
import { compactPosterWidth, ProviderFilter, space } from '@hongguo/ui';

import type { Store } from '../store';

/** TV release calendar composition owns the bounded lane and DPAD focus strategy. */
export function Calendar(props: { store: Store }) {
  return (
    <SharedCalendar
      calendar={props.store.calendar}
      reservation={props.store}
      layout={{
        page: false,
        columns: (width) => tvColumns('collection', width - 12),
        columnWidth: (width, columns) =>
          Math.max(1, (width - 12 - 16 * Math.max(0, columns - 1)) / columns),
        cardWidth: (columnWidth) => compactPosterWidth(columnWidth),
        rowGap: space('xs'),
        cardGap: space('md'),
        rowPadding: space('xxs'),
        density: 'compact',
        captionLines: 1,
        descriptionLines: 2,
        skeletonWidth: 120,
        frame: ({ body }) => (
          <View
            testID="release-calendar"
            class="flex-1"
            style={{
              paddingTop: space('md'),
              paddingHorizontal: platform.os === 'web' ? space('xs') : undefined,
              gap: space('sm'),
            }}
          >
            {body()}
          </View>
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
          target="tv"
          value={props.store.calendar.provider()}
          items={props.store.pageProviderOptions('calendar')}
          onChange={(value) => props.store.setPageProvider('calendar', value)}
          testID="calendar-provider"
          onSource={props.store.rememberSource}
          onNavigate={props.store.noteFocusIntent}
        />
      }
    />
  );
}
