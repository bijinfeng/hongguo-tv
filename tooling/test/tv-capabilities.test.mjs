import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';

/**
 * The TV entry reaches the loopback Rust API and media router, cover and avatar CDNs, the GitHub
 * release page, and the host's update and diagnostics channels. Nothing else may be granted: a
 * new capability is a deliberate product decision, not a default.
 */
test('the TV capabilities stay on the product allowlist', async () => {
  const manifest = JSON.parse(
    await readFile(resolve(import.meta.dirname, '../../apps/tv/nsh.json'), 'utf8'),
  );
  const capabilities = manifest.capabilities;
  const sorted = (values) => [...values].sort();

  assert.deepEqual(sorted(capabilities.network.hosts), [
    '*.byteacctimg.com',
    '*.byteimg.com',
    '*.fqnovelpic.com',
    '127.0.0.1',
  ]);
  assert.deepEqual(capabilities.openUrl, { schemes: ['https'] });
  assert.deepEqual(sorted(capabilities.host), [
    'diagnostics.consent',
    'diagnostics.report',
    'update.allocate',
    'update.info',
    'update.install',
    'update.permission',
  ]);
  for (const name of [
    'webview',
    'statusBar',
    'clipboard',
    'picker',
    'speech',
    'notifications',
    'audio',
    'windows',
    'application',
    'homeDir',
  ])
    assert.equal(name in capabilities, false, `${name} must stay off the TV manifest`);
});
