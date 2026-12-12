import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { root } from '../src/process.mjs';
import { tvGradleArgs } from '../src/tv-gradle.mjs';

// The `required` job decides whether a run may merge. Its script is embedded in the workflow,
// so it is extracted here and exercised against real result/selection combinations; a change
// that lets a needed-but-skipped gate through, or accepts a matrix run nobody needed, fails.

async function script() {
  const workflow = await readFile(resolve(root, '.github/workflows/ci.yml'), 'utf8');
  const match = /run: \|\n(\s+)python3 - <<'PY'\n([\s\S]*?)\n\s+PY/.exec(workflow);
  assert.ok(match, 'the required job runs an inline python gate');
  const indent = match[1].length;
  return match[2]
    .split('\n')
    .map((line) => (line.startsWith(' '.repeat(indent)) ? line.slice(indent) : line.trim()))
    .join('\n');
}

function run(scriptText, { results, selection }) {
  // Each gate arrives as its own environment variable, matching how the workflow passes them.
  const env = { ...process.env, SELECTION: JSON.stringify(selection) };
  for (const [name, result] of Object.entries(results))
    env[`${name.toUpperCase()}_RESULT`] = result;
  for (const name of [
    'scope',
    'checks',
    'rust',
    'workspace',
    'entry',
    'titlebar',
    'android',
    'security',
    'secrets',
    'ui',
  ])
    env[`${name.toUpperCase()}_RESULT`] ??= 'skipped';
  return spawnSync('python3', ['-c', scriptText], { env, encoding: 'utf8' });
}

const passed = {
  scope: 'success',
  checks: 'success',
  rust: 'success',
  workspace: 'success',
  entry: 'success',
  titlebar: 'success',
  android: 'success',
  security: 'success',
  secrets: 'success',
  ui: 'success',
};
const full = {
  rust: 'true',
  desktop: 'true',
  tv: 'true',
  security: 'true',
  ui: 'true',
  entry: JSON.stringify({ include: [{ target: 'desktop', os: 'macos-15' }] }),
  android: 'true',
};
const docs = {
  rust: 'false',
  desktop: 'false',
  tv: 'false',
  security: 'false',
  ui: 'false',
  entry: '',
  android: 'false',
};

const fast = docs;

test('a full matrix that passed is accepted', async () => {
  const gate = await script();
  assert.equal(run(gate, { results: passed, selection: full }).status, 0);
});

test('a documentation-only run that skipped every build is accepted', async () => {
  const gate = await script();
  const results = {
    ...passed,
    rust: 'skipped',
    workspace: 'skipped',
    entry: 'skipped',
    titlebar: 'skipped',
    android: 'skipped',
    security: 'skipped',
    ui: 'skipped',
  };
  assert.equal(run(gate, { results, selection: docs }).status, 0);
  assert.equal(run(gate, { results, selection: fast }).status, 0);
  // An explicit empty matrix is the same absence; the workflow must not start a job for it.
  assert.equal(
    run(gate, { results, selection: { ...docs, entry: JSON.stringify({ include: [] }) } }).status,
    0,
  );
});

test('a selection without an entry key is treated as no target', async () => {
  const gate = await script();
  const withoutEntry = { ...docs };
  delete withoutEntry.entry;
  const results = {
    ...passed,
    rust: 'skipped',
    workspace: 'skipped',
    entry: 'skipped',
    titlebar: 'skipped',
    android: 'skipped',
    security: 'skipped',
    ui: 'skipped',
  };
  // GitHub Actions omits an empty step output from `needs.<job>.outputs`, not just
  // serializing it as an empty string.
  assert.equal(run(gate, { results, selection: withoutEntry }).status, 0);
});

test('a gate that was needed but did not run fails the run', async () => {
  const gate = await script();
  for (const skipped of [
    { ...passed, rust: 'skipped' },
    { ...passed, entry: 'skipped' },
    { ...passed, titlebar: 'skipped' },
    { ...passed, android: 'skipped' },
    { ...passed, rust: 'skipped', entry: 'skipped' },
  ]) {
    assert.notEqual(
      run(gate, { results: skipped, selection: full }).status,
      0,
      JSON.stringify(skipped),
    );
  }
});

test('a failed gate fails the run', async () => {
  const gate = await script();
  for (const failed of [
    { ...passed, rust: 'failure' },
    { ...passed, entry: 'failure' },
    { ...passed, android: 'failure' },
    { ...passed, workspace: 'failure' },
    { ...passed, security: 'failure' },
    { ...passed, secrets: 'failure' },
    { ...passed, ui: 'failure' },
    // `checks` runs on every event, even a documentation-only one, so a failure there must
    // fail the run rather than be read as an applicability skip.
    { ...passed, checks: 'failure' },
  ]) {
    assert.notEqual(
      run(gate, { results: failed, selection: full }).status,
      0,
      JSON.stringify(failed),
    );
  }
});

test('a fast process run rejects heavy gates that ran unexpectedly', async () => {
  const gate = await script();
  const results = { ...passed, rust: 'skipped', entry: 'skipped', ui: 'skipped' };
  assert.notEqual(run(gate, { results, selection: fast }).status, 0);
});

test('a target-only run requires its entry and skips global workspace gates', async () => {
  const gate = await script();
  const selection = {
    rust: 'false',
    desktop: 'false',
    tv: 'true',
    security: 'false',
    ui: 'true',
    entry: JSON.stringify({ include: [{ target: 'tv', os: 'macos-15' }] }),
  };
  const results = {
    ...passed,
    rust: 'skipped',
    workspace: 'skipped',
    titlebar: 'skipped',
    android: 'skipped',
    security: 'skipped',
  };
  assert.equal(run(gate, { results, selection }).status, 0);
});

test('an Android-only selection requires Android and skips unrelated product gates', async () => {
  const gate = await script();
  const selection = {
    rust: 'false',
    desktop: 'false',
    tv: 'false',
    android: 'true',
    security: 'false',
    ui: 'false',
    entry: '',
  };
  const results = {
    ...passed,
    rust: 'skipped',
    workspace: 'skipped',
    entry: 'skipped',
    titlebar: 'skipped',
    security: 'skipped',
    ui: 'skipped',
  };
  assert.equal(run(gate, { results, selection }).status, 0);
  assert.notEqual(run(gate, { results: { ...results, android: 'skipped' }, selection }).status, 0);
});

test('TV Gradle arguments always select strict dependency verification', () => {
  assert.deepEqual(tvGradleArgs(['--no-daemon', 'assembleDebug']), [
    '--dependency-verification=strict',
    '--no-daemon',
    'assembleDebug',
  ]);
  assert.deepEqual(tvGradleArgs(['--dependency-verification', 'strict', 'lintDebug']), [
    '--dependency-verification=strict',
    'lintDebug',
  ]);
  for (const args of [
    ['--dependency-verification=lenient'],
    ['--dependency-verification', 'lenient'],
    ['--write-verification-metadata', 'sha256'],
  ])
    assert.throws(() => tvGradleArgs(args));
});

test('CI reports required checks for merge queue groups', async () => {
  const workflow = await readFile(resolve(root, '.github/workflows/ci.yml'), 'utf8');
  assert.match(workflow, /\n\s+merge_group:\s*\n/);
});

test('an undecided scope fails the run', async () => {
  const gate = await script();
  assert.notEqual(
    run(gate, { results: { ...passed, scope: 'failure' }, selection: docs }).status,
    0,
  );
});

test('a run that did work the scope did not ask for fails the run', async () => {
  const gate = await script();
  // Both directions matter: skipping unneeded work is the optimisation, silently accepting a
  // mismatch in either direction would hide a broken selection.
  assert.notEqual(run(gate, { results: passed, selection: docs }).status, 0);
  const tvOnly = {
    rust: 'false',
    desktop: 'false',
    tv: 'true',
    ui: 'false',
    entry: JSON.stringify({ include: [{ target: 'tv', os: 'macos-15' }] }),
  };
  assert.notEqual(run(gate, { results: passed, selection: tvOnly }).status, 0);
});

test('an entry matrix is built only from the selected targets', async () => {
  const { entryMatrix } = await import('../src/ci-paths.mjs');
  assert.deepEqual(entryMatrix({ desktop: false, tv: false }), []);
  assert.deepEqual(
    entryMatrix({ desktop: true, tv: false }).map((row) => row.os),
    ['macos-15', 'windows-2025', 'ubuntu-24.04'],
  );
  assert.deepEqual(entryMatrix({ desktop: false, tv: true }), [{ target: 'tv', os: 'macos-15' }]);
  assert.deepEqual(entryMatrix({ desktop: true, tv: true }), [
    { target: 'desktop', os: 'macos-15' },
    { target: 'desktop', os: 'windows-2025' },
    { target: 'desktop', os: 'ubuntu-24.04' },
    { target: 'tv', os: 'macos-15' },
  ]);
});

test('a pull request drops the Windows host and a merge keeps every host', async () => {
  const { entryMatrix } = await import('../src/ci-paths.mjs');
  const all = { desktop: true, tv: true };
  // The merge covering the dropped host is the whole reason narrowing a PR is safe: if this
  // ever stops returning Windows, a desktop compatibility break would reach master unseen.
  assert.deepEqual(
    entryMatrix(all, { event: 'push' }).filter((row) => row.target === 'desktop'),
    [
      { target: 'desktop', os: 'macos-15' },
      { target: 'desktop', os: 'windows-2025' },
      { target: 'desktop', os: 'ubuntu-24.04' },
    ],
  );
  assert.deepEqual(
    entryMatrix(all, { event: 'pull_request' }).filter((row) => row.target === 'desktop'),
    [
      { target: 'desktop', os: 'macos-15' },
      { target: 'desktop', os: 'ubuntu-24.04' },
    ],
  );
  // Narrowing drops Windows only: every selected target and its other host still run.
  assert.deepEqual(
    entryMatrix(all, { event: 'pull_request' })
      .map((row) => `${row.target}/${row.os}`)
      .sort(),
    ['desktop/macos-15', 'desktop/ubuntu-24.04', 'tv/macos-15'],
  );
  // A dispatching caller that names no event keeps the full matrix rather than guessing.
  assert.deepEqual(entryMatrix(all).filter((row) => row.target === 'desktop').length, 3);
});
