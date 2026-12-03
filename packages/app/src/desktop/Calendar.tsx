import { Calendar as SharedCalendar } from '../pages/Calendar';

import type { Store } from '../store';

/** Desktop release calendar composition owns the page scroll and pointer layout. */
export function Calendar(props: { store: Store }) {
  return (
    <SharedCalendar
      calendar={props.store.calendar}
      reservation={props.store}
      target="desktop"
      active={props.store.activePage('calendar')}
      onOpen={props.store.open}
      onSource={props.store.rememberSource}
      onNavigate={props.store.noteFocusIntent}
      focusGuard={props.store.focusGuard}
      onRegisterBack={props.store.registerCalendarBack}
      onPrimary={(ref) => props.store.primaryRef('calendar', ref)}
    />
  );
}
