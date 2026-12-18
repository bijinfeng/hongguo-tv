import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { uiComponentsOptions } from '../src/ui-components.mjs';
import {
  pageEntry,
  previewEntry,
  businessTestEntry,
  localizationSweepEntry,
  sweepTestEntries,
  sharedTestEntries,
  uiTestEntries,
} from '../src/ui-web.mjs';

// The option parser stays pure so these tests can exercise it without generating a host.

test('routine tests cover both product layouts and previews default to desktop', () => {
  assert.deepEqual(uiComponentsOptions(['test']), {
    command: 'test',
    target: 'all',
    port: 8798,
  });
  assert.deepEqual(uiComponentsOptions(['preview']), {
    command: 'preview',
    target: 'desktop',
    port: 8798,
  });
  assert.equal(uiComponentsOptions(['test', '--target', 'tv']).target, 'tv');
  assert.equal(uiComponentsOptions(['preview', '--port', '8810']).port, 8810);
});

test('obsolete hosts, malformed arguments and native targets fail before starting a host', () => {
  for (const command of ['check', 'host-tv', 'host-desktop'])
    assert.throws(() => uiComponentsOptions([command]), /Expected preview\|test/);
  for (const args of [
    ['preview', '--target', 'all'],
    ['preview', '--target', 'harness'],
    ['test', '--target', 'android'],
    ['preview', '--display', '2'],
    ['test', '--port', '8810'],
    ['preview', '--port', '0'],
    ['preview', '--port', '65536'],
    ['preview', '--target'],
    ['preview', '--data', 'unknown'],
    ['preview', '--data', 'live'],
    ['preview', '--data', 'fixture'],
    ['test', '--data', 'live'],
    ['preview', '--data'],
    ['preview', '--browser', '/path/to/chromium'],
    ['test', '--browser', '/path/to/chromium'],
    ['capture', '--browser'],
  ])
    assert.throws(() => uiComponentsOptions(args), Error, args.join(' '));
});

test('only explicit captures accept a browser path', () => {
  const browser = '/path/Google Chrome for Testing';
  assert.equal(uiComponentsOptions(['capture', '--browser', browser]).browser, browser);
  assert.equal(uiComponentsOptions(['test']).browser, undefined);
  assert.equal(uiComponentsOptions(['capture']).target, 'all');
});

test('headless gates keep page and English layout assertions without capture matrices', () => {
  for (const product of ['desktop', 'tv']) {
    const entries = uiTestEntries(product, '/artifacts');
    assert.ok(entries.Business);
    assert.ok(entries.SharedCore);
    assert.ok(entries.SharedLocalization);
    assert.match(entries.Pages, /undefined,/);
    assert.match(entries.LocalizationEn, /undefined/);
    assert.equal(entries.Preview, undefined);
    assert.deepEqual(
      Object.keys(entries).filter((name) => name.startsWith('Pages')),
      ['Pages'],
    );
    const captures = uiTestEntries(product, '/artifacts', { capture: true });
    assert.ok(captures.Preview);
    assert.match(captures.LocalizationEn, /"\/artifacts"/);
    assert.equal(captures.Business, undefined);
    assert.equal(captures.SharedCore, undefined);
  }
  assert.equal(uiTestEntries('tv', '/artifacts', { includeCore: false }).SharedCore, undefined);
});

test('the UI CI gate requires headless without browser or WASM installation', async () => {
  const workflow = await readFile(
    new URL('../../.github/workflows/ci.yml', import.meta.url),
    'utf8',
  );
  const ui = workflow.split('\n  ui:\n')[1].split('\n  security:\n')[0];
  assert.match(ui, /run: pnpm ui:test --target all\n/);
  assert.doesNotMatch(ui, /--browser|--target web|ui:capture|CFT_BROWSER|wasm32|apt-get/);
});

test('a filtered run narrows the suites without changing the matrix', () => {
  assert.equal(uiComponentsOptions(['test', '--filter', 'calendar']).filter, 'calendar');
  assert.equal(uiComponentsOptions(['test']).filter, undefined);
  assert.equal(uiComponentsOptions(['test', '--target', 'tv', '--filter', '日期']).filter, '日期');
  // A filter is a test-runner option, not a preview one: previews do not run tests.
  for (const args of [
    ['preview', '--filter', 'calendar'],
    ['test', '--filter'],
    ['test', '--filter', 'calendar', '--port', '8810'],
  ])
    assert.throws(() => uiComponentsOptions(args), Error, args.join(' '));
});

test('generated Web entries mount production code without native runtime configuration', () => {
  const origin = 'http://127.0.0.1:4010';
  for (const product of ['desktop', 'tv']) {
    const page = pageEntry(origin, product);
    assert.ok(page.includes(`from '@hongguo/app/${product}'`));
    assert.doesNotMatch(page, /target=/);
    assert.doesNotMatch(page, /testing\/app/);
    assert.ok(page.includes(`configureClient("${origin}")`));
    const preview = previewEntry(origin, product);
    assert.match(preview, /from '@hongguo\/app\/testing\/app'/);
    assert.match(preview, /BusinessGallery/);
    assert.match(preview, /setColorScheme\(colorScheme\(\)/);
    const tests = businessTestEntry(product);
    for (const name of [
      'registerDateChoiceTests',
      'registerSeasonChoiceTests',
      'registerRankingCardTests',
      'registerRemoteCompositionTests',
    ])
      assert.ok(tests.includes(name));
    // The behavior suites run on the headless engine; only the screenshot sweep needs Chromium.
    assert.doesNotMatch(tests, /host:'web'/);
    assert.doesNotMatch(tests, /registerComponentVisualSweep/);
    // Routine tests cover app-owned compositions only; the official-primitive Gallery is gone.
    assert.doesNotMatch(tests, /Gallery|registerComponentTests|registerOverlayTests/);
  }
});

test('TV layout contracts run with the shared behavior suites', () => {
  const tv = sharedTestEntries('tv');
  assert.match(tv.SharedLayout, /registerLayoutContractTests\('\.\/App\.tsx', 'shared'\)/);
  assert.equal(sharedTestEntries('desktop').SharedLayout, undefined);
});

test('target-independent state suites run once and remain available in a single-target run', () => {
  const desktop = sharedTestEntries('desktop', { includeCore: true });
  const tv = sharedTestEntries('tv', { includeCore: false });
  const sources = [...Object.values(desktop), ...Object.values(tv)].join('\n');
  for (const name of [
    'registerUpdateTests',
    'registerCalendarBackTests',
    'registerCalendarTests',
    'registerCategoryTests',
    'registerRankingsTests',
    'registerLibraryLifecycleTests',
    'registerNativeStartupTests',
    'registerDiagnosticsTests',
    'registerPlaybackTests',
    'registerWatchStatisticsTests',
    'registerLibraryTests',
    'registerSeasonsTests',
    'registerSeasonDetailTests',
    'registerNotificationsStateTests',
    'registerReservationStateTests',
  ])
    assert.equal(sources.split(`${name}(`).length - 1, 1, name);
  assert.equal(tv.SharedCore, undefined);
  assert.ok(sharedTestEntries('tv').SharedCore);
  for (const product of ['desktop', 'tv'])
    assert.match(sharedTestEntries(product).SharedSeasons, /registerHistoryManagementTests/);
});

test('the screenshot sweep is split into independent files', () => {
  // One file per viewport and appearance: the runner parallelizes files, so a single sweep file
  // left 100 of the desktop suite's 106 seconds on one core.
  const desktop = sweepTestEntries('desktop', '/artifacts');
  assert.deepEqual(Object.keys(desktop), [
    'Pages-1180-light',
    'Pages-1180-dark',
    'Pages-1440-light',
    'Pages-1440-dark',
  ]);
  for (const [name, source] of Object.entries(desktop)) {
    const [, width, scheme] = /^Pages-(\d+)-(\w+)$/.exec(name);
    assert.match(source, /registerDesktopVisualSweep/);
    assert.ok(source.includes(`width: ${width}`), name);
    assert.ok(source.includes(`colorScheme: '${scheme}'`), name);
    assert.ok(source.includes('"/artifacts"'), name);
  }
  const tv = sweepTestEntries('tv', '/artifacts');
  assert.deepEqual(Object.keys(tv), ['Pages-light', 'Pages-dark']);
  for (const [name, source] of Object.entries(tv)) {
    assert.match(source, /registerVisualSweep/);
    assert.ok(source.includes(`scheme: '${name.slice('Pages-'.length)}'`), name);
  }
});

test('the English localization sweep is generated for each product', () => {
  for (const product of ['desktop', 'tv']) {
    const source = localizationSweepEntry(product, '/artifacts');
    assert.match(source, /registerLocalizationSweep/);
    assert.ok(
      source.includes(`registerLocalizationSweep('${product}', './App.tsx', "/artifacts")`),
    );
  }
});
