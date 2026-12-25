import { expect } from 'nsh/test';
import { open } from './open';
import { hostTests, type TestMode } from './host-tests';
import { sectionLabels } from '../src/sections';
import { registerDesktopLayoutContractTests } from './layout-contract';
import { controlMetrics, space } from '../../ui/src/foundation';

/** Production shell: one brand label and a search field at the official md toolbar size. */

/** Synthetic responses for the shell around a rendered bar; no real account or catalog. */
const ok = (data: unknown) => ({ body: { ok: true, data } });
const fixture = (request: { url: string }) => {
  const path = new URL(request.url).pathname;
  if (path === '/api/v1/library') return ok({ favorites: [], entries: [], owner_id: '' });
  if (path === '/api/v1/account') {
    return ok({ logged_in: false, sync: { state: 'local', pending: 0 }, qr_login_available: true });
  }
  if (path === '/api/v1/search/history' || path === '/api/v1/search/suggestions') {
    return ok({ items: [] });
  }
  if (path === '/api/v1/search/discovery') return ok({ guesses: [], boards: [] });
  return ok({ items: [], has_more: false });
};

export function registerTopbarTests(entry = './App.tsx', mode: TestMode = 'all') {
  const { shared } = hostTests(mode);
  registerDesktopLayoutContractTests(entry, mode);
  shared('the title bar names only the brand before its search field', async () => {
    const app = await open(entry, {
      width: 1180,
      height: 780,
      platform: 'macos',
      reducedMotion: true,
      network: { '*': fixture, 'POST *': () => ok({}) },
    });
    await app.waitFor('id:search-input', { timeout: 20_000 });
    const texts = app.texts();
    // The field's keycap stands at the field's trailing edge, so everything before it is the bar's
    // leading content: the brand, and nothing that repeats the destination the rail already lights.
    const shortcut = texts.indexOf('⌘K');
    expect(shortcut).toBeGreaterThan(0);
    expect(texts.slice(0, shortcut)).toContain('红果短剧');
    for (const label of Object.values(sectionLabels)) {
      expect(texts.slice(0, shortcut)).not.toContain(label);
    }
    expect(app.shows('id:window-edge')).toBe(false);
    app.dispose();
  });

  shared('the title bar search stays centered over the page content', async () => {
    for (
      const [platform, width, height] of [
        ['web', 1180, 780],
        ['web', 1440, 1000],
        ['macos', 1180, 780],
        ['macos', 1440, 1000],
      ] as const
    ) {
      const app = await open(entry, {
        width,
        height,
        platform,
        reducedMotion: true,
        network: { '*': fixture, 'POST *': () => ok({}) },
      });
      try {
        await app.waitFor('id:search-field', { timeout: 20_000 });
        const sidebar = app.layout('id:desktop-sidebar');
        const field = app.layout('id:search-field');
        const controls = app.layout('id:window-controls');
        expect(sidebar).not.toBeNull();
        expect(field).not.toBeNull();
        // The page starts where the rail ends. Its centre is independent of how much width the
        // platform's or app's window buttons reserve at the top; the search starts at that lane.
        const pageCenter = sidebar!.x + sidebar!.width + (width - sidebar!.width) / 2;
        const searchCenter = field!.x + field!.width / 2;
        expect(Math.round(searchCenter)).toBe(Math.round(pageCenter));
        expect(field!.width).toBeLessThanOrEqual(480);
        if (controls) expect(searchCenter).toBeLessThan(controls.x);
      } finally {
        app.dispose();
      }
    }
  });

  shared('a host without a system frame draws the app window edge', async () => {
    const app = await open(entry, {
      width: 1180,
      height: 780,
      platform: 'web',
      reducedMotion: true,
      network: { '*': fixture, 'POST *': () => ok({}) },
    });
    await app.waitFor('id:search-input', { timeout: 20_000 });
    expect(app.shows('id:window-edge')).toBe(true);
    expect(app.layout('id:window-edge')).toEqual({
      x: 0,
      y: 0,
      width: 1180,
      height: 780,
      hidden: false,
      clipped: false,
    });
    app.dispose();
  });

  shared('the title bar brand starts on the rail gutter, not inside it', async () => {
    for (const platform of ['web', 'linux'] as const) {
      const app = await open(entry, {
        width: 1180,
        height: 780,
        platform,
        reducedMotion: true,
        network: { '*': fixture, 'POST *': () => ok({}) },
      });
      try {
        await app.waitFor('id:search-input', { timeout: 20_000 });
        const sidebar = app.layout('id:desktop-sidebar');
        const destination = app.layout('id:nav-home');
        const brand = app.layout('id:topbar-brand');
        const logo = app.layout('id:topbar-logo-mark');
        expect(sidebar).not.toBeNull();
        expect(destination).not.toBeNull();
        expect(brand).not.toBeNull();
        expect(logo).not.toBeNull();
        // The rail's pills begin on its own gutter; the brand's mark is the bar's leading content,
        // so both read as one column rather than two near-miss insets.
        expect(destination!.x - sidebar!.x).toBe(space('xs'));
        expect(brand!.x).toBe(destination!.x);
        expect(brand!.x).toBe(space('xs'));
        expect(logo!.x + logo!.width / 2).toBe(
          destination!.x + space('xs') + controlMetrics('lg', 'pointer').iconSize / 2,
        );
      } finally {
        app.dispose();
      }
    }
  });

  shared(
    'Linux keeps its system frame, draws the app window edge and supplies no resize targets',
    async () => {
      const app = await open(entry, {
        width: 1180,
        height: 780,
        platform: 'linux',
        reducedMotion: true,
        network: { '*': fixture, 'POST *': () => ok({}) },
      });
      await app.waitFor('id:search-input', { timeout: 20_000 });
      expect(app.shows('id:window-controls')).toBe(true);
      expect(app.shows('id:window-edge')).toBe(true);
      expect(app.layout('id:window-edge')).toEqual({
        x: 0,
        y: 0,
        width: 1180,
        height: 780,
        hidden: false,
        clipped: false,
      });
      for (const edge of [
        'top',
        'bottom',
        'left',
        'right',
        'topLeft',
        'topRight',
        'bottomLeft',
        'bottomRight',
      ]) {
        expect(app.shows(`id:window-resize-${edge}`)).toBe(false);
      }
      app.dispose();
    },
  );
}
