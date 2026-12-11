import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const read = (path) => readFile(resolve(root, path), 'utf8');

test('CI secret scan runs on every change and gates the required job', async () => {
  const ci = await read('.github/workflows/ci.yml');
  assert.match(ci, /^ {2}secrets:$/m);
  assert.match(ci, /gitleaks\/gitleaks-action@[0-9a-f]{40} # v3\.0\.0/);
  assert.match(ci, /needs: \[scope, checks, rust, workspace, entry, security, secrets, ui\]/);
  assert.match(ci, /SECRETS_RESULT: \$\{\{ needs\.secrets\.result \}\}/);
  assert.match(ci, /results\['secrets'\] == 'success'/);
});

test('release publishes a pinned SBOM and build provenance', async () => {
  const release = await read('.github/workflows/release-publish.yml');
  assert.match(release, /^ {2}sbom:$/m);
  assert.match(release, /anchore\/sbom-action@[0-9a-f]{40} # v0\.24\.4/);
  assert.match(release, /syft-version: v1\.57\.2/);
  assert.match(release, /actions\/attest-build-provenance@[0-9a-f]{40} # v4\.2\.2/);
  assert.match(release, /needs: \[desktop-manifest, tv, status, sbom, secrets\]/);
  assert.match(release, /\$sbom\/sbom\.spdx\.json/);
  assert.match(release, /"THIRD_PARTY_NOTICES\.md"/);
});

test('workflow actions stay pinned to commits', async () => {
  for (const path of ['.github/workflows/ci.yml', '.github/workflows/release-publish.yml']) {
    const workflow = await read(path);
    for (const line of workflow.split('\n')) {
      const action = /^\s*-?\s*uses:\s*(\S+)/.exec(line)?.[1];
      if (!action || action.startsWith('./')) continue;
      assert.match(action, /@[0-9a-f]{40}$/, `${path}: ${action} is not pinned`);
    }
  }
});

test('the secret allowlist targets fixtures, not whole directories', async () => {
  const config = await read('.gitleaks.toml');
  assert.match(config, /^\[extend\]\nuseDefault = true$/m);
  assert.doesNotMatch(config, /\*\*/);
  for (const file of [
    'contracts/fixtures/playback/device-crypto.json',
    'crates/core/src/account/passport/fixtures/passport-device-vector.json',
  ]) {
    assert.ok(config.includes(file.replaceAll('.', '\\.')));
  }
});
