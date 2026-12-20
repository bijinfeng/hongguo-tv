import {
  registerApplicationTests,
  registerBrowsingTests,
  registerDiagnosticsHostTests,
  registerTargetShellTests,
} from '../../packages/app/test/index';
import type { TestMode } from '../../packages/app/test/host-tests';

/**
 * Shared fixture behavior belongs to `cargo xtask ui test`'s headless suites. `native` selects the
 * remaining product contracts here; it does not request a graphical host.
 */
const mode: TestMode = 'native';
import { expect, test } from 'nsh/test';
import { open } from '../../packages/app/test/open';

// One entry per product: every suite the TV build owns runs here, in one file, so the test
// runner opens one app at a time instead of one per suite. `cargo xtask ui test` owns shared
// fixture behavior; this entry keeps product assembly and host-specific contracts, headless by
// default.
test('TV T0 mixed bridge calls, cancels owner work and releases classes', async () => {
  const taskApp = await open('./T0Probe.tsx', { platform: 'android', clock: {} });
  await taskApp.waitFor('tv-t0-rust');
  await taskApp.waitFor('session-released');
  await taskApp.waitFor('t0-running');
  await taskApp.press('取消任务');
  await taskApp.waitFor('t0-running', { state: 'gone' });
  // Advance beyond the Rust timer's deadline so a late callback cannot pass unnoticed.
  await taskApp.wait(1000);
  expect(taskApp.shows('completed')).toBe(false);

  const completedApp = await open('./T0Probe.tsx', { platform: 'android', clock: {} });
  await completedApp.wait(1000);
  expect(completedApp.shows('completed')).toBe(true);
});

registerApplicationTests('tv', './HttpFixture.tsx', undefined, mode);
registerBrowsingTests('tv', './HttpFixture.tsx', './Preview.tsx', mode);
// Diagnostics reporting is a TV change: the host channel is granted in this app's nsh.json.
registerDiagnosticsHostTests();
registerTargetShellTests('tv', './HttpFixture.tsx', mode);
