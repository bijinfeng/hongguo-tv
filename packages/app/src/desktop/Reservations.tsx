import { Reservations as SharedReservations } from '../pages/Reservations';

import type { Store } from '../store';

export function Reservations(props: { store: Store }) {
  return <SharedReservations store={props.store} />;
}
