import { expect, open, test } from 'nsh/test';
import { TITLE_BAR_HEIGHT } from '../src/desktop/TitleBar';

/**
 * The title bar contract that can be checked without a real window: one shared height, and no
 * reserved width when the platform reports no window controls (a browser, or a system title bar
 * still visible). The bar itself is native, so dragging and control hit areas are verified on a
 * real host instead.
 */
export function registerTitleBarTests(entry = './TitleBarStatePreview.tsx') {
  test('title bar keeps one height and reserves nothing when no controls are reported', async () => {
    const app = await open(entry, {
      platform: 'web',
      width: 1180,
      height: 780,
      colorScheme: 'light',
      reducedMotion: true,
      network: {},
    });
    expect(app.shows('id:titlebar-brand')).toBe(true);
    const texts = app.texts();
    expect(texts).toContain(String(TITLE_BAR_HEIGHT));
    expect(texts.filter((text) => text === '0').length).toBe(2);
    app.dispose();
  });

  test('title bar renders the same content row in both themes', async () => {
    for (const colorScheme of ['light', 'dark'] as const) {
      const app = await open(entry, {
        platform: 'web',
        width: 1180,
        height: 780,
        colorScheme,
        reducedMotion: true,
        network: {},
      });
      expect(app.shows('id:titlebar-content')).toBe(true);
      expect(app.texts()).toContain(String(TITLE_BAR_HEIGHT));
      app.dispose();
    }
  });
}

/** Run on a native desktop host: its controls arrive after the component mounts. */
export function registerTitleBarHostTests(entry: string, artifacts: string) {
  for (const colorScheme of ['light', 'dark'] as const)
    for (const [width, height] of [
      [1180, 780],
      [1440, 1000],
    ])
      test(`title bar clears native window controls in ${colorScheme} at ${width}`, async () => {
        const app = await open(entry, { width, height, colorScheme, network: {} });
        const area = () => {
          const report = app.texts().find((text) => text.startsWith('titlebar-area:'));
          return report
            ? (JSON.parse(report.slice('titlebar-area:'.length)) as {
                left: number;
                right: number;
                insetLeft: number;
                insetRight: number;
              })
            : undefined;
        };
        try {
          await app.setViewport(width, height);
          expect(app.window('main').state()?.contentBounds.size.width).toBe(width);
          await app.waitUntil(() => !!area() && area()!.left + area()!.right > 0);
          const content = app.layout('id:titlebar-content');
          expect(content).not.toBeNull();
          expect(content!.x).toBeGreaterThanOrEqual(area()!.left);
          expect(content!.x + content!.width).toBeLessThanOrEqual(width - area()!.right);
          expect(content!.x).toBe(area()!.insetLeft);
          expect(width - content!.x - content!.width).toBe(area()!.insetRight);
          expect(content!.clipped).toBe(false);
        } finally {
          await app.screenshot(`${artifacts}/titlebar-${colorScheme}-${width}.png`);
          app.dispose();
        }
      });
}
