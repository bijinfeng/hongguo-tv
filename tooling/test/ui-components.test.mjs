import assert from 'node:assert/strict';
import { test } from 'node:test';
import { uiComponentsOptions } from '../src/ui-components.mjs';
import {
  pageEntry,
  previewEntry,
  businessTestEntry,
  localizationSweepEntry,
  sweepTestEntries,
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
    ['test', '--browser'],
  ])
    assert.throws(() => uiComponentsOptions(args), Error, args.join(' '));
});

test('UI tests pass an explicitly selected browser path with spaces intact', () => {
  const browser = '/path/Google Chrome for Testing';
  assert.equal(uiComponentsOptions(['test', '--browser', browser]).browser, browser);
  assert.equal(uiComponentsOptions(['test']).browser, undefined);
});

test('the CI job pairs the full matrix with a pinned browser path', () => {
  const options = uiComponentsOptions([
    'test',
    '--target',
    'all',
    '--browser',
    '/opt/chrome-for-testing/chrome',
  ]);
  assert.equal(options.target, 'all');
  assert.equal(options.browser, '/opt/chrome-for-testing/chrome');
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
