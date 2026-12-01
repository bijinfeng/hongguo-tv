import type { Store } from '../store';
import { Mine as SharedMine } from '../pages/Mine';

/** TV mine composition owns the category panel and remote focus order. */
export function Mine(props: { store: Store }) {
  return <SharedMine store={props.store} />;
}
