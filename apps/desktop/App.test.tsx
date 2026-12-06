import {
  registerAccountTests,
  registerApplicationTests,
  registerBrowsingTests,
  registerCalendarBackTests,
  registerCalendarTests,
  registerDiagnosticsTests,
  registerLibraryLifecycleTests,
  registerNativeStartupTests,
  registerSettingsTests,
  registerTargetShellTests,
  registerTitleBarTests,
  registerTopbarTests,
  registerUpdateTests,
} from '@hongguo/app/testing';
import { registerCategoryTests } from '@hongguo/app/testing/category';
import { registerDetailExtrasStateTests } from '@hongguo/app/testing/detail-extras-state-tests';
import { registerHistoryManagementTests } from '@hongguo/app/testing/history-management';
import { registerRadarTests } from '@hongguo/app/testing/radar';
import { registerLibraryFavoritesTests } from '@hongguo/app/testing/library-favorites';
import { registerRankingsTests } from '@hongguo/app/testing/rankings';

import { registerReservationTests } from '@hongguo/app/testing/reservations';
import { registerSeasonDetailTests } from '@hongguo/app/testing/season-detail';
import { registerSeasonPickerTests } from '@hongguo/app/testing/season-picker';
import { registerSeasonsTests } from '@hongguo/app/testing/seasons';

/**
 * The desktop entry's native-only run.
 *
 * `pnpm ui:test` proves the shared page behavior on the Web host, so this file runs the suites
 * in `host: 'native'` mode: every `shared(...)` declaration is reported as skipped and only the
 * assertions needing the native lifecycle, window controls, host channel or audio stay. A local
 * `nsh test` without the mode runs both halves, which is why the same suites still cover
 * everything outside CI.
 */
const mode = 'native';

registerApplicationTests('desktop', './HttpFixture.tsx', undefined, mode);
registerBrowsingTests('desktop', './HttpFixture.tsx', './Preview.tsx', mode);
registerNativeStartupTests();
registerTitleBarTests('./Preview.tsx', mode);
// The desktop title bar's own row: the brand and the search field, checked against the product
// entry rather than a fixture of the bar alone.
registerTopbarTests('./HttpFixture.tsx', mode);
registerUpdateTests('./Preview.tsx');
registerCalendarTests('./Preview.tsx', mode);
registerCalendarBackTests('./Preview.tsx');
registerRankingsTests('./Preview.tsx', mode);
registerRadarTests('./Preview.tsx', mode);
registerLibraryLifecycleTests('./Preview.tsx');
registerAccountTests('desktop', './HttpFixture.tsx', { mode });
registerSettingsTests('desktop', './HttpFixture.tsx', mode);
registerDiagnosticsTests();
registerTargetShellTests('desktop', './HttpFixture.tsx', mode);

registerCategoryTests('./Preview.tsx', mode);
registerLibraryFavoritesTests('desktop', './HttpFixture.tsx', mode);
registerReservationTests('desktop', './HttpFixture.tsx', mode);
registerDetailExtrasStateTests('./Preview.tsx', 'desktop', mode);
registerHistoryManagementTests('./Preview.tsx', 'desktop', undefined, mode);
registerSeasonPickerTests('./Preview.tsx', 'desktop', mode);
registerSeasonDetailTests('./Preview.tsx', mode);
registerSeasonsTests('./Preview.tsx', mode);
