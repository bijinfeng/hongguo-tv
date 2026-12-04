import { Following as SharedFollowing } from '../pages/Following';

import type { Store } from '../store';

export function Following(props: { store: Store }) {
  return <SharedFollowing store={props.store} />;
}
