import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { nshVersion, root } from './process.mjs';

const cratesIo = 'registry+https://github.com/rust-lang/crates.io-index';
const independentNshPackages = new Set(['nsh-icon', 'nsh-icon-lucide']);
const separateSourcePackages = new Set(['nsh-longbridge']);
const lockfiles = ['Cargo.lock', 'fuzz/Cargo.lock'];

/** Returns the package records Cargo wrote, without treating dependency arrays as records. */
export function cargoPackages(lockfile) {
  const packages = [];
  let current;
  const flush = () => {
    if (current?.name) packages.push(current);
    current = undefined;
  };
  for (const line of lockfile.split('\n')) {
    if (line.trim() === '[[package]]') {
      flush();
      current = {};
      continue;
    }
    if (!current) continue;
    if (line.startsWith('[')) {
      flush();
      continue;
    }
    const field = /^(name|version|source) = "([^"]*)"$/.exec(line);
    if (field) current[field[1]] = field[2];
  }
  flush();
  return packages;
}

/**
 * NSH's first-party crates share one release and one Cargo graph. Extension packages release on
 * their own cadence; Longbridge has no release tags and is pinned to a reviewed revision.
 */
export function validateNshDependencies(lockfile, version) {
  const packages = cargoPackages(lockfile).filter((entry) => entry.name.startsWith('nsh-'));
  if (!packages.length) return [];
  const production = packages.filter((entry) => !separateSourcePackages.has(entry.name));
  const byName = new Map();
  for (const entry of production) {
    const records = byName.get(entry.name) ?? [];
    records.push(entry);
    byName.set(entry.name, records);
  }
  for (const required of ['nsh-base', 'nsh-core', 'nsh-engine']) {
    if (!byName.has(required))
      throw new Error(`${required} is missing from the production Cargo graph`);
  }
  for (const [name, records] of byName) {
    if (records.length !== 1)
      throw new Error(`${name} resolves ${records.length} times instead of once`);
    const [entry] = records;
    if (entry.source !== cratesIo)
      throw new Error(`${name} must come from crates.io, found ${entry.source ?? 'no source'}`);
    if (!independentNshPackages.has(name) && entry.version !== version)
      throw new Error(`${name} ${entry.version} does not match NSH ${version}`);
  }
  return production;
}

/** Fails when a committed production lockfile keeps a Git patch or a second NSH release alive. */
export async function checkNshDependencies(files = lockfiles) {
  for (const file of files) {
    const lockfile = await readFile(resolve(root, file), 'utf8');
    const packages = validateNshDependencies(lockfile, nshVersion);
    console.log(`${file}: ${packages.length} NSH packages use the standard crates.io graph`);
  }
}

if (import.meta.main) {
  try {
    if (process.argv.length > 2) throw new Error('Expected no arguments');
    await checkNshDependencies();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
