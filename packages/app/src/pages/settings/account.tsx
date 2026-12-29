import type { Store } from '../../store';
import type { Updates } from '../../updates';

/** Data contract only. Each target settings page composes its own account controls. */
export type SettingsAccountProps = {
  store: Store;
  updates?: Updates;
  openLogin?: boolean;
  /** The owning route plus selected panel; omitted only by isolated fixtures. */
  active?: () => boolean;
};
