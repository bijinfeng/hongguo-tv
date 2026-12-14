import { readdir, readFile } from 'node:fs/promises';
import { resolve, relative, sep } from 'node:path';
import { root } from './process.mjs';

export const targetRoots = Object.freeze(['shared', 'desktop', 'tv']);
const targetRootPrefixes = Object.freeze(
  Object.fromEntries(targetRoots.map((target) => [target, `packages/app/src/${target}/`])),
);

export function normalizePath(path) {
  return String(path ?? '')
    .replaceAll('\\', '/')
    .replace(/^\.\//, '');
}

/** Returns the owning app root for a repo path, or undefined for legacy/mixed code. */
export function targetRootForPath(path) {
  const normalized = normalizePath(path);
  return targetRoots.find((target) => normalized.startsWith(targetRootPrefixes[target]));
}

/** Returns the target root reached by a relative import from an app composition file. */
export function targetRootForResolvedPath(base, file, specifier) {
  const resolved = resolve(file, '..', specifier);
  const relativePath = relative(resolve(base, 'packages/app/src'), resolved).split(sep).join('/');
  return targetRoots.find(
    (target) => relativePath === target || relativePath.startsWith(`${target}/`),
  );
}

async function files(dir) {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (['node_modules', '.nsh'].includes(entry.name)) continue;
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) result.push(...(await files(path)));
    else if (/\.(?:ts|tsx)$/.test(entry.name)) result.push(path);
  }
  return result;
}

/**
 * The app migration has three explicit ownership roots. Empty roots are valid during the
 * incremental migration; once a module moves into one, it cannot reach another target root in a
 * direction that would make CI classify the file incorrectly.
 */
async function targetBoundaryFiles(base) {
  const result = [];
  for (const target of targetRoots) {
    const dir = resolve(base, 'packages', 'app', 'src', target);
    try {
      result.push(...(await files(dir)).map((file) => ({ file, target })));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return result;
}

async function targetBoundaries(base) {
  for (const { file, target } of await targetBoundaryFiles(base)) {
    const text = await readFile(file, 'utf8');
    for (const match of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g)) {
      const specifier = match[1];
      if (!specifier.startsWith('.')) continue;
      const other = targetRootForResolvedPath(base, file, specifier);
      if (other && other !== target && !(other === 'shared' && target !== 'shared'))
        throw new Error(`${relative(base, file)}: forbidden target dependency ${specifier}`);
    }
  }
}

export async function boundaries(base = root) {
  const rules = { contracts: [], 'core-client': ['contracts'], ui: [], app: ['ui', 'core-client'] };
  for (const [name, dependencies] of Object.entries(rules)) {
    for (const file of await files(resolve(base, 'packages', name))) {
      const text = await readFile(file, 'utf8');
      for (const match of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g)) {
        const specifier = match[1];
        const dependency = specifier.startsWith('@hongguo/') ? specifier.split('/')[1] : null;
        const escaped =
          specifier.startsWith('.') &&
          !relative(resolve(base, 'packages', name), resolve(file, '..', specifier))
            .split(sep)
            .every((part) => part !== '..');
        if (
          escaped ||
          (dependency && !dependencies.includes(dependency)) ||
          /^(node:|react(?:\/|$)|react-dom(?:\/|$))/.test(specifier)
        ) {
          throw new Error(`${relative(base, file)}: forbidden dependency ${specifier}`);
        }
      }
    }
  }
  await targetBoundaries(base);
  console.log('Package boundaries passed');
}
