import { Pages as SharedPages } from '../shell/Pages';
import { Browse } from './Browse';

import type { Store } from '../store';
import type { Updates } from '../updates';

/** Desktop composition seam. Route state and business ownership remain shared during migration. */
export function Pages(props: { store: Store; updates?: Updates }) {
  return (
    <SharedPages
      store={props.store}
      updates={props.updates}
      browse={<Browse store={props.store} />}
    />
  );
}
