import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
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
    'docs/FEATURES.md',
    'docs/development.md',
    'docs/design/tv-redesign.md',
    'openspec/specs/playback/spec.md',
    'README.md',
    'THIRD_PARTY_NOTICES.md',
    'LICENSE',
    // Root-level project docs carry no build logic.
    'AGENTS.md',
    'DESIGN.md',
    // The four contracts moved under docs/, so they are covered by the prefix rule rather than
    // the root-file allowlist; keep one here to prove the move did not open a build path.
    'docs/PRODUCT.md',
    'docs/ARCHITECTURE.md',
    'docs/ENGINEERING.md',
    'docs/feature-ledger.md',
  ]) {
    assert.deepEqual(classify(path), none, path);
  }
});

test('non-build configuration files skip the full matrix', () => {
  // Git and editor configuration.
  for (const path of ['.editorconfig', '.gitattributes', '.gitignore'])
    assert.deepEqual(classify(path), none, path);
  // Formatter and linter configuration: consumed only by `checks`, never by builds or tests.
  for (const path of ['.oxfmtrc.json', '.oxlintrc.json', 'rustfmt.toml'])
    assert.deepEqual(classify(path), none, path);
  // Dependency-bot and non-build lock files.
  for (const path of ['renovate.json', 'skills-lock.json'])
    assert.deepEqual(classify(path), none, path);
  // IDE and agent configuration directories.
  for (const path of [
    '.agents/skills/impeccable/SKILL.md',
    '.codex/hooks.json',
    '.config/lefthook.yml',
    '.impeccable/config.json',
    '.vscode/settings.json',
  ])
    assert.deepEqual(classify(path), none, path);
  // GitHub configuration outside the CI matrix itself.
  for (const path of ['.github/hooks/impeccable.json', '.github/workflows/extended.yml'])
    assert.deepEqual(classify(path), none, path);
  // ci.yml must stay undecidable: changing the selector or required gate exercises every gate.
  assert.equal(classify('.github/workflows/ci.yml'), null);
});

test('independent apps with their own workflow skip the product matrix', () => {
  // The static site is an Astro app gated by site.yml, never by nsh.
  assert.deepEqual(classify('apps/site/src/pages/index.astro'), none);
  assert.deepEqual(classify('apps/site/astro.config.mjs'), none);
  // Fuzz targets live in an excluded Cargo workspace gated by extended.yml.
  assert.deepEqual(classify('fuzz/fuzz_targets/byte_range.rs'), none);
  assert.deepEqual(classify('fuzz/Cargo.toml'), none);
});

test('contract fixtures reach only the Rust matrix and security audit', () => {
  assert.deepEqual(classify('contracts/fixtures/playback/manifest.json'), {
    rust: true,
    desktop: false,
    tv: false,
    security: true,
    android: false,
    ui: false,
  });
});

test('an app reaches its own target and never another', () => {
  assert.deepEqual(classify('apps/desktop/App.test.tsx'), {
    rust: false,
    desktop: true,
    tv: false,
    security: false,
    android: false,
    ui: true,
  });
  assert.deepEqual(classify('apps/tv/fixtures/t0-a.mp4'), {
    rust: false,
    desktop: false,
    tv: true,
    security: false,
    android: false,
    ui: true,
  });
});

test('Android TV inputs keep TV and Web gates while selecting the Android gate', () => {
  const host = {
    rust: false,
    desktop: false,
    tv: true,
    android: true,
    security: false,
    ui: true,
  };
  for (const path of [
    'apps/tv/android/app/src/main/java/dev/hongguo/tv/MainActivity.java',
    'apps/tv/android/app/src/main/AndroidManifest.xml',
    'apps/tv/android/app/build.gradle',
    'apps/tv/android/gradle/verification-metadata.xml',
  ])
    assert.deepEqual(classify(path), host, path);
  assert.deepEqual(classify('apps/tv/nsh.json'), host);
  assert.deepEqual(classify('.github/actions/setup-tv/action.yml'), { ...none, android: true });
  assert.equal(classify('tooling/tv-toolchain.json'), null);
  assert.deepEqual(classify('apps/tv/android/README.md'), none);
  assert.equal(classifyReason('apps/tv/android/app/build.gradle').category, 'android');
  assert.equal(classifyReason('.github/actions/setup-tv/action.yml').category, 'android');
});

test('shared CI setup actions force the full matrix', () => {
  assert.equal(classify('.github/actions/setup-nsh/action.yml'), null);
  assert.equal(classify('.github/actions/setup-pnpm/action.yml'), null);
  assert.deepEqual(classifyReason('.github/actions/setup-nsh/action.yml'), {
    path: '.github/actions/setup-nsh/action.yml',
    category: 'shared',
    reason: 'shared CI toolchain setup',
  });
  assert.deepEqual(classifyReason('.github/actions/setup-pnpm/action.yml'), {
    path: '.github/actions/setup-pnpm/action.yml',
    category: 'shared',
    reason: 'shared CI toolchain setup',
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
      { rust: true, desktop: false, tv: false, android: false, security: true, ui: false },
      path,
    );
  }
});

test('shared inputs stay on the full matrix', () => {
  for (const path of [
    'packages/app/src/playback.ts',
    'packages/contracts/src/generated.ts',
    'crates/provider-hongguo/src/playback/sign_v5.rs',
    'crates/http-api/src/playback.rs',
    'tooling/src/cli.mjs',
    'contracts/openapi.json',
    'Cargo.lock',
    'pnpm-lock.yaml',
    '.nsh-version',
    'rust-toolchain.toml',
    '.github/workflows/ci.yml',
    'package.json',
    '',
  ]) {
    assert.equal(classify(path), null, path);
  }
});

test('shared UI components reach every target and the Web suite but not Rust', () => {
  // TSX components, assets and themes are consumed by every app composition and by the browser
  // suite, but they contain no Rust code and no dependency declarations.
  assert.deepEqual(classify('packages/ui/src/player.tsx'), {
    rust: false,
    desktop: true,
    tv: true,
    security: false,
    android: false,
    ui: true,
  });
  assert.deepEqual(classify('packages/ui/theme.json'), {
    rust: false,
    desktop: true,
    tv: true,
    security: false,
    android: false,
    ui: true,
  });
  assert.deepEqual(classify('packages/ui/assets/brand/app-icon.png'), {
    rust: false,
    desktop: true,
    tv: true,
    security: false,
    android: false,
    ui: true,
  });
  // The package manifest stays on the full matrix: a dependency change must exercise every gate.
  assert.equal(classify('packages/ui/package.json'), null);
});

test('standalone Rust services reach only the Rust matrix and security audit', () => {
  // Services are workspace members but deployed independently; no app or Web UI artifact.
  assert.deepEqual(classify('services/core-api/src/main.rs'), {
    rust: true,
    desktop: false,
    tv: false,
    security: true,
    android: false,
    ui: false,
  });
  assert.deepEqual(classify('services/core-api/Cargo.toml'), {
    rust: true,
    desktop: false,
    tv: false,
    security: true,
    android: false,
    ui: false,
  });
  // Service docs, env examples and deployment files never reach a product build.
  assert.deepEqual(classify('services/status/README.md'), none);
  assert.deepEqual(classify('services/status/.env.example'), none);
  assert.deepEqual(classify('services/status/deploy/install.sh'), none);
  assert.deepEqual(classify('services/status/web/status.js'), {
    ...none,
    rust: true,
    security: true,
  });
});

test('release workflow and notes changes use the fast process gate', () => {
  for (const path of [
    '.github/pull_request_template.md',
    '.github/workflows/release-publish.yml',
    '.github/workflows/release-validation.yml',
    '.github/workflows/release-preview.yml',
    '.github/workflows/tv-release-candidate.yml',
    '.github/workflows/site.yml',
    '.cliff.toml',
    'tooling/src/release-notes.mjs',
    'tooling/test/release-notes.test.mjs',
  ]) {
    assert.deepEqual(classify(path), none, path);
  }
  assert.equal(classifyReason('.cliff.toml').category, 'checks-only');
  assert.equal(classify('.github/workflows/ci.yml'), null);
});

test('product-version.json is pure version metadata and reaches no build gate', () => {
  assert.deepEqual(classify('product-version.json'), none);
  assert.equal(classifyReason('product-version.json').category, 'checks-only');
});

test('a package.json version bump reaches no build gate, but any other change does', async () => {
  const dir = await repository();
  try {
    await writeFile(
      resolve(dir, 'package.json'),
      JSON.stringify({ name: 'hongguo', version: '0.1.6', private: true }),
    );
    git(dir, 'add', 'package.json');
    git(dir, 'commit', '-m', 'base');
    const base = git(dir, 'rev-parse', 'HEAD').trim();

    // Version-only change: nothing to build.
    await writeFile(
      resolve(dir, 'package.json'),
      JSON.stringify({ name: 'hongguo', version: '0.1.7', private: true }),
    );
    git(dir, 'add', 'package.json');
    git(dir, 'commit', '-m', 'bump version');
    assert.deepEqual(await selectJobs({ base, cwd: dir }), none);

    // Dependency change: full matrix.
    await writeFile(
      resolve(dir, 'package.json'),
      JSON.stringify({
        name: 'hongguo',
        version: '0.1.7',
        private: true,
        dependencies: { foo: '1.0.0' },
      }),
    );
    git(dir, 'add', 'package.json');
    git(dir, 'commit', '-m', 'add dependency');
    assert.equal(await selectJobs({ base, cwd: dir }), all);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a release bump across nsh.json, package.json and product-version.json runs only the affected targets', async () => {
  // Reproduces PR #61: a version-only change to every manifest should build and test the two
  // shipped targets, the Web UI and the Android package gate, but never the Rust matrix or the
  // security audit.
  const dir = await repository();
  try {
    await mkdir(resolve(dir, 'apps/desktop'), { recursive: true });
    await mkdir(resolve(dir, 'apps/tv'), { recursive: true });
    await writeFile(
      resolve(dir, 'package.json'),
      JSON.stringify({ name: 'hongguo', version: '0.1.6', private: true }),
    );
    await writeFile(
      resolve(dir, 'product-version.json'),
      JSON.stringify({ version: '0.1.6', build: 7 }),
    );
    await writeFile(resolve(dir, 'apps/desktop/nsh.json'), JSON.stringify({ version: '0.1.6' }));
    await writeFile(resolve(dir, 'apps/tv/nsh.json'), JSON.stringify({ version: '0.1.6' }));
    git(dir, 'add', '-A');
    git(dir, 'commit', '-m', 'base');
    const base = git(dir, 'rev-parse', 'HEAD').trim();

    await writeFile(
      resolve(dir, 'package.json'),
      JSON.stringify({ name: 'hongguo', version: '0.1.7', private: true }),
    );
    await writeFile(
      resolve(dir, 'product-version.json'),
      JSON.stringify({ version: '0.1.7', build: 8 }),
    );
    await writeFile(resolve(dir, 'apps/desktop/nsh.json'), JSON.stringify({ version: '0.1.7' }));
    await writeFile(resolve(dir, 'apps/tv/nsh.json'), JSON.stringify({ version: '0.1.7' }));
    git(dir, 'add', '-A');
    git(dir, 'commit', '-m', 'chore(release): prepare v0.1.7');

    assert.deepEqual(await selectJobs({ base, cwd: dir }), {
      rust: false,
      desktop: true,
      tv: true,
      android: true,
      security: false,
      ui: true,
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a mix of paths merges, and one undecidable path restores the full matrix', () => {
  assert.deepEqual(combine([classify('apps/tv/App.tsx'), classify('docs/README.md')]), {
    rust: false,
    desktop: false,
    tv: true,
    security: false,
    android: false,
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
    android: false,
    ui: true,
  });
});

test('composition roots are classified by the shared ownership table', () => {
  assert.deepEqual(classify('packages/app/src/desktop/pages/Home.tsx'), {
    rust: false,
    desktop: true,
    tv: false,
    security: false,
    android: false,
    ui: true,
  });
  assert.deepEqual(classify('packages/app/src/tv/pages/Search.tsx'), {
    rust: false,
    desktop: false,
    tv: true,
    security: false,
    android: false,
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

test('the entry matrix lists one row per native entry host, filtered by selection', () => {
  // Nothing tested this and it decides which platforms a run builds on. A regression here either
  // drops a platform (silently unverified) or adds a job the selection said to skip.
  assert.deepEqual(entryMatrix(all), [
    { target: 'desktop', os: 'macos-15' },
    { target: 'desktop', os: 'windows-2025' },
    { target: 'desktop', os: 'ubuntu-24.04' },
  ]);
  assert.deepEqual(entryMatrix({ ...none, desktop: true }), [
    { target: 'desktop', os: 'macos-15' },
    { target: 'desktop', os: 'windows-2025' },
    { target: 'desktop', os: 'ubuntu-24.04' },
  ]);
  // TV ships only as the Android host; the Web UI suite covers its pages and the Android job
  // builds/lints the host, so selecting TV must not add a macOS native entry row.
  assert.deepEqual(entryMatrix({ ...none, tv: true }), []);
  assert.equal(entryMatrixOutput({ ...none, tv: true }), '');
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
  // Windows desktop spends most of a PR's wall clock compiling for a compatibility row no
  // reviewer reads. It still gates every merge (check + build since the behavior suite moved
  // to macOS).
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
