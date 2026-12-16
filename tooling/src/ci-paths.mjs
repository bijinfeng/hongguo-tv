// Which CI jobs a change can affect. ENGINEERING §8 allows trimming the matrix once it is
// stable, so a change that cannot reach a target skips it. Anything whose reach is not
// provably limited returns `null`, which the caller must treat as the full matrix.
import { root } from './process.mjs';
import { normalizePath, targetRootForPath } from './boundaries.mjs';

/** Everything: shared packages, contracts, Rust crates, toolchains and CI itself. */
export const all = Object.freeze({
  rust: true,
  desktop: true,
  tv: true,
  android: true,
  security: true,
  ui: true,
});
/** Nothing to build; only documentation-formatting checks still apply. */
export const none = Object.freeze({
  rust: false,
  desktop: false,
  tv: false,
  android: false,
  security: false,
  ui: false,
});

// The Rust workspace members inside the apps; their sources are crates, not app code.
const NATIVE = /^apps\/(?:desktop|tv)\/native\//;

// Documentation, history and design records never reach a build or a type check.
const DOCS = /^(?:docs\/|design\/|openspec\/)/;
// Root-level docs that carry no build: PRODUCT now lives under docs/, which the
// prefix rule above already covers, so only these remain.
const DOC_FILES = /^(?:README\.md|LICENSE|THIRD_PARTY_NOTICES\.md|AGENTS\.md|DESIGN\.md)$/i;
// Documentation files in any directory carry no build logic. READMEs, LICENSE files and agent
// instructions are never consumed by the build, type check or test runners.
const ANY_DOC_FILE = /(?:^|\/)(?:README\.md|LICENSE|AGENTS\.md)$/i;

// Git and editor configuration never reaches a build, type check or test.
const VCS_CONFIG = /^(?:\.editorconfig|\.gitattributes|\.gitignore)$/;

// Formatter and linter configuration is consumed only by the `checks` job's fmt/lint steps;
// it cannot change Rust clippy, the NSH build or any product behavior.
const FORMAT_LINT_CONFIG = /^(?:\.oxfmtrc\.json|\.oxlintrc\.json|rustfmt\.toml)$/;

// Dependency-bot and lock files for non-build tooling: Renovate config and the skill lockfile
// carry no code or dependency that the product build consumes.
const BOT_CONFIG = /^(?:renovate\.json|skills-lock\.json)$/;

// IDE and agent configuration lives outside the build graph entirely.
const IDE_CONFIG = /^(?:\.agents\/|\.codex\/|\.config\/|\.impeccable\/|\.vscode\/)/;

// GitHub configuration that is not the CI matrix itself: composite actions, repo hooks and
// the extended (coverage/fuzz) workflow. The TV setup action is the one exception: it is an
// input to the Android build gate and is classified below. `ci.yml` stays undecidable on purpose.
const GITHUB_AUX = /^\.github\/(?:actions\/|hooks\/|workflows\/extended\.yml$)/;
const TV_ANDROID_ACTION = /^\.github\/actions\/setup-tv(?:\/|$)/;
// The shared pnpm/NSH setup actions are inputs to the CI jobs, so a change must exercise the
// full matrix rather than skip it as generic GitHub configuration.
const SHARED_CI_ACTION = /^\.github\/actions\/setup-(?:nsh|pnpm)(?:\/|$)/;
// Android host sources, Gradle inputs and manifests reach the TV/Web composition and the Android
// package gate. Documentation under the host remains checks-only through ANY_DOC_FILE above.
const TV_ANDROID_HOST = /^apps\/tv\/android(?:\/|$)/;
const TV_MANIFEST = /^apps\/tv\/nsh\.json$/;

// Release orchestration and the site/status publish workflows have their own contract tests in
// `checks` (release metadata, archive identity, signing inputs, the static site, the status
// bundle). They cannot reach product binaries, so do not make a workflow-only change wait for
// the workspace, Rust or platform behavior matrix.
const FAST_PROCESS_FILES =
  /^\.github\/(?:pull_request_template\.md|workflows\/(?:release-(?:publish|validation|preview)|tv-release-candidate|site)\.yml)$/;
const RELEASE_NOTES_PROCESS =
  /^(?:\.cliff\.toml|tooling\/(?:src\/release-notes\.mjs|test\/release-notes\.test\.mjs))$/;

// `product-version.json` is the single source of truth for the product version and build
// number (ENGINEERING §10). It contains only `version` and `build`, never build logic or
// dependencies, so a bump reaches no Rust/security gate. `package.json` requires content
// analysis because a dependency or script change must run the full matrix; see
// `selectJobs`/`selectJobsReport` for the version-only override.
const VERSION_METADATA = /^product-version\.json$/;

/**
 * Job selection for one changed path, or `null` when paths alone cannot decide. Every
 * unlisted location (root configs, tooling, contracts, packages, crates, services) is
 * shared and therefore returns `null`.
 */
export function classify(path) {
  const normalized = normalizePath(path);
  if (!normalized) return null;
  if (
    DOCS.test(normalized) ||
    DOC_FILES.test(normalized) ||
    ANY_DOC_FILE.test(normalized) ||
    VCS_CONFIG.test(normalized) ||
    FORMAT_LINT_CONFIG.test(normalized) ||
    BOT_CONFIG.test(normalized) ||
    IDE_CONFIG.test(normalized)
  )
    return none;
  if (TV_ANDROID_HOST.test(normalized) || TV_MANIFEST.test(normalized))
    return { ...none, tv: true, android: true, ui: true };
  if (TV_ANDROID_ACTION.test(normalized)) return { ...none, android: true };
  if (SHARED_CI_ACTION.test(normalized)) return null;
  if (GITHUB_AUX.test(normalized)) return none;
  if (FAST_PROCESS_FILES.test(normalized)) return none;
  if (RELEASE_NOTES_PROCESS.test(normalized)) return none;
  if (VERSION_METADATA.test(normalized)) return none;
  // The static site is a separate Astro app with its own `site.yml` workflow; it is never
  // built by `nsh` and cannot reach the desktop, TV or Rust product targets.
  if (/^apps\/site\//.test(normalized)) return none;
  // Fuzz targets live in an excluded Cargo workspace (`Cargo.toml#workspace.exclude`) and
  // are exercised only by the `extended` coverage/fuzz workflow, never by the CI matrix.
  if (/^fuzz\//.test(normalized)) return none;
  // Contract fixtures are read by Rust integration tests, so a change reaches the Rust matrix
  // and the security audit, but no app build or the Web UI suite.
  if (/^contracts\/fixtures\//.test(normalized)) return { ...none, rust: true, security: true };
  // A native crate is a Rust workspace member even though it lives under an app.
  if (NATIVE.test(normalized)) return { ...none, rust: true, security: true };
  // Standalone Rust services are workspace members, so clippy/nextest compile and test them,
  // but they are deployed independently and never reach a desktop, TV or Web UI artifact.
  if (/^services\/(?:core-api|status)\/(?:src|tests|web)\//.test(normalized))
    return { ...none, rust: true, security: true };
  if (/^services\/(?:core-api|status)\/Cargo\.toml$/.test(normalized))
    return { ...none, rust: true, security: true };
  // Service docs, env examples and deployment files never reach a product build.
  if (/^services\/status\//.test(normalized)) return none;
  // Shared UI components, assets and themes are consumed by every target composition and by
  // the Web UI suite. They contain no Rust and no dependency declarations, so a change reaches
  // every app build and the browser tests but never the Rust matrix or the security audit.
  // `packages/ui/package.json` is intentionally excluded: a dependency change must run the
  // full matrix (and surfaces through pnpm-lock.yaml anyway).
  if (
    /^packages\/ui\/(?:src|dev|test|assets|theme(?:\.tv)?\.json|tokens\.generated\.ts)/.test(
      normalized,
    )
  )
    return { ...none, desktop: true, tv: true, ui: true };
  // The harness is a test host with no shipped artifact: `workspace` still type-checks and
  // builds it, so its own edits need no target job. The Web UI entry does read its manifest,
  // lockfile and logo, though, so those files still reach the browser suite.
  if (/^apps\/harness\//.test(normalized)) return { ...none, ui: true };
  const owner = targetRootForPath(normalized);
  // Target composition roots are rendered by the Web page entry too: `DesktopShell` and
  // `TvShell` are what `ui:test` mounts, so their edits reach both jobs.
  if (owner === 'desktop' || owner === 'tv') return { ...none, [owner]: true, ui: true };
  // Shared migration roots are deliberately conservative: their code is reachable by both
  // compositions even when a particular file currently looks target-neutral.
  if (owner === 'shared') return null;
  // An app's own sources and tests produce that target's binaries alone, while its entry and
  // preview pages are copied into the generated Web project.
  const app = /^apps\/(desktop|tv)\//.exec(normalized);
  if (app) return { ...none, [app[1]]: true, ui: true };
  return null;
}

/** Merge per-path verdicts; an undecidable path forces the full matrix. */
export function combine(verdicts) {
  const merged = {
    rust: false,
    desktop: false,
    tv: false,
    android: false,
    security: false,
    ui: false,
  };
  for (const verdict of verdicts) {
    if (!verdict) return all;
    for (const name of Object.keys(merged)) if (verdict[name]) merged[name] = true;
  }
  return Object.freeze(merged);
}

/** Select the CI jobs for a list of changed paths. */
export function select(paths) {
  if (!Array.isArray(paths) || !paths.length) return all;
  return combine(paths.map(classify));
}

/** Human-readable evidence for the scope decision; kept separate from the machine selection. */
export function classifyReason(path) {
  const normalized = normalizePath(path);
  if (!normalized) return { path: normalized, category: 'undecidable', reason: 'empty path' };
  if (DOCS.test(normalized) || DOC_FILES.test(normalized) || ANY_DOC_FILE.test(normalized))
    return { path: normalized, category: 'checks-only', reason: 'documentation or reference' };
  if (VCS_CONFIG.test(normalized))
    return { path: normalized, category: 'checks-only', reason: 'git or editor configuration' };
  if (FORMAT_LINT_CONFIG.test(normalized))
    return {
      path: normalized,
      category: 'checks-only',
      reason: 'formatter or linter configuration',
    };
  if (BOT_CONFIG.test(normalized))
    return {
      path: normalized,
      category: 'checks-only',
      reason: 'dependency-bot or non-build lock file',
    };
  if (IDE_CONFIG.test(normalized))
    return { path: normalized, category: 'checks-only', reason: 'IDE or agent configuration' };
  if (TV_ANDROID_ACTION.test(normalized))
    return {
      path: normalized,
      category: 'android',
      reason: 'Android TV CI toolchain setup',
    };
  if (SHARED_CI_ACTION.test(normalized))
    return {
      path: normalized,
      category: 'shared',
      reason: 'shared CI toolchain setup',
    };
  if (GITHUB_AUX.test(normalized))
    return {
      path: normalized,
      category: 'checks-only',
      reason: 'GitHub configuration outside the CI matrix',
    };
  if (FAST_PROCESS_FILES.test(normalized))
    return { path: normalized, category: 'checks-only', reason: 'release process input' };
  if (RELEASE_NOTES_PROCESS.test(normalized))
    return { path: normalized, category: 'checks-only', reason: 'release notes process input' };
  if (VERSION_METADATA.test(normalized))
    return { path: normalized, category: 'checks-only', reason: 'version metadata only' };
  if (TV_ANDROID_HOST.test(normalized))
    return {
      path: normalized,
      category: 'android',
      reason: 'Android TV host and Gradle inputs',
    };
  if (TV_MANIFEST.test(normalized))
    return {
      path: normalized,
      category: 'tv',
      reason: 'TV manifest also selects the Android gate',
    };
  if (/^apps\/site\//.test(normalized))
    return {
      path: normalized,
      category: 'checks-only',
      reason: 'static site, covered by site.yml',
    };
  if (/^fuzz\//.test(normalized))
    return {
      path: normalized,
      category: 'checks-only',
      reason: 'fuzz targets, covered by extended.yml',
    };
  if (/^contracts\/fixtures\//.test(normalized))
    return {
      path: normalized,
      category: 'rust',
      reason: 'contract fixture consumed by Rust tests',
    };
  if (NATIVE.test(normalized))
    return { path: normalized, category: 'shared', reason: 'Rust workspace member' };
  if (
    /^services\/(?:core-api|status)\/(?:src|tests|web)\/|^services\/(?:core-api|status)\/Cargo\.toml$/.test(
      normalized,
    )
  )
    return { path: normalized, category: 'rust', reason: 'standalone Rust service' };
  if (/^services\/status\//.test(normalized))
    return {
      path: normalized,
      category: 'checks-only',
      reason: 'service docs, env or deployment files',
    };
  if (
    /^packages\/ui\/(?:src|dev|test|assets|theme(?:\.tv)?\.json|tokens\.generated\.ts)/.test(
      normalized,
    )
  )
    return {
      path: normalized,
      category: 'ui',
      reason: 'shared UI components consumed by every target',
    };
  if (/^apps\/harness\//.test(normalized))
    return { path: normalized, category: 'ui', reason: 'Web UI host inputs' };
  const owner = targetRootForPath(normalized);
  if (owner === 'desktop' || owner === 'tv')
    return { path: normalized, category: owner, reason: `target composition root: ${owner}` };
  if (owner === 'shared')
    return { path: normalized, category: 'shared', reason: 'shared composition root' };
  const app = /^apps\/(desktop|tv)\//.exec(normalized);
  if (app) return { path: normalized, category: app[1], reason: `target app entry: ${app[1]}` };
  return {
    path: normalized,
    category: 'shared',
    reason: 'unclassified path; safe full-matrix fallback',
  };
}

// One runner per target with a native entry suite. Desktop runs its behavior suite on macOS,
// while the Windows and Linux rows prove the same target still checks and builds. TV ships
// only as the Android host: its pages run in the Web UI suite and the Android job builds and
// lints that host, so a macOS TV row would gate a host the product does not ship.
const ENTRY_HOSTS = {
  desktop: ['macos-15', 'windows-2025', 'ubuntu-24.04'],
};

// A pull request keeps the Linux host, which is where the workspace gates already run, and
// drops Windows: its cold desktop compile is most of a pull request's wall clock for a
// compatibility row a review is not reading. Windows still gates every merge, on the `push`
// run for the merged commit.
const PULL_REQUEST_HOSTS = new Set(['macos-15', 'ubuntu-24.04']);

/**
 * The `entry` job's matrix for a selection. A job-level `if` cannot read `matrix`, so the
 * scope computes the matrix instead and the job expands whatever it is given.
 *
 * `event` names the trigger: on a pull request the matrix narrows to `PULL_REQUEST_HOSTS`,
 * and every other event keeps `ENTRY_HOSTS`. Narrowing here rather than dropping the rows
 * entirely keeps the `required` gate honest: it still demands every job this matrix names,
 * so a narrowed PR run cannot silently skip a host that the merge will not cover either.
 */
export function entryMatrix(selection, { event } = {}) {
  const pullRequest = event === 'pull_request';
  return Object.entries(ENTRY_HOSTS)
    .filter(([target]) => selection[target])
    .flatMap(([target, hosts]) =>
      hosts
        .filter((os) => !pullRequest || PULL_REQUEST_HOSTS.has(os))
        .map((os) => ({ target, os })),
    );
}

/**
 * The `scope` step's `entry` output. No product target means no matrix row: GitHub Actions
 * fails a matrix job whose include list is empty, and the job's `if` must be able to skip it.
 */
export function entryMatrixOutput(selection, { event } = {}) {
  const matrix = entryMatrix(selection, { event });
  return matrix.length ? JSON.stringify({ include: matrix }) : '';
}

async function git(args, cwd) {
  const { execFile } = await import('node:child_process');
  return new Promise((done, fail) => {
    execFile('git', args, { cwd, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => {
      if (error) fail(error);
      else done(stdout);
    });
  });
}

/** File content at a ref, or `null` if the path does not exist at that ref. */
async function gitShow(ref, path, cwd) {
  try {
    return await git(['show', `${ref}:${path}`], cwd);
  } catch {
    return null;
  }
}

/**
 * Whether `package.json` changed only its `version` field between `base` and `head`. A
 * dependency, script or any other field change must run the full matrix, so any comparison
 * failure (missing ref, unparseable JSON) conservatively returns `false` and the caller
 * falls back to the full matrix.
 */
async function isVersionOnlyPackageJsonChange(base, head, cwd) {
  const [oldRaw, newRaw] = await Promise.all([
    gitShow(base, 'package.json', cwd),
    gitShow(head, 'package.json', cwd),
  ]);
  if (oldRaw == null || newRaw == null) return false;
  let oldPkg, newPkg;
  try {
    oldPkg = JSON.parse(oldRaw);
    newPkg = JSON.parse(newRaw);
  } catch {
    return false;
  }
  const strip = (pkg) => {
    const { version: _version, ...rest } = pkg;
    return rest;
  };
  return JSON.stringify(strip(oldPkg)) === JSON.stringify(strip(newPkg));
}

/**
 * Changed paths of the commit range GitHub reports for this run. A push that creates a
 * branch has no merge base, so its own commits are described instead.
 */
export async function changedPaths({ base, head = 'HEAD', cwd = root } = {}) {
  const zero = /^0+$/;
  const usable = typeof base === 'string' && /^[0-9a-f]{7,40}$/.test(base) && !zero.test(base);
  const args = usable
    ? ['diff', '--name-only', `${base}...${head}`]
    : ['diff-tree', '--no-commit-id', '--name-only', '--root', '-r', head];
  return (await git(args, cwd))
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

/**
 * Verdicts for a set of changed paths, with content-aware overrides for files whose
 * reach cannot be decided by path alone. `package.json` is the only one today: a version
 * bump reaches nothing, but a dependency or script change reaches everything.
 */
async function verdictsForPaths(paths, { base, head = 'HEAD', cwd } = {}) {
  const verdicts = [];
  for (const path of paths) {
    if (path === 'package.json' && base && head) {
      const versionOnly = await isVersionOnlyPackageJsonChange(base, head, cwd);
      verdicts.push(versionOnly ? none : null);
    } else {
      verdicts.push(classify(path));
    }
  }
  return verdicts;
}

/** Job selection for this run; any Git failure means the full matrix rather than a skip. */
export async function selectJobs(options) {
  try {
    const paths = await changedPaths(options);
    return combine(await verdictsForPaths(paths, options));
  } catch {
    return all;
  }
}

/** Full scope evidence for CI logs; a Git failure is itself recorded as a fallback reason. */
export async function selectJobsReport(options) {
  try {
    const paths = await changedPaths(options);
    const verdicts = await verdictsForPaths(paths, options);
    const selection = combine(verdicts);
    return { selection, paths, reasons: paths.map(classifyReason) };
  } catch (error) {
    return {
      selection: all,
      paths: [],
      reasons: [
        {
          category: 'shared',
          reason: `Git range unavailable; full matrix fallback: ${error.message}`,
        },
      ],
    };
  }
}
