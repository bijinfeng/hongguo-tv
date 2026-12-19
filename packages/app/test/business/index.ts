import { registerAccountLibraryStoreTests } from './account-library-store.test';
import { registerAccountStateTests } from './account-state.test';
import { registerCollectionModelTests } from './collection-model.test';
import { registerDetailFavoriteTests } from './detail-favorite.test';
import { registerFocusEventTests } from './focus-events.test';
import { registerFollowClientTests } from './follow-client.test';
import { registerFollowStateTests } from './follow-state.test';
import { registerLayoutGeometryTests } from './layout-geometry.test';
import { registerLibraryProviderTests } from './library-providers.test';
import { registerLibraryOwnerTransitionTests } from './library-owner-transition.test';
import { registerLibraryWriterTests } from './library-writer.test';
import { registerNavigationPolicyTests } from './navigation-policy.test';
import { registerNotificationsClientTests } from './notifications-client.test';
import { registerPlayerWindowTests } from './player-window.test';
import { registerProviderPageScopeTests } from './provider-page-scope.test';
import { registerProviderSearchTests } from './provider-search.test';
import { registerReservationsClientTests } from './reservations-client.test';
import { registerSearchDiscoveryProviderTests } from './search-discovery-provider.test';
import { registerSettingsStateTests } from './settings-state.test';
import { registerTvLayoutTests } from './tv-layout.test';
import { registerUpdatesHostTests } from './updates-host.test';

/** Pure package regressions; the harness imports this once, outside app test discovery. */
export function registerBusinessTests() {
  registerAccountLibraryStoreTests();
  registerAccountStateTests();
  registerCollectionModelTests();
  registerDetailFavoriteTests();
  registerFocusEventTests();
  registerFollowClientTests();
  registerFollowStateTests();
  registerLayoutGeometryTests();
  registerLibraryProviderTests();
  registerLibraryOwnerTransitionTests();
  registerLibraryWriterTests();
  registerNavigationPolicyTests();
  registerNotificationsClientTests();
  registerPlayerWindowTests();
  registerProviderPageScopeTests();
  registerProviderSearchTests();
  registerReservationsClientTests();
  registerSearchDiscoveryProviderTests();
  registerSettingsStateTests();
  registerTvLayoutTests();
  registerUpdatesHostTests();
}
