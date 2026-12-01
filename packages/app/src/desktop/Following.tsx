import type { Store } from '../store';
import { Following as SharedFollowing } from '../pages/Following';
export function Following(props: { store: Store }) {
  return <SharedFollowing store={props.store} />;
}
