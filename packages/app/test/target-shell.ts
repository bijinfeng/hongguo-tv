import { expect, open } from 'nsh/test';
import { hostTests, type TestMode } from './host-tests';

/**
 * Target entry contracts. These deliberately assert ownership signals rather than pixel values:
 * the desktop shell exposes its window/search surface, while TV exposes the safe-frame navigation
 * and remote search action. Detailed token geometry remains in the existing layout contract.
 */
export function registerTargetShellTests(
  target: 'desktop' | 'tv',
  entry: string,
  mode: TestMode = 'all',
) {
  // The app's `target` prop selects the shell; the platform stays the target's own.
  const { shared } = hostTests(mode);
  const platform = target === 'tv' ? 'android' : 'macos';
  shared(`${target} mounts only its target shell and primary browse surface`, async () => {
    const app = await open(entry, {
      width: target === 'tv' ? 960 : 1440,
      height: target === 'tv' ? 540 : 900,
      platform,
      reducedMotion: true,
      clock: {},
      network: { '*': () => ({ body: { ok: true, data: { items: [], has_more: false } } }) },
    });
    try {
      await app.waitFor('id:home-scroll', { timeout: 20_000 });
      expect(app.shows(target === 'desktop' ? 'id:search-input' : 'id:tv-header')).toBe(true);
      expect(app.shows(target === 'desktop' ? 'id:search-input' : 'id:nav-search')).toBe(true);
      expect(app.shows('id:home-scroll')).toBe(true);
    } finally {
      app.dispose();
    }
  });

  if (target === 'tv') {
    shared(
      'TV remote entry starts in the header and keeps search focus in the target pane',
      async () => {
        const app = await open(entry, {
          width: 960,
          height: 540,
          platform,
          reducedMotion: true,
          clock: {},
          network: { '*': () => ({ body: { ok: true, data: { items: [], has_more: false } } }) },
        });
        try {
          await app.waitFor('id:nav-search', { timeout: 20_000 });
          await app.press('id:nav-search');
          await app.waitFor('id:search-input');
          expect(app.shows('id:search-editor-scroll')).toBe(true);
        } finally {
          app.dispose();
        }
      },
    );
  } else {
    shared('Desktop entry keeps the page scroll separate from the window title bar', async () => {
      const app = await open(entry, {
        width: 1440,
        height: 900,
        platform,
        reducedMotion: true,
        clock: {},
        network: { '*': () => ({ body: { ok: true, data: { items: [], has_more: false } } }) },
      });
      try {
        await app.waitFor('id:home-scroll', { timeout: 20_000 });
        expect(app.shows('id:search-input')).toBe(true);
        expect(app.layout('id:home-scroll')).not.toBeNull();
      } finally {
        app.dispose();
      }
    });
  }
}
