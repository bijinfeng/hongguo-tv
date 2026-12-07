import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  all,
  classify,
  combine,
  none,
  select,
  changedPaths,
  entryMatrix,
  entryMatrixOutput,
  selectJobs,
  classifyReason,
  selectJobsReport,
} from '../src/ci-paths.mjs';

const isolatedGitEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')),
);

function git(cwd, ...args) {
  const result = spawnSync('git', args, { cwd, env: isolatedGitEnv, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

async function repository() {
  const dir = await mkdtemp(resolve(tmpdir(), 'hongguo-ci-paths-'));
  git(dir, 'init', '--initial-branch=main');
  git(dir, 'config', 'user.email', 'test@example.invalid');
  git(dir, 'config', 'user.name', 'Test');
  return dir;
}

test('documentation is the only class that skips every build job', () => {
  for (const path of [
    'docs/playback-v5.md',
    'docs/history/2026-11-20/gate-and-release.md',
    'docs/design/tv-redesign.md',
    'openspec/specs/playback/spec.md',
    'upstream/hongguo/core/cmd/hongguotv/minireel.go',
    'README.md',
    'THIRD_PARTY_NOTICES.md',
    'LICENSE',
    // The four contracts moved under docs/, so they are covered by the prefix rule rather than
    // the root-file allowlist; keep one here to prove the move did not open a build path.
    'docs/PRODUCT.md',
    'docs/ARCHITECTURE.md',
    'docs/ENGINEERING.md',
    'docs/VALIDATION.md',
  ]) {
    assert.deepEqual(classify(path), none, path);
  }
});

test('an app reaches its own target and never another', () => {
  assert.deepEqual(classify('apps/desktop/App.test.tsx'), {
    rust: false,
    desktop: true,
    tv: false,
    security: false,
    ui: true,
  });
  assert.deepEqual(classify('apps/tv/fixtures/t0-a.mp4'), {
    rust: false,
    desktop: false,
    tv: true,
    security: false,
    ui: true,
  });
});

test('the Web UI job follows the app and harness inputs it renders', () => {
  // The generated Web project copies the app's manifest, lockfile, logo and entry pages.
  for (const path of [
    'apps/desktop/App.tsx',
    'apps/desktop/Preview.tsx',
    'apps/tv/Preview.tsx',
    'apps/harness/nsh.json',
    'apps/harness/nsh.lock',
    'apps/harness/assets/hongguo-logo.png',
  ]) {
    const verdict = classify(path);
    assert.equal(verdict.ui, true, path);
  }
  // A native crate is still Rust-only: the Web page entry never compiles it.
  assert.equal(classify('apps/desktop/native/src/lib.rs').ui, false);
});

test('the harness is a test host, so its own edits build no target but do run the Web UI', () => {
  for (const path of ['apps/harness/App.tsx', 'apps/harness/App.test.tsx', 'apps/harness/nsh.json'])
    assert.deepEqual(classify(path), { ...none, ui: true }, path);
});

test('a native crate still needs the Rust matrix', () => {
  for (const path of ['apps/desktop/native/src/lib.rs', 'apps/tv/native/src/lib.rs']) {
    assert.deepEqual(
      classify(path),
      { rust: true, desktop: false, tv: false, security: true, ui: false },
      path,
    );
  }
});

test('shared inputs stay on the full matrix', () => {
  for (const path of [
    'packages/app/src/playback.ts',
    'packages/ui/src/player.tsx',
    'packages/contracts/src/generated.ts',
    'crates/core/src/playback/sign_v5.rs',
    'crates/http-api/src/playback.rs',
    'services/core-api/src/main.rs',
    'tooling/src/cli.mjs',
    'contracts/openapi.json',
    'Cargo.lock',
    'pnpm-lock.yaml',
    '.nsh-version',
    'rust-toolchain.toml',
    '.github/workflows/ci.yml',
    'package.json',
    'AGENTS.md',
    '',
  ]) {
    assert.equal(classify(path), null, path);
  }
});

test('release workflow changes use the fast process gate', () => {
  for (const path of [
    '.github/pull_request_template.md',
    '.github/workflows/release-publish.yml',
    '.github/workflows/release-validation.yml',
    '.github/workflows/release-preview.yml',
    '.github/workflows/tv-release-candidate.yml',
    '.github/workflows/site.yml',
  ]) {
    assert.deepEqual(classify(path), none, path);
  }
  assert.equal(classify('.github/workflows/ci.yml'), null);
});

test('a mix of paths merges, and one undecidable path restores the full matrix', () => {
  assert.deepEqual(combine([classify('apps/tv/App.tsx'), classify('docs/README.md')]), {
    rust: false,
    desktop: false,
    tv: true,
    security: false,
    ui: true,
  });
  assert.equal(combine([classify('apps/tv/App.tsx'), classify('crates/core/src/lib.rs')]), all);
});

test('an empty selection never silently skips the matrix', () => {
  assert.equal(select([]), all);
  assert.equal(select(undefined), all);
  assert.deepEqual(select(['apps/tv/App.tsx']), {
    rust: false,
    desktop: false,
    tv: true,
    security: false,
    ui: true,
  });
});

test('composition roots are classified by the shared ownership table', () => {
  assert.deepEqual(classify('packages/app/src/desktop/pages/Home.tsx'), {
    rust: false,
    desktop: true,
    tv: false,
    security: false,
    ui: true,
  });
  assert.deepEqual(classify('packages/app/src/tv/pages/Search.tsx'), {
    rust: false,
    desktop: false,
    tv: true,
    security: false,
    ui: true,
  });
  assert.equal(classify('packages/app/src/shared/store.ts'), null);
  assert.equal(classify('packages/app/src/pages/Search.tsx'), null);
});

test('scope reasons explain target, shared and fallback decisions', async () => {
  assert.deepEqual(classifyReason('packages/app/src/desktop/pages/Home.tsx'), {
    path: 'packages/app/src/desktop/pages/Home.tsx',
    category: 'desktop',
    reason: 'target composition root: desktop',
  });
  assert.equal(classifyReason('packages/app/src/store.ts').category, 'shared');
  assert.equal(classifyReason('mystery/file.txt').reason.includes('fallback'), true);
  const report = await selectJobsReport({ base: 'not-a-sha', cwd: resolve(tmpdir(), 'missing') });
  assert.equal(report.selection, all);
  assert.match(report.reasons[0].reason, /full matrix fallback/);
  assert.equal(await selectJobs({ base: 'not-a-sha', cwd: resolve(tmpdir(), 'missing') }), all);
});

test('a commit range reports the paths it touched', async () => {
  const dir = await repository();
  try {
    await writeFile(resolve(dir, 'a.txt'), 'a');
    git(dir, 'add', 'a.txt');
    git(dir, 'commit', '-m', 'first');
    const base = git(dir, 'rev-parse', 'HEAD').trim();
    await writeFile(resolve(dir, 'b.txt'), 'b');
    git(dir, 'add', 'b.txt');
    git(dir, 'commit', '-m', 'second');
    assert.deepEqual(await changedPaths({ base, cwd: dir }), ['b.txt']);
    assert.deepEqual(await selectJobs({ base, cwd: dir }), all);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a first push without a base describes its own commits', async () => {
  const dir = await repository();
  try {
    git(dir, 'checkout', '-b', 'docs-only');
    await writeFile(resolve(dir, 'README.md'), 'docs');
    git(dir, 'add', 'README.md');
    git(dir, 'commit', '-m', 'docs only');
    assert.deepEqual(await changedPaths({ base: '0'.repeat(40), cwd: dir }), ['README.md']);
    assert.deepEqual(await selectJobs({ base: '0'.repeat(40), cwd: dir }), none);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('an unavailable Git range keeps the full matrix', async () => {
  assert.equal(await selectJobs({ base: 'not-a-sha', cwd: resolve(tmpdir(), 'missing') }), all);
});

test('the entry matrix lists one row per product host, filtered by selection', () => {
  // Nothing tested this and it decides which platforms a run builds on. A regression here either
  // drops a platform (silently unverified) or adds a job the selection said to skip.
  assert.deepEqual(entryMatrix(all), [
    { target: 'desktop', os: 'macos-15' },
    { target: 'desktop', os: 'windows-2025' },
    { target: 'desktop', os: 'ubuntu-24.04' },
    { target: 'tv', os: 'macos-15' },
  ]);
  assert.deepEqual(entryMatrix({ ...none, desktop: true }), [
    { target: 'desktop', os: 'macos-15' },
    { target: 'desktop', os: 'windows-2025' },
    { target: 'desktop', os: 'ubuntu-24.04' },
  ]);
  assert.deepEqual(entryMatrix(none), []);
  assert.equal(entryMatrixOutput(none), '');
  assert.deepEqual(JSON.parse(entryMatrixOutput({ ...none, desktop: true })), {
    include: [
      { target: 'desktop', os: 'macos-15' },
      { target: 'desktop', os: 'windows-2025' },
      { target: 'desktop', os: 'ubuntu-24.04' },
    ],
  });
});

test('a pull request drops the Windows host but a push keeps it', () => {
  // Windows desktop is 8m44s of cold Rust plus a 7m30s runner build — most of a PR's wall clock
  // for a compatibility row no reviewer reads. It still gates every merge.
  const pullRequest = entryMatrix({ ...none, desktop: true }, { event: 'pull_request' });
  assert.deepEqual(pullRequest, [
    { target: 'desktop', os: 'macos-15' },
    { target: 'desktop', os: 'ubuntu-24.04' },
  ]);
  const push = entryMatrix({ ...none, desktop: true }, { event: 'push' });
  assert.equal(
    push.some(({ os }) => os === 'windows-2025'),
    true,
    'a merge must still be gated on Windows',
  );
});

test('an unknown event keeps the full host list', () => {
  // Without an event name the matrix must not be trimmed: trimming on a guess is how a platform
  // stops being checked without anyone deciding that.
  const withoutEvent = entryMatrix({ ...none, desktop: true });
  assert.equal(withoutEvent.length, 3);
  assert.equal(entryMatrix({ ...none, desktop: true }, {}).length, 3);
});
