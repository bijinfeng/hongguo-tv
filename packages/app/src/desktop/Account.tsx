import { Account as SharedAccount } from '../pages/Account';

import type { Store } from '../store';

export function Account(props: {
  store: Store;
  openUpdates?: (restore: () => void) => void;
  openNotifications: () => void;
}) {
  return <SharedAccount {...props} tv={false} />;
}
