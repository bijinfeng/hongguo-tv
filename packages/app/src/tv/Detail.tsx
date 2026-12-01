import type { Drama } from '@hongguo/core-client';
import type { Store } from '../store';
import { Detail as SharedDetail } from '../pages/Detail';

/** TV detail composition. The remote-specific detail layout can evolve independently. */
export function Detail(props: { drama: Drama; autoplay?: boolean; store: Store; active: boolean }) {
  return <SharedDetail {...props} />;
}
