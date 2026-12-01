import type { Store } from '../store';
import { Reservations as SharedReservations } from '../pages/Reservations';
export function Reservations(props: { store: Store }) {
  return <SharedReservations store={props.store} />;
}
