import { ProviderFilter } from '../../../ui/src/tv';
import { CalendarContent } from './CalendarContent';
import { useTvPresentation } from './presentation';
import type { Store } from '../store';

/** The retained calendar query is shared; the TV presenter owns the lane and remote input. */
export function Calendar(props: { store: Store }) {
  const presentation = useTvPresentation();
  return (
    <CalendarContent
      calendar={props.store.calendar}
      reservation={props.store}
      active={props.store.activePage('calendar')}
      onOpen={props.store.open}
      onSource={props.store.rememberSource}
      onNavigate={props.store.noteFocusIntent}
      focusGuard={props.store.focusGuard}
      onRegisterBack={props.store.registerCalendarBack}
      onPrimary={(ref) => presentation.primaryRef('calendar', ref)}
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
