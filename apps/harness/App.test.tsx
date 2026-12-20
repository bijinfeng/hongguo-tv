import { expect, test } from 'nsh/test';
import { open } from '../../packages/app/test/open';

// The harness is the Web acceptance host. Shared product suites and pure package regressions run
// through `cargo xtask ui test`; this entry keeps the harness's own HTTP entry wrappers checked.
const emptyNetwork = {
  '*': () => ({ body: { ok: true, data: { items: [], has_more: false } } }),
};

test('harness desktop entry mounts the production shell', async () => {
  const app = await open('./App.tsx', {
    width: 1440,
    height: 900,
    platform: 'macos',
    reducedMotion: true,
    clock: {},
    network: emptyNetwork,
  });
  try {
    await app.waitFor('id:home-scroll', { timeout: 20_000 });
    expect(app.shows('id:app-desktop')).toBe(true);
  } finally {
    app.dispose();
  }
});

test('harness TV entry applies the TV theme and mounts the production shell', async () => {
  const app = await open('./TvApp.tsx', {
    width: 960,
    height: 540,
    platform: 'macos',
    reducedMotion: true,
    clock: {},
    network: emptyNetwork,
  });
  try {
    await app.waitFor('id:home-scroll', { timeout: 20_000 });
    expect(app.shows('id:app-tv')).toBe(true);
    expect(app.shows('id:tv-header')).toBe(true);
  } finally {
    app.dispose();
  }
});
