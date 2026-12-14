import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const data = JSON.parse(
  await readFile(new URL('../src/data/releases.json', import.meta.url), 'utf8'),
);
const assets = [...data.desktop.assets, ...data.tv.assets];

test('release assets use the signed repository origin and valid hashes', () => {
  assert.match(data.desktop.version, /^\d+\.\d+\.\d+$/);
  assert.equal(data.desktop.version, data.tv.version);
  assert.ok(assets.length >= 4);
  for (const asset of assets) {
    assert.match(asset.url, /^https:\/\/github\.com\/bijinfeng\/hongguo-tv\/releases\/download\//);
    assert.match(asset.sha256, /^[0-9a-f]{64}$/);
    assert.ok(Number.isSafeInteger(asset.size) && asset.size > 0);
  }
});

test('all supported platforms are present', () => {
  const platforms = new Set(assets.map((asset) => asset.platform));
  for (const platform of ['macos-aarch64', 'windows-x86_64', 'linux-x86_64', 'android-arm64']) {
    assert.ok(platforms.has(platform), platform);
  }
});

test('a published Windows installer carries its own verifiable asset', () => {
  for (const asset of data.desktop.assets.filter(
    (entry) => entry.platform === 'windows-x86_64-installer',
  )) {
    assert.match(asset.url, new RegExp(`/v${data.desktop.version}/`));
    assert.match(
      asset.url,
      new RegExp(`hongguo-desktop-${data.desktop.version}-windows-x86_64-setup\\.exe$`),
    );
  }
});
