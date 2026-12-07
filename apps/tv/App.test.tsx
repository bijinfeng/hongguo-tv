import {
  registerApplicationTests,
  registerAccountTests,
  registerSettingsTests,
  registerBrowsingTests,
  registerLayoutContractTests,
  registerDiagnosticsHostTests,
  registerTargetShellTests,
} from '@hongguo/app/testing';
import type { TestMode } from '@hongguo/app/testing/host';

/**
 * The TV entry's native-only run: `pnpm ui:test` proves the shared page behavior on the Web
 * host, so every suite here runs in `native` mode and its `shared(...)` declarations are
 * reported as skipped. A local `nsh test` without a mode still runs both halves.
 */
const mode: TestMode = 'native';
import { registerDetailExtrasStateTests } from '@hongguo/app/testing/detail-extras-state-tests';
import { registerHistoryManagementTests } from '@hongguo/app/testing/history-management';
import { registerSeasonPickerTests } from '@hongguo/app/testing/season-picker';
import { registerSeasonDetailTests } from '@hongguo/app/testing/season-detail';
import { registerSeasonsTests } from '@hongguo/app/testing/seasons';
import { registerDateChoiceTests } from '@hongguo/ui/testing';
import { registerRadarTableTests } from '@hongguo/ui/testing/radar-table';
import { registerRankingCardTests } from '@hongguo/ui/testing/ranking-card';
import { registerSeasonChoiceTests } from '@hongguo/ui/testing/season-choice';
import { expect, open, test } from 'nsh/test';

// One entry per product: every suite the TV build owns runs here, in one file, so the test
// runner opens one app at a time instead of one per suite. The Web entry (`pnpm ui:test`)
// owns the target-neutral UI suites; only host-specific behavior stays in this native entry.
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
registerAccountTests('tv', './HttpFixture.tsx', { mode });
registerSettingsTests('tv', './HttpFixture.tsx', mode);
// The TV shell's token-owned geometry, read from the real app rather than a prototype.
registerLayoutContractTests('./HttpFixture.tsx', mode);
// Diagnostics reporting is a TV change: the host channel is granted in this app's nsh.json.
registerDiagnosticsHostTests();
registerTargetShellTests('tv', './HttpFixture.tsx', mode);

registerDateChoiceTests('./Preview.tsx', 'tv');
registerDetailExtrasStateTests('./Preview.tsx', 'tv', mode);
registerHistoryManagementTests('./Preview.tsx', 'tv', undefined, mode);
registerRadarTableTests('./Preview.tsx', 'tv');
registerRankingCardTests('./Preview.tsx', 'tv');
registerSeasonChoiceTests('./Preview.tsx', 'tv');
registerSeasonPickerTests('./Preview.tsx', 'tv', mode);
registerSeasonDetailTests('./Preview.tsx', mode);
registerSeasonsTests('./Preview.tsx', mode);

test('thousand-episode browsing retains playing identity and cannot activate the locked final item', async () => {
  const app = await open('./EpisodeGridPreview.tsx', {
    width: 960,
    height: 540,
    reducedMotion: true,
    network: {},
  });
  // TV lays the ranges on the row, so the last of 42 is one press away. The old trigger walked a
  // list; a per-range target also proves the row stays reachable at a thousand episodes.
  await app.press('id:episode-range-41');
  await app.waitFor('id:player-episode-999');
  expect(app.shows('text:playing:1 · selected:0')).toBe(true);
  expect(app.enabled('id:player-episode-1000')).toBe(false);
  await app.press('id:player-episode-999');
  await app.waitFor('text:playing:1 · selected:999');
  await app.press('外部切至第500集');
  await app.waitFor('id:player-episode-500');
  expect(app.shows('text:playing:500 · selected:999')).toBe(true);
  app.dispose();
});

const collectionOptions = {
  width: 1100,
  height: 800,
  platform: 'macos' as const,
  reducedMotion: true,
  clock: {},
  network: {},
};
const collectionEntry = './PosterCollectionPreview.tsx';

test('a new collection starts at its first item even when it reuses the previous item IDs', async () => {
  for (const grid of [false, true]) {
    const app = await open(collectionEntry, collectionOptions);
    if (grid) await app.press('网格');
    await app.scroll('id:collection-list', 7500);
    await app.waitFor('id:drama-5047');
    expect(app.layout('id:drama-5047')!.clipped).toBe(false);
    await app.press('切换集合');
    await app.waitFor('id:drama-5000');
    // List cells may stay mounted outside the viewport; verify where the reader actually lands.
    const viewport = app.layout('id:collection-list')!;
    const first = app.layout('id:drama-5000')!;
    const last = app.layout('id:drama-5047');
    expect(first.clipped).toBe(false);
    expect(grid ? first.y >= viewport.y : first.x >= viewport.x).toBe(true);
    expect(
      !last ||
        (grid ? last.y >= viewport.y + viewport.height : last.x >= viewport.x + viewport.width),
    ).toBe(true);
    app.dispose();
  }
});

test('shelf virtualizes later content and restores its exact identity after reorder', async () => {
  const app = await open(collectionEntry, collectionOptions);
  await app.scroll('id:collection-list', 7500);
  await app.waitFor('id:drama-5047');
  await app.press('id:drama-5047');
  await app.waitFor('text:opened:5047 · primary:0');
  await app.press('重排');
  await app.press('返回集合');
  await app.wait(100);
  await app.keyboard.press('enter');
  await app.waitFor('text:opened:5047 · primary:0');
  app.dispose();
});

test('grid reflow returns to identity and removed targets fall back to a survivor or entry', async () => {
  const app = await open(collectionEntry, collectionOptions);
  await app.press('网格');
  await app.press('id:drama-5007');
  await app.press('缩窄区域');
  await app.press('返回集合');
  await app.wait(100);
  await app.keyboard.press('enter');
  await app.waitFor('text:opened:5007 · primary:0');
  await app.press('删除当前作品');
  await app.press('返回集合');
  await app.wait(100);
  await app.keyboard.press('enter');
  await app.waitFor('text:opened:5008 · primary:0');
  await app.press('清空作品');
  await app.press('返回集合');
  await app.wait(100);
  await app.keyboard.press('enter');
  await app.waitFor('text:opened:none · primary:1');
  app.dispose();
});

test('appended shelf pages stay reachable and newer intent cancels queued source recovery', async () => {
  const app = await open(collectionEntry, collectionOptions);
  await app.press('追加一页');
  await app.scroll('id:collection-list', 11000);
  await app.waitFor('id:drama-6023');
  await app.press('id:drama-6023');
  await app.press('返回但选择入口');
  await app.wait(100);
  await app.keyboard.press('enter');
  await app.waitFor('text:opened:none · primary:1');
  expect(app.requests()).toEqual([]);
  app.dispose();
});
