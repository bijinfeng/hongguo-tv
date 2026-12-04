import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const forbidden = ["from 'nsh'", 'from "nsh"', "from '@hongguo/", 'from "@hongguo/', 'crates/'];

async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const out = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) out.push(...(await files(path)));
    else if (/\.(astro|ts|tsx)$/.test(entry.name)) out.push(path);
  }
  return out;
}

test('site source does not import the NSH client packages or Rust artifacts', async () => {
  for (const file of await files(root)) {
    const text = await readFile(file, 'utf8');
    for (const needle of forbidden) {
      assert.equal(text.includes(needle), false, `${file} imports ${needle}`);
    }
  }
});
