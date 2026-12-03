import { Detail as SharedDetail } from '../pages/Detail';

import type { Drama } from '@hongguo/core-client';
import type { Store } from '../store';

/** TV detail composition. The remote-specific detail layout can evolve independently. */
export function Detail(props: { drama: Drama; autoplay?: boolean; store: Store; active: boolean }) {
  return <SharedDetail {...props} />;
}
