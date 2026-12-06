// Which CI jobs a change can affect. ENGINEERING §8 allows trimming the matrix once it is
// stable, so a change that cannot reach a target skips it. Anything whose reach is not
// provably limited returns `null`, which the caller must treat as the full matrix.
import { root } from './process.mjs';
import { normalizePath, targetRootForPath } from './target-ownership.mjs';

/** Everything: shared packages, contracts, Rust crates, toolchains and CI itself. */
export const all = Object.freeze({ rust: true, desktop: true, tv: true, security: true, ui: true });
/** Nothing to build; only documentation-formatting checks still apply. */
export const none = Object.freeze({
  rust: false,
  desktop: false,
  tv: false,
  security: false,
  ui: false,
});

// The Rust workspace members inside the apps; their sources are crates, not app code.
const NATIVE = /^apps\/(?:desktop|tv)\/native\//;

// Documentation, history and read-only references never reach a build or a type check.
const DOCS = /^(?:docs\/|design\/|openspec\/|upstream\/)/;
// Root-level docs that carry no build: PRODUCT and VALIDATION now live under docs/, which the
// prefix rule above already covers, so only these remain.
const DOC_FILES = /^(?:README\.md|LICENSE|THIRD_PARTY_NOTICES\.md)$/i;

// Release orchestration and the site/status publish workflows have their own contract tests in
// `checks` (release metadata, archive identity, signing inputs, the static site, the status
// bundle). They cannot reach product binaries, so do not make a workflow-only change wait for
// the workspace, Rust or platform behavior matrix. `ci.yml` stays undecidable on purpose:
// changing the selector or required gate must exercise every gate it can alter.
const FAST_PROCESS_FILES =
  /^\.github\/(?:pull_request_template\.md|workflows\/(?:release-(?:publish|validation|preview)|tv-release-candidate|site)\.yml)$/;

/**
 * Job selection for one changed path, or `null` when paths alone cannot decide. Every
 * unlisted location (root configs, tooling, contracts, packages, crates, services) is
 * shared and therefore returns `null`.
 */
export function classify(path) {
  const normalized = normalizePath(path);
  if (!normalized) return null;
  if (DOCS.test(normalized) || DOC_FILES.test(normalized)) return none;
  if (FAST_PROCESS_FILES.test(normalized)) return none;
  // A native crate is a Rust workspace member even though it lives under an app.
  if (NATIVE.test(normalized)) return { ...none, rust: true, security: true };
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
  const merged = { rust: false, desktop: false, tv: false, security: false, ui: false };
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
  if (DOCS.test(normalized) || DOC_FILES.test(normalized))
    return { path: normalized, category: 'checks-only', reason: 'documentation or reference' };
  if (FAST_PROCESS_FILES.test(normalized))
    return { path: normalized, category: 'checks-only', reason: 'release process input' };
  if (NATIVE.test(normalized))
    return { path: normalized, category: 'shared', reason: 'Rust workspace member' };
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

// One runner per target; desktop additionally gates on the Windows and Linux hosts, matching
// the ENGINEERING matrix's desktop-windows / desktop-linux rows.
const ENTRY_HOSTS = {
  desktop: ['macos-15', 'windows-2025', 'ubuntu-24.04'],
  tv: ['macos-15'],
};

// A pull request keeps the Linux host, which is where the workspace gates already run, and
// drops Windows: its cold desktop suite is 8m44s of Rust plus a 7m30s runner build, most of
// a pull request's wall clock for a compatibility row a review is not reading. Windows still
// gates every merge, on the `push` run for the merged commit.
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

/** Job selection for this run; any Git failure means the full matrix rather than a skip. */
export async function selectJobs(options) {
  try {
    return select(await changedPaths(options));
  } catch {
    return all;
  }
}

/** Full scope evidence for CI logs; a Git failure is itself recorded as a fallback reason. */
export async function selectJobsReport(options) {
  try {
    const paths = await changedPaths(options);
    return { selection: select(paths), paths, reasons: paths.map(classifyReason) };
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
