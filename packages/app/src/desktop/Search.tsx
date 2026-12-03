import { Search as SharedSearch } from '../pages/Search';

import type { Store } from '../store';

/** Desktop search entry. Search state and request ownership remain shared during migration. */
export function Search(props: { store: Store }) {
  return <SharedSearch store={props.store} layout="desktop" />;
}
