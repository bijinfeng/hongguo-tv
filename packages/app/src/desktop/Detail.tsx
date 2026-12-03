import { Detail as SharedDetail } from '../pages/Detail';

import type { Drama } from '@hongguo/core-client';
import type { Store } from '../store';

/** Desktop detail composition. Media state and source restoration remain shared. */
export function Detail(props: { drama: Drama; autoplay?: boolean; store: Store; active: boolean }) {
  return <SharedDetail {...props} />;
}
