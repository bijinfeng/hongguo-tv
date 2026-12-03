import { Notifications as SharedNotifications } from '../pages/Notifications';

import type { Store } from '../store';

export function Notifications(props: { store: Store }) {
  return <SharedNotifications store={props.store} />;
}
