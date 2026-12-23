import { expect } from 'nsh/test';
import { open } from './open';
import { hostTests, type TestMode } from './host-tests';
import { TITLE_BAR_HEIGHT } from '../src/desktop/title-bar-metrics';

/**
 * The title bar contract that can be checked without a real window: one shared height, and no
 * reserved width when the platform reports no window controls (a browser, or a system title bar
 * still visible). A browser draws the app's own controls; a native host reports the platform's
 * insets instead, and dragging and control hit areas are verified there.
 */
export function registerTitleBarTests(entry = './Preview.tsx', mode: TestMode = 'all') {
  // The two Web-host rows prove the shared content row; the native host adds the control insets.
  const { shared } = hostTests(mode);
  shared(
    'title bar keeps one height, draws its own controls, and reserves no width on Web',
    async () => {
      const app = await open(entry, {
        platform: 'web',
        width: 1180,
        height: 780,
        colorScheme: 'light',
        reducedMotion: true,
        network: {},
        host: { params: { preview: 'title-bar' } },
      });
      expect(app.shows('id:titlebar-brand')).toBe(true);
      expect(app.shows('id:window-controls')).toBe(true);
      const texts = app.texts();
      expect(texts).toContain(String(TITLE_BAR_HEIGHT));
      expect(texts.filter((text) => text === '0').length).toBe(2);
      app.dispose();
    },
  );

  shared('title bar renders the same content row in both themes', async () => {
    for (const colorScheme of ['light', 'dark'] as const) {
      const app = await open(entry, {
        platform: 'web',
        width: 1180,
        height: 780,
        colorScheme,
        reducedMotion: true,
        network: {},
        host: { params: { preview: 'title-bar' } },
      });
      expect(app.shows('id:titlebar-content')).toBe(true);
      expect(app.texts()).toContain(String(TITLE_BAR_HEIGHT));
      app.dispose();
    }
  });
}

/** Run on a native desktop host: its controls arrive after the component mounts. */
export function registerTitleBarHostTests(
  entry: string,
  artifacts: string,
  mode: TestMode = 'all',
) {
  const { native } = hostTests(mode);
  for (const colorScheme of ['light', 'dark'] as const) {
    for (const [width, height] of [
      [1180, 780],
      [1440, 1000],
    ]) {
      native(`title bar clears native window controls in ${colorScheme} at ${width}`, async () => {
        const app = await open(entry, {
          width,
          height,
          colorScheme,
          network: {},
          host: { params: { preview: 'title-bar' } },
        });
        const area = () => {
          const report = app.texts().find((text) => text.startsWith('titlebar-area:'));
          return report
            ? (JSON.parse(report.slice('titlebar-area:'.length)) as {
              left: number;
              right: number;
              insetLeft: number;
              insetRight: number;
              contentLeft: number;
              contentRight: number;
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
          // The row lands where the app publishes its insets: the system's own area plus the
          // gap the bar keeps on that side, which is the rail's gutter on a free leading edge.
          expect(content!.x).toBe(area()!.contentLeft);
          expect(width - content!.x - content!.width).toBe(area()!.contentRight);
          expect(area()!.insetLeft).toBeGreaterThanOrEqual(area()!.left);
          expect(content!.clipped).toBe(false);
        } finally {
          await app.screenshot(`${artifacts}/titlebar-${colorScheme}-${width}.png`);
          app.dispose();
        }
      });
    }
  }
}
