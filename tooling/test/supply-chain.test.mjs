import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const read = (path) => readFile(resolve(root, path), 'utf8');

test('CI secret scan runs on every change and gates the required job', async () => {
  const ci = await read('.github/workflows/ci.yml');
  assert.match(ci, /^ {2}secrets:$/m);
  assert.match(ci, /gitleaks\/gitleaks-action@[0-9a-f]{40} # v3\.0\.0/);
  // The action's default 8.24.3 predates the `[[allowlists]]` schema; a pinned newer binary is
  // what makes the fixture allowlists in `.gitleaks.toml` apply to the full-history scan.
  assert.match(ci, /GITLEAKS_VERSION: 8\.30\.1/);
  assert.match(
    ci,
    /needs: \[scope, checks, rust, workspace, entry, titlebar, android, security, secrets, ui\]/,
  );
  assert.match(ci, /SECRETS_RESULT: \$\{\{ needs\.secrets\.result \}\}/);
  assert.match(ci, /results\['secrets'\] == 'success'/);
});

test('release publishes a pinned SBOM and build provenance', async () => {
  const release = await read('.github/workflows/release-publish.yml');
  assert.match(release, /^ {2}sbom:$/m);
  assert.match(release, /anchore\/sbom-action@[0-9a-f]{40} # v0\.24\.4/);
  assert.match(release, /syft-version: v1\.57\.2/);
  assert.match(release, /actions\/attest-build-provenance@[0-9a-f]{40} # v4\.2\.2/);
  assert.match(release, /GITLEAKS_VERSION: 8\.30\.1/);
  assert.match(release, /needs: \[desktop-manifest, tv, status, sbom, secrets, release-notes\]/);
  assert.match(release, /\$sbom\/sbom\.spdx\.json/);
  assert.match(release, /"THIRD_PARTY_NOTICES\.md"/);
});

test('TV Gradle builds use strict dependency verification without metadata writes', async () => {
  const files = [
    '.github/workflows/ci.yml',
    'tooling/src/tv-host.mjs',
    'tooling/src/tv-updates.mjs',
    'tooling/src/tv-browsing.mjs',
    'tooling/src/tv-native-business.mjs',
    'tooling/src/calendar-tv-remote.mjs',
    'tooling/src/rankings-tv-remote.mjs',
    'tooling/src/seasons-tv-remote.mjs',
  ];
  const sources = await Promise.all(files.map(async (path) => [path, await read(path)]));
  assert.match(
    sources.find(([path]) => path === '.github/workflows/ci.yml')[1],
    /--dependency-verification=strict/,
  );
  assert.match(
    sources.find(([path]) => path === 'tooling/src/tv-host.mjs')[1],
    /--dependency-verification=strict/,
  );
  for (const [path, source] of sources) {
    assert.doesNotMatch(
      source,
      /write-verification-metadata|dependency-verification=(?:lenient|off)/i,
      path,
    );
    if (path !== '.github/workflows/ci.yml')
      assert.match(source, /(?:tvGradleArgs|runTvGradle)/, `${path} bypasses the TV Gradle policy`);
  }
});

test('workflow actions stay pinned to commits', async () => {
  const workflows = (await readdir(resolve(root, '.github/workflows')))
    .filter((name) => name.endsWith('.yml'))
    .map((name) => `.github/workflows/${name}`);
  const actions = (await readdir(resolve(root, '.github/actions'), { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => `.github/actions/${entry.name}/action.yml`);
  for (const path of [...workflows, ...actions]) {
    const workflow = await read(path);
    for (const line of workflow.split('\n')) {
      const action = /^\s*-?\s*uses:\s*(\S+)/.exec(line)?.[1];
      if (!action || action.startsWith('./')) continue;
      assert.match(action, /@[0-9a-f]{40}$/, `${path}: ${action} is not pinned`);
    }
  }
});

test('CI delegates pnpm and NSH installation to pinned setup actions', async () => {
  const nsh = await read('.github/actions/setup-nsh/action.yml');
  assert.match(nsh, /native-shell\/setup-nsh@[0-9a-f]{40} # v1\.0\.0/);
  assert.match(nsh, /\.nsh-version/);
  const pnpm = await read('.github/actions/setup-pnpm/action.yml');
  assert.match(pnpm, /pnpm\/action-setup@[0-9a-f]{40} # v4\.4\.0/);
  assert.match(pnpm, /version: latest/);
  assert.doesNotMatch(await read('package.json'), /"packageManager"/);

  const workflows = (await readdir(resolve(root, '.github/workflows')))
    .filter((name) => name.endsWith('.yml'))
    .map((name) => `.github/workflows/${name}`);
  const actions = (await readdir(resolve(root, '.github/actions'), { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => `.github/actions/${entry.name}/action.yml`);
  for (const path of [...workflows, ...actions]) {
    const source = await read(path);
    assert.doesNotMatch(source, /npm install --global pnpm|nsh\.dev\/install/, path);
  }
});

test('TV workflows install the Android NSH runtime through setup-nsh', async () => {
  const workflows = (await readdir(resolve(root, '.github/workflows')))
    .filter((name) => name.endsWith('.yml'))
    .map((name) => `.github/workflows/${name}`);
  let tvWorkflows = 0;
  for (const path of workflows) {
    const source = await read(path);
    if (!source.includes('./.github/actions/setup-tv')) continue;
    tvWorkflows += 1;
    assert.match(
      source,
      /- uses: \.\/\.github\/actions\/setup-nsh\n\s+with:\n\s+components: android\n\s+- uses: \.\/\.github\/actions\/setup-tv/,
      `${path} must install the Android NSH runtime through setup-nsh`,
    );
  }
  assert.ok(tvWorkflows > 0);
  assert.doesNotMatch(
    await read('.github/actions/setup-tv/action.yml'),
    /nsh component add/,
    'setup-tv must not bypass the setup-nsh component cache',
  );
});

test('the secret allowlist targets fixtures, not whole directories', async () => {
  const config = await read('.gitleaks.toml');
  assert.match(config, /^\[extend\]\nuseDefault = true$/m);
  assert.doesNotMatch(config, /\*\*/);
  for (const file of [
    'contracts/fixtures/playback/device-crypto.json',
    'crates/core/src/account/passport/fixtures/passport-device-vector.json',
    'crates/provider-hongguo/src/account/passport/fixtures/passport-device-vector.json',
  ]) {
    assert.ok(config.includes(file.replaceAll('.', '\\.')));
  }
});
