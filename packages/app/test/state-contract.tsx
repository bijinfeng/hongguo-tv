import type { Settings } from '../src/settings';
import type { Store } from '../src/store';

/** Type-only regression contract; target checks compile it without mounting a fixture. */
export function checkReadonlyState(settings: Settings, store: Store) {
  // @ts-expect-error Preferences can change only through persistence-aware actions.
  settings.theme.set('dark');
  // @ts-expect-error Exposed reads cannot be replaced with a different state owner.
  settings.theme = () => 'system';
  // @ts-expect-error Pages report search intent instead of writing the store's signal.
  store.draft.set('query');
  // @ts-expect-error Navigation has one writer in the store.
  store.section.set('home');
  // @ts-expect-error Selection mutations use a named action.
  store.searchSelection.set('id');
}
