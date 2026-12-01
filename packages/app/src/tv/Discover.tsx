import type { Store } from '../store';
import { Discover as SharedDiscover } from '../pages/Discover';

/** TV discovery entry. The remote-specific filter layout is the next extraction seam. */
export function Discover(props: { store: Store }) {
  return <SharedDiscover store={props.store} layout="tv" />;
}
