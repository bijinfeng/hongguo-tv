import type { Store } from '../store';
import { Actor as SharedActor } from '../pages/Actor';

export function Actor(props: { store: Store; actorId: string; title: string; active: boolean }) {
  return <SharedActor {...props} />;
}
