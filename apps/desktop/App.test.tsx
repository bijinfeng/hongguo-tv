import {
  registerApplicationTests,
  registerAccountTests,
  registerSettingsTests,
  registerBrowsingTests,
  registerLibraryTests,
  registerPlaybackTests,
  registerWatchStatisticsTests,
  registerNativeStartupTests,
} from '@hongguo/app/testing';

registerApplicationTests('desktop', './HttpFixture.tsx');
registerLibraryTests();
registerPlaybackTests();
registerWatchStatisticsTests();

registerBrowsingTests('desktop', './HttpFixture.tsx');

registerNativeStartupTests();

import { registerTitleBarTests, registerTopbarTests } from '@hongguo/app/testing';
registerTitleBarTests();
// The desktop title bar's own row: the brand and the search field, checked against the product
// entry rather than a fixture of the bar alone.
registerTopbarTests('./HttpFixture.tsx');

import { registerUpdateTests } from '@hongguo/app/testing';
registerUpdateTests();

import { registerCalendarTests } from '@hongguo/app/testing';
registerCalendarTests();

import { registerCalendarBackTests } from '@hongguo/app/testing';
registerCalendarBackTests();

import { registerRankingsTests } from '@hongguo/app/testing';
registerRankingsTests();
import { registerRadarTests } from '@hongguo/app/testing/radar';
registerRadarTests();

import { registerLibraryLifecycleTests } from '@hongguo/app/testing';
registerLibraryLifecycleTests();

registerAccountTests('desktop', './HttpFixture.tsx');
registerSettingsTests('desktop', './HttpFixture.tsx');

import { registerDiagnosticsTests } from '@hongguo/app/testing';
registerDiagnosticsTests();
import { registerTargetShellTests } from '@hongguo/app/testing';
registerTargetShellTests('desktop', './HttpFixture.tsx');
