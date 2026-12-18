import { expect, test } from 'nsh/test';
import { open } from './open';
import type { ProductTarget } from '../src/foundation';

export function registerFocusTests(entry: string, target: ProductTarget) {
  test('selected navigation and filter labels have no underline on hover or press', async () => {
    for (const colorScheme of ['light', 'dark'] as const) {
      const app = await open(entry, {
        platform: 'macos',
        width: 960,
        height: 1080,
        colorScheme,
        reducedMotion: true,
        network: {},
        clock: {},
      });
      await app.hover('id:focus-nav-discover');
      expect(app.spanStyle('id:focus-nav-discover >> text:发现').underline).toBe(false);
      await app.press('id:focus-nav-discover');
      expect(app.spanStyle('id:focus-nav-discover >> text:发现').underline).toBe(false);
      expect(app.accessibility('id:focus-nav-discover')?.selected).toBe(true);
      await app.hover('id:focus-choice-one');
      expect(app.spanStyle('id:focus-choice-one >> text:都市').underline).toBe(false);
      await app.press('id:focus-choice-two');
      await app.hover('id:focus-choice-two');
      expect(app.spanStyle('id:focus-choice-two >> text:古装').underline).toBe(false);
      expect(app.accessibility('id:focus-choice-two')?.selected).toBe(true);
      app.dispose();
    }
  });
  test('focus inversion preserves selection, skips disabled choices and restores dialog source', async () => {
    for (const colorScheme of ['light', 'dark'] as const) {
      const app = await open(entry, {
        width: 960,
        height: 1080,
        colorScheme,
        reducedMotion: true,
        network: {},
        clock: {},
      });
      const navIdle = app.viewStyle('id:focus-nav-featured')?.backgroundColor;
      expect(navIdle ?? 'transparent').toBe('transparent');
      expect(app.shows('id:focus-nav-featured-current-underline')).toBe(true);
      await app.press('id:focus-reset-nav');
      if (target === 'tv') {
        expect(app.viewStyle('id:focus-nav-featured')?.backgroundColor === navIdle).toBe(false);
      }
      await app.keyboard.press('right');
      expect(app.shows('id:focus-nav-featured-current-underline')).toBe(true);
      expect(app.shows('id:focus-nav-browse-current-underline')).toBe(false);
      await app.keyboard.press('enter');
      await app.waitFor('id:focus-nav-browse-current-underline');
      expect(app.shows('id:focus-nav-featured-current-underline')).toBe(false);
      await app.keyboard.press('end');
      expect(app.shows('id:focus-nav-browse-current-underline')).toBe(true);
      expect(app.shows('id:focus-nav-mine-current-underline')).toBe(false);
      await app.keyboard.press('enter');
      await app.waitFor('id:focus-nav-mine-current-underline');
      await app.keyboard.press('home');
      expect(app.shows('id:focus-nav-mine-current-underline')).toBe(true);
      await app.keyboard.press('enter');
      await app.waitFor('id:focus-nav-featured-current-underline');
      const idle = app.viewStyle('id:focus-choice-two')?.backgroundColor;
      await app.press('id:focus-reset');
      await app.keyboard.press('right');
      expect(app.shows('text:one · true · 0')).toBe(true);
      expect(app.accessibility('id:focus-choice-one')?.selected).toBe(true);
      expect(app.accessibility('id:focus-choice-two')?.selected).toBe(false);
      if (target === 'tv') {
        expect(app.viewStyle('id:focus-choice-two')?.backgroundColor === idle).toBe(false);
        const ink = app.spanStyle('id:focus-choice-two >> text:古装').color;
        expect(ink).toBe(app.viewStyle('id:focus-compositions')?.backgroundColor);
      }
      await app.keyboard.press('enter');
      await app.waitFor('text:two · true · 0');
      expect(app.accessibility('id:focus-choice-two')?.selected).toBe(true);
      await app.keyboard.press('right');
      await app.keyboard.press('enter');
      await app.waitFor('text:one · true · 0');
      await app.press('id:focus-reset-resume');
      if (target === 'tv') {
        const ink = app.viewStyle('id:focus-compositions')?.backgroundColor;
        expect(app.spanStyle('id:focus-resume >> text:续播标题').color).toBe(ink);
        expect(app.spanStyle('id:focus-resume >> text:第 12 集').color).toBe(ink);
      }
      await app.press('id:focus-row');
      await app.waitFor('text:one · true · 1');
      await app.press('id:focus-switch');
      await app.waitFor('text:one · false · 1');
      await app.press('id:focus-dialog-open');
      await app.waitFor('id:focus-dialog-cancel');
      await app.keyboard.press('enter');
      expect(app.shows('id:focus-dialog-cancel')).toBe(false);
      await app.keyboard.press('enter');
      await app.waitFor('id:focus-dialog-cancel');
      await app.keyboard.press('escape');
      expect(app.value('id:focus-readonly')).toBe('春山不负');
      expect(app.shows('id:focus-provider-single-trigger')).toBe(false);
      expect(app.shows('text:单一来源')).toBe(false);
      await app.press('id:focus-provider-trigger');
      await app.press('text:西饭');
      await app.waitFor('text:xifan');
      await app.press('id:focus-provider-trigger');
      await app.keyboard.press('escape');
      expect(app.shows('text:xifan')).toBe(true);
      await app.keyboard.press('enter');
      await app.waitFor('text:红果');
      await app.keyboard.press('escape');
      app.dispose();
    }
  });
}
