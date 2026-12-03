import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { root } from '../src/process.mjs';

test('literal pnpm commands in workflows resolve to declared scripts or pnpm builtins', async () => {
  const manifest = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
  const builtins = new Set(['install', 'exec', 'audit', 'store']);
  const directory = resolve(root, '.github/workflows');
  for (const file of await readdir(directory)) {
    if (!/\.ya?ml$/.test(file)) continue;
    const source = await readFile(resolve(directory, file), 'utf8');
    for (const [index, line] of source.split('\n').entries()) {
      if (line.trimStart().startsWith('#')) continue;
      for (const match of line.matchAll(/\bpnpm\s+(?:run\s+)?([a-z][\w:-]*)/g)) {
        const name = match[1];
        assert.ok(
          builtins.has(name) || Object.hasOwn(manifest.scripts, name),
          `${file}:${index + 1}: unresolved pnpm ${name}`,
        );
      }
    }
  }
});

const command = (name, args) =>
  spawnSync('pnpm', ['--silent', 'run', name, ...args], {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: 15000,
  });

test('the release entry forwards its subcommand and metadata arguments', () => {
  const sha = 'a'.repeat(40);
  const result = command('release', [
    'metadata',
    '--artifact',
    'product-version.json',
    '--target',
    'source-metadata',
    '--source-sha',
    sha,
  ]);
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  const metadata = JSON.parse(result.stdout);
  assert.equal(metadata.artifact, 'product-version.json');
  assert.equal(metadata.target, 'source-metadata');
  assert.equal(metadata.sourceSha, sha);
  assert.ok(metadata.size > 0);
  assert.match(metadata.sha256, /^[a-f0-9]{64}$/);
});

test('the package entry rejects a non-product target before building or installing', () => {
  const result = command('package', ['--target', 'harness']);
  assert.equal(result.status, 1, result.error?.message);
  assert.match(result.stderr, /package needs a product target/);
});
