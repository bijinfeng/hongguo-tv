import { History as SharedHistory } from '../pages/History';

import type { Store } from '../store';

export function History(props: { store: Store }) {
  return <SharedHistory store={props.store} />;
}
