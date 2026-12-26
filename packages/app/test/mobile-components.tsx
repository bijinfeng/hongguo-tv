import { expect, test } from 'nsh/test';
import { open } from './open';

/** The mobile base-component board lives in BusinessGallery; these tests drive it in the Web harness. */
export function registerMobileComponentTests(artifacts?: string) {
  const openBoard = async (
    options: { colorScheme?: 'light' | 'dark'; reducedMotion?: boolean } = {},
  ) => {
    const app = await open('./Preview.tsx', {
      width: 390,
      height: 1000,
      colorScheme: options.colorScheme ?? 'light',
      reducedMotion: options.reducedMotion ?? true,
      network: 'live',
    });
    await app.waitFor('id:preview-business');
    await app.press('id:preview-business');
    await app.waitFor('id:business-gallery');
    await app.press('role:button[手机组件]');
    await app.waitFor('id:mobile-board');
    return app;
  };

  test('mobile base components keep caller-owned state through official controls', async () => {
    const app = await openBoard();
    try {
      // Choice pills: one ink-selected value in the group.
      await app.press('id:mobile-board-chip-city');
      await app.waitUntil(() => app.accessibility('id:mobile-board-chip-city')?.pressed === 'true');
      expect(app.accessibility('id:mobile-board-chip-all')?.pressed).toBe('false');

      // Segmented control and episode grid update their single value.
      await app.press('id:mobile-board-seg-dark');
      await app.waitUntil(() => app.accessibility('id:mobile-board-seg-dark')?.pressed === 'true');
      expect(app.accessibility('id:mobile-board-seg-light')?.pressed).toBe('false');
      await app.press('id:mobile-board-episode-3');
      await app.waitUntil(() => app.accessibility('id:mobile-board-episode-3')?.selected === true);
      expect(app.accessibility('id:mobile-board-episode-2')?.selected).toBe(false);

      // Switch rows keep their controlled value and accessible name.
      expect(app.accessibility('id:mobile-board-switch-autonext')?.checked).toBe('true');
      await app.press('id:mobile-board-switch-autonext');
      await app.waitUntil(() =>
        app.accessibility('id:mobile-board-switch-autonext')?.checked === 'false'
      );

      // Glass sheet opens on the official Sheet, is dismissible, and closes with Escape.
      await app.press('id:mobile-board-open-sheet');
      await app.waitFor('id:mobile-board-sheet');
      await app.keyboard.press('escape');
      await app.waitUntil(() => !app.shows('id:mobile-board-sheet'));

      // Bottom navigation: tapping an item selects it; dragging the capsule switches by release.
      await app.press('id:mobile-board-nav-discover');
      await app.waitUntil(() =>
        app.accessibility('id:mobile-board-nav-discover')?.selected === true
      );
      await app.drag('id:mobile-board-nav-glass', { x: -110, y: 0 });
      await app.waitUntil(() => app.accessibility('id:mobile-board-nav-home')?.selected === true);
      expect(app.accessibility('id:mobile-board-nav-discover')?.selected).toBe(false);

      // Classic keeps the same tab semantics without glass.
      await app.press('id:mobile-board-classic-home');
      await app.waitUntil(() =>
        app.accessibility('id:mobile-board-classic-home')?.selected === true
      );
      expect(app.accessibility('id:mobile-board-classic-discover')?.selected).toBe(false);
    } finally {
      app.dispose();
    }
  }, 120_000);

  test('mobile base components board renders in both appearances', async () => {
    for (const colorScheme of ['light', 'dark'] as const) {
      const app = await openBoard({ colorScheme });
      try {
        expect(app.shows('id:mobile-board-brand')).toBe(true);
        expect(app.shows('id:mobile-board-nav-glass')).toBe(true);
        if (artifacts) await app.screenshot(`${artifacts}/components-${colorScheme}.png`);
      } finally {
        app.dispose();
      }
    }
  }, 120_000);
}
