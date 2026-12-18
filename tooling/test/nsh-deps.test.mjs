import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { cargoPackages, validateNshDependencies } from '../src/nsh-deps.mjs';

const packageBlock = (name, version, source) =>
  `[[package]]\nname = "${name}"\nversion = "${version}"\nsource = "${source}"\n`;
const registry = 'registry+https://github.com/rust-lang/crates.io-index';
const production = [
  packageBlock('nsh-base', '0.10.0', registry),
  packageBlock('nsh-core', '0.10.0', registry),
  packageBlock('nsh-engine', '0.10.0', registry),
].join('\n');

test('the guard reads Cargo package records, not dependency strings', () => {
  const packages = cargoPackages(`${production}\ndependencies = [\n "nsh-core 0.10.0",\n]\n`);
  assert.deepEqual(
    packages.map(({ name, version }) => [name, version]),
    [
      ['nsh-base', '0.10.0'],
      ['nsh-core', '0.10.0'],
      ['nsh-engine', '0.10.0'],
    ],
  );
});

test('independent extensions stay at their own versions while the NSH core has one release', () => {
  const lockfile = [
    production,
    packageBlock('nsh-icon', '0.2.3', registry),
    packageBlock('nsh-icon-lucide', '0.2.3', registry),
    packageBlock(
      'nsh-longbridge',
      '0.1.0',
      'git+https://github.com/longbridge/nsh-longbridge?rev=abc#abc',
    ),
  ].join('\n');
  assert.equal(validateNshDependencies(lockfile, '0.10.0').length, 5);
});

test('a Git patch or mixed NSH release fails the production guard', () => {
  assert.throws(
    () =>
      validateNshDependencies(
        production.replace(
          `source = "${registry}"`,
          'source = "git+https://github.com/longbridge/nsh#abc"',
        ),
        '0.10.0',
      ),
    /must come from crates\.io/,
  );
  assert.throws(
    () =>
      validateNshDependencies(
        production.replace('version = "0.10.0"', 'version = "0.9.0"'),
        '0.10.0',
      ),
    /does not match NSH 0\.10\.0/,
  );
  assert.throws(
    () =>
      validateNshDependencies(
        `${production}\n${packageBlock('nsh-core', '0.10.0', registry)}`,
        '0.10.0',
      ),
    /resolves 2 times/,
  );
  assert.throws(
    () =>
      validateNshDependencies(
        `${production}\n${packageBlock('nsh-dev', '0.10.1', registry)}`,
        '0.10.0',
      ),
    /nsh-dev 0\.10\.1 does not match NSH 0\.10\.0/,
  );
});

test('committed production lockfiles use the standard NSH dependency graph', async () => {
  for (const file of ['Cargo.lock', 'fuzz/Cargo.lock']) {
    const lockfile = await readFile(resolve(import.meta.dirname, '../..', file), 'utf8');
    const packages = validateNshDependencies(lockfile, '0.10.0');
    if (file === 'Cargo.lock')
      assert.ok(
        packages.some(({ name }) => name === 'nsh-dev'),
        'the native test host needs nsh-dev pinned in its application lock seed',
      );
  }
});
