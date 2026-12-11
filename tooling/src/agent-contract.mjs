import { access, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { nshVersion, root, satisfies } from './process.mjs';

/** Root instructions stay routing and judgment; checked rules live in code. */
export const AGENTS_MAX_BYTES = 3072;

/** Markdown a reader reaches from the current docs; history keeps its frozen links. */
export const CURRENT_DOCS = [
  'AGENTS.md',
  'packages/ui/AGENTS.md',
  'README.md',
  'DESIGN.md',
  'docs/README.md',
  'docs/PRODUCT.md',
  'docs/ARCHITECTURE.md',
  'docs/ENGINEERING.md',
  'docs/feature-ledger.md',
  'docs/development.md',
  'docs/implementation-roadmap.md',
  'docs/github-delivery-and-updates.md',
  'docs/client-updates.md',
  'docs/release-metadata-validation.md',
  'docs/playback-v5.md',
  'packages/ui/README.md',
  'packages/app/README.md',
  'packages/core-client/README.md',
  'contracts/README.md',
  'services/status/README.md',
  'crates/native-bridge/README.md',
];

/** Product packages may not gain a second UI runtime. */
const FORBIDDEN_DEPENDENCIES =
  /^(?:react|react-dom|preact|vue|svelte|solid-js|lit|jquery|bootstrap|tailwindcss|vite|next|nuxt|@vitejs\/|@angular\/|@sveltejs\/)/;

/** Source trees that render the product; fixtures and the site are outside. */
const PRODUCT_SOURCE =
  /^(?:apps\/(?:desktop|tv|harness)|packages\/(?:app|ui|core-client|contracts))\//;

/** Git-tracked files only: ignored build output and local evidence are not source. */
export function trackedFiles(base = root) {
  const result = spawnSync('git', ['ls-files', '-z'], { cwd: base, encoding: 'buffer' });
  if (result.status !== 0) throw new Error(result.stderr.toString() || 'git ls-files failed');
  return result.stdout
    .toString()
    .split('\0')
    .filter(Boolean)
    .map((path) => path.replaceAll('\\', '/'));
}

const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

/** The one NSH minor a workspace pinned to `version` may run. */
export function nshRequirement(version) {
  const match = /^(\d+)\.(\d+)\./.exec(version);
  if (!match) throw new Error(`Unsupported NSH version: ${version}`);
  return `>=${match[1]}.${match[2]}, <${match[1]}.${Number(match[2]) + 1}`;
}

/** Inline Markdown links only; reference definitions and code fences are not routing. */
export function markdownLinks(text) {
  const links = [];
  const withoutFences = text.replace(/```[\s\S]*?```/g, (block) => block.replace(/[^\n]/g, ' '));
  for (const match of withoutFences.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = match[1].replace(/^<|>$/g, '');
    if (!target || target.startsWith('#') || EXTERNAL.test(target)) continue;
    links.push(target);
  }
  return links;
}

/** GitHub's heading slug, including the numeric suffix for repeated headings. */
export function headingSlugs(text) {
  const seen = new Map();
  const slugs = new Set();
  const withoutFences = text.replace(/```[\s\S]*?```/g, '');
  for (const line of withoutFences.split('\n')) {
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (!heading) continue;
    const base = heading[2]
      .trim()
      .toLowerCase()
      .replace(/<[^>]+>/g, '')
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s/g, '-');
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    slugs.add(count ? `${base}-${count}` : base);
  }
  return slugs;
}

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export async function agentContract(base = root) {
  const failures = [];
  const agents = await readFile(resolve(base, 'AGENTS.md'), 'utf8');
  const agentsBytes = Buffer.byteLength(agents);
  if (agentsBytes > AGENTS_MAX_BYTES)
    failures.push(
      `AGENTS.md is ${agentsBytes} bytes; cap is ${AGENTS_MAX_BYTES}. Move checked rules into tooling/test and keep routing here.`,
    );

  for (const file of CURRENT_DOCS) {
    const path = resolve(base, file);
    if (!(await exists(path))) {
      failures.push(`${file}: current doc is missing`);
      continue;
    }
    const text = await readFile(path, 'utf8');
    for (const link of markdownLinks(text)) {
      const [target, fragment] = link.split('#');
      const resolved = target ? resolve(dirname(path), target) : path;
      if (!(await exists(resolved))) {
        failures.push(`${file}: link target does not exist: ${link}`);
        continue;
      }
      if (fragment && /\.md$/i.test(resolved) && !resolved.includes('/docs/history/')) {
        const anchors = headingSlugs(await readFile(resolved, 'utf8'));
        if (!anchors.has(fragment)) failures.push(`${file}: anchor does not exist: ${link}`);
      }
    }
  }

  const files = trackedFiles(base);
  for (const file of files) {
    // Deletions stay in the index until committed; the contract judges the current tree.
    if (!(await exists(resolve(base, file)))) continue;
    if (
      /^(?:\.local|artifacts|target|\.nsh)\//.test(file) ||
      /(?:^|\/)runtime\.generated\.json$/.test(file)
    )
      failures.push(`${file}: generated, local, or credential-adjacent path must stay untracked`);
    if (/\.go$/i.test(file)) failures.push(`${file}: Go is retired; keep behavior in Rust`);
    if (PRODUCT_SOURCE.test(file) && /\.(?:css|html)$/i.test(file))
      failures.push(`${file}: product source has no parallel CSS/HTML implementation`);
    if (
      PRODUCT_SOURCE.test(file) &&
      /\.test\.tsx$/.test(file) &&
      !/^(?:apps\/(?:desktop|tv|harness))\/App\.test\.tsx$/.test(file)
    )
      failures.push(
        `${file}: only one native test entry per app; mount suites through Preview.tsx`,
      );
  }

  for (const app of ['desktop', 'tv', 'harness']) {
    const entry = `apps/${app}/App.test.tsx`;
    if (!files.includes(entry)) failures.push(`${entry}: native test entry is missing`);
    if (app !== 'harness' && !(await exists(resolve(base, `apps/${app}/Preview.tsx`))))
      failures.push(`apps/${app}/Preview.tsx: shared suite entry is missing`);
    const manifest = JSON.parse(await readFile(resolve(base, `apps/${app}/nsh.json`), 'utf8'));
    const requirement = nshRequirement(nshVersion);
    if (manifest.nsh !== requirement)
      failures.push(
        `apps/${app}/nsh.json: "nsh" must be ${JSON.stringify(requirement)} for .nsh-version ${nshVersion}`,
      );
    else if (!satisfies(nshVersion, manifest.nsh))
      failures.push(`apps/${app}/nsh.json: "nsh" does not accept .nsh-version ${nshVersion}`);
    for (const dependency of Object.keys(manifest.dependencies ?? {}))
      if (!dependency.startsWith('nsh-'))
        failures.push(`apps/${app}/nsh.json: ${dependency} is not an official nsh package`);
  }

  for (const packageName of ['app', 'ui', 'core-client', 'contracts']) {
    const manifest = JSON.parse(
      await readFile(resolve(base, `packages/${packageName}/package.json`), 'utf8'),
    );
    for (const name of Object.keys({
      ...(manifest.dependencies ?? {}),
      ...(manifest.devDependencies ?? {}),
    }))
      if (FORBIDDEN_DEPENDENCIES.test(name))
        failures.push(`packages/${packageName}/package.json: forbidden UI dependency ${name}`);
  }

  if (failures.length) throw new Error(failures.join('\n'));
  console.log('Agent contract passed');
}
