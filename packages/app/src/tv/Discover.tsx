import { Discover as SharedDiscover } from '../pages/Discover';

import type { Store } from '../store';

/** TV discovery entry. The remote-specific filter layout is the next extraction seam. */
export function Discover(props: { store: Store }) {
  return <SharedDiscover store={props.store} layout="tv" />;
}
