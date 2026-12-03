import { expect, open, test } from 'nsh/test';
import { controlMetrics } from '@hongguo/ui';
import { sectionLabels } from '../src/sections';

/**
 * The desktop title bar's two settled facts, read from the product entry rather than the source:
 * the row names the brand and nothing else before the search field, and that field is the toolbar
 * height the theme defines for it. Both were once different — the name of the section being
 * browsed sat between the brand and the field, and the field took the `md` height beside a 48-point
 * bar.
 *
 * The expectations derive from what the app reads (`sectionLabels`, the control tokens), so a
 * renamed section or a re-tuned token moves the test with the implementation instead of pinning
 * today's strings and numbers.
 */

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

export function registerTopbarTests(entry = './App.tsx') {
  test('the title bar names only the brand before its search field', async () => {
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
    app.dispose();
  });

  test('the title bar search field takes the toolbar control height', async () => {
    const app = await open(entry, {
      width: 1180,
      height: 780,
      platform: 'macos',
      reducedMotion: true,
      network: { '*': fixture, 'POST *': () => ok({}) },
    });
    await app.waitFor('id:search-input', { timeout: 20_000 });
    const small = controlMetrics('sm', 'pointer').height;
    const medium = controlMetrics('md', 'pointer').height;
    const field = app.layout('id:search-field');
    expect(field).not.toBeNull();
    // Measure the official InputGroup frame: its inner Input no longer owns the border or padding.
    // A floor, not an equality: a larger system font
    // may still grow it. The upper bound is what holds the contract — the field must not sit at
    // the `md` decision height inside a 48-point bar.
    expect(field!.height).toBeGreaterThanOrEqual(small);
    expect(field!.height).toBeLessThan(medium);
    app.dispose();
  });
}
