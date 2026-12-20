import { expect } from 'nsh/test';
import { open } from './open';
import { hostTests, type TestMode } from './host-tests';

/** TV episode-grid and collection fixtures mounted through the TV SuitePreview entry. */
export function registerTvCollectionTests(
  entry = './SuitePreview.tsx',
  mode: TestMode = 'all',
) {
  const { shared } = hostTests(mode);

  shared(
    'thousand-episode browsing retains playing identity and cannot activate the locked final item',
    async () => {
      const app = await open(entry, {
        width: 960,
        height: 540,
        reducedMotion: true,
        network: {},
        host: { params: { preview: 'episode-grid' } },
      });
      // TV lays the 30-episode ranges on the row, so the last of 34 is one press away. The old
      // trigger walked a list; a per-range target also proves the row stays reachable at a thousand
      // episodes.
      await app.press('id:episode-range-33');
      await app.waitFor('id:player-episode-999');
      expect(app.shows('text:playing:1 · selected:0')).toBe(true);
      expect(app.enabled('id:player-episode-1000')).toBe(false);
      await app.press('id:player-episode-999');
      await app.waitFor('text:playing:1 · selected:999');
      await app.press('外部切至第500集');
      await app.waitFor('id:player-episode-500');
      expect(app.shows('text:playing:500 · selected:999')).toBe(true);
      app.dispose();
    },
  );

  const collectionOptions = {
    width: 1100,
    height: 800,
    platform: 'macos' as const,
    reducedMotion: true,
    clock: {},
    network: {},
    host: { params: { preview: 'poster-collection' } },
  };

  shared(
    'a new collection starts at its first item even when it reuses the previous item IDs',
    async () => {
      for (const grid of [false, true]) {
        const app = await open(entry, collectionOptions);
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
          !last
            || (grid
              ? last.y >= viewport.y + viewport.height
              : last.x >= viewport.x + viewport.width),
        ).toBe(true);
        app.dispose();
      }
    },
  );

  shared(
    'shelf virtualizes later content and restores its exact identity after reorder',
    async () => {
      const app = await open(entry, collectionOptions);
      await app.scroll('id:collection-list', 7500);
      await app.waitFor('id:drama-5047');
      await app.press('id:drama-5047');
      await app.waitFor('text:opened:5047 · primary:0');
      await app.press('重排');
      await app.press('返回集合');
      await app.wait(400);
      await app.keyboard.press('enter');
      await app.waitFor('text:opened:5047 · primary:0');
      app.dispose();
    },
  );

  shared(
    'grid reflow returns to identity and removed targets fall back to a survivor or entry',
    async () => {
      const app = await open(entry, collectionOptions);
      await app.press('网格');
      await app.press('id:drama-5007');
      await app.press('缩窄区域');
      await app.press('返回集合');
      await app.wait(400);
      await app.keyboard.press('enter');
      await app.waitFor('text:opened:5007 · primary:0');
      await app.press('删除当前作品');
      await app.press('返回集合');
      await app.wait(400);
      await app.keyboard.press('enter');
      await app.waitFor('text:opened:5008 · primary:0');
      await app.press('清空作品');
      await app.press('返回集合');
      await app.wait(400);
      await app.keyboard.press('enter');
      await app.waitFor('text:opened:none · primary:1');
      app.dispose();
    },
  );

  shared(
    'appended shelf pages stay reachable and newer intent cancels queued source recovery',
    async () => {
      const app = await open(entry, collectionOptions);
      await app.press('追加一页');
      await app.scroll('id:collection-list', 11000);
      await app.waitFor('id:drama-6023');
      await app.press('id:drama-6023');
      await app.press('返回但选择入口');
      await app.wait(400);
      await app.keyboard.press('enter');
      await app.waitFor('text:opened:none · primary:1');
      expect(app.requests()).toEqual([]);
      app.dispose();
    },
  );
}
