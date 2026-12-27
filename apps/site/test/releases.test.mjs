import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { validateMobile } from '../scripts/release-validation.mjs';

const data = JSON.parse(
  await readFile(new URL('../src/data/releases.json', import.meta.url), 'utf8'),
);
const assets = [...data.desktop.assets, ...data.tv.assets, ...(data.mobile?.assets ?? [])];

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

test('a published mobile manifest becomes its own validated phone asset', () => {
  const payload = {
    schemaVersion: 1,
    channel: 'stable',
    id: 'dev.hongguo.mobile',
    version: '1.2.3',
    platforms: {
      android: {
        url: 'https://github.com/bijinfeng/hongguo-tv/releases/download/v1.2.3/hongguo-mobile-1.2.3-android-arm64.apk',
        sha256: 'a'.repeat(64),
        size: 12000000,
        versionCode: 9,
        packageName: 'dev.hongguo.mobile',
        minSdk: 26,
        abis: ['arm64-v8a'],
      },
    },
  };
  assert.deepEqual(validateMobile(payload), {
    version: '1.2.3',
    assets: [{
      platform: 'android-phone-arm64',
      url: payload.platforms.android.url,
      sha256: payload.platforms.android.sha256,
      size: payload.platforms.android.size,
    }],
  });
  for (const mutate of [
    (value) => { value.id = 'dev.hongguo.tv'; },
    (value) => { value.platforms.android.packageName = 'dev.hongguo.tv'; },
    (value) => { value.platforms.android.abis = ['arm64-v8a', 'armeabi-v7a']; },
    (value) => { value.platforms.android.minSdk = 27; },
    (value) => { value.platforms.android.url = value.platforms.android.url.replace('hongguo-mobile', 'hongguo-tv'); },
  ]) {
    const broken = structuredClone(payload);
    mutate(broken);
    assert.throws(() => validateMobile(broken));
  }
  if (data.mobile) {
    for (const asset of data.mobile.assets) {
      assert.equal(asset.platform, 'android-phone-arm64');
      assert.match(asset.url, /hongguo-mobile-\d+\.\d+\.\d+-android-arm64\.apk$/);
    }
  }
});
