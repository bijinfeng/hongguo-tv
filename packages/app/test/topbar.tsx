import { expect, open } from 'nsh/test';
import { hostTests, type TestMode } from './host-tests';
import { sectionLabels } from '../src/sections';
import { registerDesktopLayoutContractTests } from './layout-contract';

/** Production shell: one brand label and a search field at the official md toolbar size. */

/** Synthetic responses for the shell around a rendered bar; no real account or catalog. */
const ok = (data: unknown) => ({ body: { ok: true, data } });
const fixture = (request: { url: string }) => {
  const path = new URL(request.url).pathname;
  if (path === '/api/v1/library') return ok({ favorites: [], entries: [], owner_id: '' });
  if (path === '/api/v1/account')
    return ok({ logged_in: false, sync: { state: 'local', pending: 0 }, qr_login_available: true });
  if (path === '/api/v1/search/history' || path === '/api/v1/search/suggestions')
    return ok({ items: [] });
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
    for (const label of Object.values(sectionLabels))
      expect(texts.slice(0, shortcut)).not.toContain(label);
    expect(app.shows('id:window-edge')).toBe(false);
    app.dispose();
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
}
