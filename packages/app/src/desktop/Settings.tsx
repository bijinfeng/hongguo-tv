import { SettingsPage } from '../pages/SettingsPage';

import type { Store } from '../store';
import type { Updates } from '../updates';

export function Settings(props: { store: Store; updates?: Updates }) {
  return <SettingsPage store={props.store} updates={props.updates} tv={false} />;
}
