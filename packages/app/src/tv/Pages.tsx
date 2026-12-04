import { Pages as SharedPages } from '../shell/Pages';
import { Browse } from './Browse';

import type { Store } from '../store';
import type { Updates } from '../updates';

/** TV composition seam. DPAD-specific pages can move here without creating another Store. */
export function Pages(props: { store: Store; updates?: Updates }) {
  return (
    <SharedPages
      store={props.store}
      updates={props.updates}
      browse={<Browse store={props.store} />}
    />
  );
}
