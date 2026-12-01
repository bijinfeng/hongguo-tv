import type { Store } from '../store';
import { Discover as SharedDiscover } from '../pages/Discover';

/** Desktop discovery entry. Its controls remain shared until the filter layout is extracted. */
export function Discover(props: { store: Store }) {
  return <SharedDiscover store={props.store} layout="desktop" />;
}
