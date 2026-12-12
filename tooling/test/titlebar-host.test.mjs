import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { root } from '../src/process.mjs';
import {
  TITLEBAR_ENTRY,
  TITLEBAR_HOST_NAME,
  titlebarHostArgs,
  titlebarTestEntry,
} from '../src/titlebar-host.mjs';

test('the title bar generator registers the native suite against the desktop preview', () => {
  const artifacts = '/tmp/titlebar-artifacts';
  const entry = titlebarTestEntry(artifacts);
  assert.match(
    entry,
    /import \{ registerTitleBarHostTests \} from '@hongguo\/app\/testing\/title-bar'/,
  );
  assert.ok(
    entry.includes(
      `registerTitleBarHostTests('${TITLEBAR_ENTRY}', ${JSON.stringify(artifacts)}, 'native');`,
    ),
  );
  assert.equal(TITLEBAR_HOST_NAME, 'TitleBarControls');
});

test('the title bar runner passes the macOS foreground command without starting a window here', () => {
  assert.deepEqual(titlebarHostArgs(), [
    'test',
    '.nsh/TitleBarControls.test.tsx',
    '--target',
    'macos',
    '--foreground',
  ]);
});

test('the TV preview does not import both desktop title bar APIs', async () => {
  const paths = ['apps/tv/Preview.tsx', 'apps/tv/App.test.tsx'];
  for (const path of paths) {
    const source = await readFile(resolve(root, path), 'utf8');
    const importsDesktopModule = /from ['"]nsh\/desktop['"]/.test(source);
    const importsDesktopApp = /from ['"]@hongguo\/app\/desktop['"]/.test(source);
    assert.equal(
      importsDesktopModule && importsDesktopApp,
      false,
      `${path} must not couple the TV entry to both desktop modules`,
    );
    if (path === 'apps/tv/Preview.tsx') {
      assert.equal(importsDesktopModule, false);
      assert.equal(importsDesktopApp, false);
    }
  }

  const preview = await readFile(resolve(root, 'apps/tv/Preview.tsx'), 'utf8');
  assert.doesNotMatch(preview, /TitleBarPreview|case ['"]title-bar['"]/);
});
