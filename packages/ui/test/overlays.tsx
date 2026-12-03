import { expect, open, test, type OpenOptions } from 'nsh/test';

/** Overlay acceptance options shared by headless and visible-host runs. */
export interface OverlayTestOptions {
  /** Target density, independent of the host operating system. */
  target?: 'desktop' | 'tv';
  host?: 'web';
  /** Native appearance; defaults to the light theme. */
  colorScheme?: 'light' | 'dark';
  /** Run finite transitions when false; defaults to reduced motion. */
  reducedMotion?: boolean;
}

/** Registers public-overlay interaction contracts against the component gallery. */
export function registerOverlayTests(entry: string, options: OverlayTestOptions = {}) {
  const settings = (): OpenOptions => ({
    platform: options.host === 'web' ? 'web' : 'macos',
    width: options.target === 'tv' ? 1920 : 1440,
    height: options.target === 'tv' ? 1080 : 1000,
    colorScheme: options.colorScheme ?? 'light',
    reducedMotion: options.reducedMotion ?? true,
    ...(options.host ? {} : { clock: {} }),
    network: {},
  });

  test('overlay pending confirmation blocks duplicate commits and keeps cancellation available', async () => {
    const app = await open(entry, settings());
    await app.press('id:gallery-sheet-layers');
    await app.press('id:gallery-open-confirm-pending');
    await app.waitFor('id:gallery-confirm-pending');
    expect(app.enabled('id:gallery-confirm-pending-confirm')).toBe(false);
    expect(app.enabled('id:gallery-confirm-pending-cancel')).toBe(true);
    await expect(app.press('id:gallery-confirm-pending-confirm')).rejects.toMatchObject({
      code: 'ERR_NSH_TEST_DISABLED',
    });
    await app.press('id:gallery-confirm-pending-cancel');
    await app.waitFor('id:gallery-confirm-pending', { state: 'gone' });
    app.dispose();
  });

  test('overlay confirmation keeps the dialog open on failure and allows retry', async () => {
    const app = await open(entry, settings());
    await app.press('id:gallery-sheet-layers');
    await app.press('id:gallery-toggle-confirm-failure');
    await app.press('id:gallery-open-confirm');
    await app.press('id:gallery-confirm-confirm');
    await app.waitFor('text:演示操作失败，请重试。');
    expect(app.shows('id:gallery-confirm')).toBe(true);
    expect(app.enabled('id:gallery-confirm-confirm')).toBe(true);
    await app.press('id:gallery-confirm-confirm');
    await app.waitFor('text:记录已移除');
    app.dispose();
  });

  test('business side panel dismisses through Back and recovers its source', async () => {
    const viewport = settings();
    const app = await open(entry, viewport);
    // Set the native window's frame too: open's engine viewport alone can restore the
    // default window size after a modal closes. Both sizes must agree for this geometry test.
    await app.setViewport(viewport.width!, viewport.height!);
    expect(app.layout('id:gallery-root')?.width).toBe(viewport.width);
    await app.press('id:gallery-sheet-layers');
    await app.press('id:gallery-open-panel');
    await app.waitFor('text:共 80 集 · 已完结');
    await app.back();
    await app.waitFor('text:共 80 集 · 已完结', { state: 'gone' });
    await app.wait(32);
    await app.keyboard.press('enter');
    await app.waitFor('text:共 80 集 · 已完结');
    await app.press('id:gallery-panel-close');
    await app.waitFor('text:共 80 集 · 已完结', { state: 'gone' });
    app.dispose();
  });
}
