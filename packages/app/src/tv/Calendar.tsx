import type { Store } from '../store';
import { Calendar as SharedCalendar } from '../pages/Calendar';

/** TV release calendar composition owns the bounded lane and DPAD focus strategy. */
export function Calendar(props: { store: Store }) {
  return (
    <SharedCalendar
      calendar={props.store.calendar}
      reservation={props.store}
      target="tv"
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
