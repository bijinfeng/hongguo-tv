import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const output = fileURLToPath(new URL('../../dist/', import.meta.url));

async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const paths = await Promise.all(entries.map(async (entry) => {
    const entryPath = join(directory, entry.name);
    return entry.isDirectory() ? files(entryPath) : [entryPath];
  }));
  return paths.flat();
}

test('production pages use the text wordmark without shipping the pending icon', async () => {
  const builtFiles = await files(output);
  assert.equal(
    builtFiles.some((file) => /(^|\/)app-icon[^/]*\.(png|jpe?g|webp|avif|svg|ico)$/.test(file)),
    false,
  );
  for (const file of builtFiles.filter((name) => /\.(html|css|js)$/.test(name))) {
    const text = await readFile(file, 'utf8');
    assert.doesNotMatch(text, /app-icon|brand-icon|footer-icon/, file);
  }
  const pages = builtFiles.filter((file) => file.endsWith('.html'));
  assert.ok(pages.length >= 3);
  for (const page of pages) {
    const html = await readFile(page, 'utf8');
    assert.match(html, /aria-label="红果首页"/, page);
    assert.match(html, /class="brand-word">红果<\/span>/, page);
    assert.match(html, /<strong>红果<\/strong>/, page);
    assert.match(html, /data-nav="download"/, page);
    assert.match(html, /rel="icon" href="data:,"/, page);
  }
});
