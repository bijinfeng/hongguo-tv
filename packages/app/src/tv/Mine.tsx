import { Mine as SharedMine } from '../pages/Mine';

import type { Store } from '../store';

/** TV mine composition owns the category panel and remote focus order. */
export function Mine(props: { store: Store }) {
  return <SharedMine store={props.store} />;
}
