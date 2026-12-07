import { Actor as SharedActor } from '../pages/Actor';

import type { Store } from '../store';

export function Actor(props: { store: Store; actorId: string; title: string; active: boolean }) {
  return <SharedActor {...props} />;
}
