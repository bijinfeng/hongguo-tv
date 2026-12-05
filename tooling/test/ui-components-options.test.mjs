import assert from 'node:assert/strict';
import { test } from 'node:test';
import { uiComponentsOptions } from '../src/ui-components-options.mjs';
import { pageEntry, previewEntry, businessTestEntry } from '../src/ui-web.mjs';

test('routine tests cover both product layouts and previews default to desktop', () => {
  assert.deepEqual(uiComponentsOptions(['test']), {
    command: 'test',
    target: 'all',
    port: 8798,
    data: 'fixture',
  });
  assert.deepEqual(uiComponentsOptions(['preview']), {
    command: 'preview',
    target: 'desktop',
    port: 8798,
    data: 'fixture',
  });
  assert.equal(uiComponentsOptions(['test', '--target', 'tv']).target, 'tv');
  assert.equal(uiComponentsOptions(['preview', '--port', '8810']).port, 8810);
  assert.equal(uiComponentsOptions(['preview', '--data', 'live']).data, 'live');
  assert.equal(
    uiComponentsOptions(['preview', '--target', 'tv', '--data', 'fixture']).data,
    'fixture',
  );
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

test('generated Web entries mount production code without native runtime configuration', () => {
  const origin = 'http://127.0.0.1:4010';
  for (const product of ['desktop', 'tv']) {
    const page = pageEntry(origin, product);
    assert.match(page, /from '@hongguo\/app'/);
    assert.ok(page.includes(`target="${product}"`));
    assert.ok(page.includes(`configureClient("${origin}")`));
    const preview = previewEntry(origin, product);
    assert.match(preview, /BusinessGallery/);
    assert.match(preview, /setColorScheme\(colorScheme\(\)/);
    const tests = businessTestEntry(product);
    for (const name of [
      'registerDateChoiceTests',
      'registerSeasonChoiceTests',
      'registerRankingCardTests',
      'registerRadarTableTests',
    ])
      assert.ok(tests.includes(name));
    assert.match(tests, /host:'web'/);
    assert.doesNotMatch(tests, /registerComponentVisualSweep/);
  }
});
