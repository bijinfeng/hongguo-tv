import { relative, resolve, sep } from 'node:path';

/** Shared source-of-truth for the incremental app composition migration. */
export const targetRoots = Object.freeze(['shared', 'desktop', 'tv']);

const rootPrefixes = Object.freeze(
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
  return targetRoots.find((target) => normalized.startsWith(rootPrefixes[target]));
}

/** Returns the target root reached by a relative import from an app composition file. */
export function targetRootForResolvedPath(base, file, specifier) {
  const resolved = resolve(file, '..', specifier);
  const relativePath = relative(resolve(base, 'packages/app/src'), resolved).split(sep).join('/');
  return targetRoots.find(
    (target) => relativePath === target || relativePath.startsWith(`${target}/`),
  );
}

export const targetRootPrefixes = rootPrefixes;
