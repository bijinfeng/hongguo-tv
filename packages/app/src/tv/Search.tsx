import type { Store } from '../store';
import { Search as SharedSearch } from '../pages/Search';

/** TV search entry. The remote editor/result pane remains the next extraction seam. */
export function Search(props: { store: Store }) {
  return <SharedSearch store={props.store} layout="tv" />;
}
