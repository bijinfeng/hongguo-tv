import type { Store } from '../store';
import { Account as SharedAccount } from '../pages/Account';

export function Account(props: {
  store: Store;
  openUpdates?: (restore: () => void) => void;
  openNotifications: () => void;
}) {
  return <SharedAccount {...props} tv={false} />;
}
