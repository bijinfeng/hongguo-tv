import type { Store } from '../store';
import { Notifications as SharedNotifications } from '../pages/Notifications';
export function Notifications(props: { store: Store }) {
  return <SharedNotifications store={props.store} />;
}
