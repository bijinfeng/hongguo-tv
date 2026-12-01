import type { Store } from '../store';
import { History as SharedHistory } from '../pages/History';
export function History(props: { store: Store }) {
  return <SharedHistory store={props.store} />;
}
