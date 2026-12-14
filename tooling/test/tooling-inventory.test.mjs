import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { root } from '../src/process.mjs';

const readme = async () => readFile(resolve(root, 'tooling/README.md'), 'utf8');
const entries = async () =>
  (await readdir(resolve(root, 'tooling/src'))).filter((name) => name.endsWith('.mjs')).sort();

test('the tooling inventory names every Node entry and no stale entry', async () => {
  const text = await readme();
  const files = await entries();
  const mentioned = new Set([
    ...[...text.matchAll(/`([a-z][\w-]*\.mjs)`/g)].map((match) => match[1]),
    ...[...text.matchAll(/tooling\/src\/([a-z][\w-]*\.mjs)/g)].map((match) => match[1]),
  ]);
  for (const file of files)
    assert.ok(
      mentioned.has(file),
      `tooling/README.md: missing tooling/src/${file}; add its role and command before committing it`,
    );
  for (const file of mentioned)
    assert.ok(
      files.includes(file),
      `tooling/README.md: names removed tooling/src/${file}; delete the stale description`,
    );
});

test('every package.json tooling entry points at a file that exists', async () => {
  const manifest = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
  const files = new Set(await entries());
  for (const [name, command] of Object.entries(manifest.scripts)) {
    const match = /(?:^|\s)node tooling\/src\/([a-z][\w-]*\.mjs)/.exec(command);
    if (!match) continue;
    assert.ok(files.has(match[1]), `package.json#${name}: missing tooling/src/${match[1]}`);
  }
});

test('the TV host suites expose one package command', async () => {
  const manifest = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
  const commands = Object.keys(manifest.scripts).filter(
    (name) => name === 'test:tv' || name.startsWith('test:tv-'),
  );
  assert.deepEqual(commands, ['test:tv']);
  assert.equal(manifest.scripts['test:tv'], 'node tooling/src/tv-host.mjs');
});
