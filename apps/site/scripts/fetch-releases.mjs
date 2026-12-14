import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const repository = 'bijinfeng/hongguo-tv';
const root = resolve(import.meta.dirname, '..');
const latest = `https://github.com/${repository}/releases/latest/download/latest.json`;
const tvLatest = `https://github.com/${repository}/releases/latest/download/tv-latest.json`;
const desktopRecord = `https://github.com/${repository}/releases/latest/download/desktop-release.json`;
const assetPrefix = `https://github.com/${repository}/releases/download/`;

function fail(message) {
  throw new Error(message);
}

function isSha256(value) {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

function isVersion(value) {
  return typeof value === 'string' && /^\d+\.\d+\.\d+$/.test(value);
}

function validateAsset(platform, asset) {
  if (!asset || typeof asset !== 'object') fail(`missing asset ${platform}`);
  if (typeof asset.url !== 'string' || !asset.url.startsWith(assetPrefix)) {
    fail(`asset ${platform} is not a ${repository} release URL`);
  }
  if (!isSha256(asset.sha256)) fail(`asset ${platform} has an invalid SHA256`);
  if (!Number.isSafeInteger(asset.size) || asset.size <= 0)
    fail(`asset ${platform} has an invalid size`);
  return { platform, url: asset.url, sha256: asset.sha256, size: asset.size };
}

function validateDesktop(payload) {
  if (payload?.id !== 'dev.hongguo.desktop') fail('desktop manifest has a foreign application id');
  if (!isVersion(payload.version)) fail('desktop manifest has an invalid version');
  const allowed = new Set(['macos-aarch64', 'macos-x86_64', 'windows-x86_64', 'linux-x86_64']);
  const assets = Object.entries(payload.platforms ?? {}).map(([platform, asset]) => {
    if (!allowed.has(platform)) fail(`unexpected desktop platform ${platform}`);
    return validateAsset(platform, asset);
  });
  if (assets.length === 0) fail('desktop manifest has no assets');
  return { version: payload.version, assets };
}

function desktopInstaller(record, version) {
  if (record?.schemaVersion !== 1 || record.sourceRepository !== repository) return null;
  if (record.version !== version || record.channel !== 'stable') return null;
  const name = `hongguo-desktop-${version}-windows-x86_64-setup.exe`;
  const asset = record.artifacts?.find(
    (entry) => entry.target === 'desktop-windows-x64-installer' && entry.artifact === name,
  );
  if (!asset || asset.kind !== 'installer') return null;
  if (asset.url !== `${assetPrefix}v${version}/${name}`) {
    fail('Windows installer points at a different release asset');
  }
  return validateAsset('windows-x86_64-installer', asset);
}

function validateTv(payload) {
  if (payload?.id !== 'dev.hongguo.tv') fail('tv manifest has a foreign application id');
  if (payload.channel !== 'stable') fail('tv manifest is not stable');
  if (!isVersion(payload.version)) fail('tv manifest has an invalid version');
  const android = payload.platforms?.android;
  if (android?.packageName !== 'dev.hongguo.tv') fail('tv package name mismatch');
  if (android.minSdk !== 26) fail('tv minSdk mismatch');
  if (!Array.isArray(android.abis) || !android.abis.includes('arm64-v8a')) fail('tv abi mismatch');
  if (!Number.isSafeInteger(android.versionCode) || android.versionCode <= 0)
    fail('tv versionCode invalid');
  return { version: payload.version, assets: [validateAsset('android-arm64', android)] };
}

const response = await fetch(latest, {
  headers: { accept: 'application/json', 'user-agent': 'hongguo-site-build' },
});
if (!response.ok) fail(`desktop manifest HTTP ${response.status}`);
const desktopPayload = await response.json();
const tvResponse = await fetch(tvLatest, {
  headers: { accept: 'application/json', 'user-agent': 'hongguo-site-build' },
});
if (!tvResponse.ok) fail(`tv manifest HTTP ${tvResponse.status}`);
const tvPayload = await tvResponse.json();
const desktop = validateDesktop(desktopPayload);
const desktopRecordResponse = await fetch(desktopRecord, {
  headers: { accept: 'application/json', 'user-agent': 'hongguo-site-build' },
});
if (desktopRecordResponse.ok) {
  const installer = desktopInstaller(await desktopRecordResponse.json(), desktop.version);
  if (installer && !desktop.assets.some((asset) => asset.platform === installer.platform)) {
    const index = desktop.assets.findIndex((asset) => asset.platform === 'windows-x86_64');
    desktop.assets.splice(index < 0 ? desktop.assets.length : index + 1, 0, installer);
  }
}
const tv = validateTv(tvPayload);
if (desktop.version !== tv.version) fail('desktop and tv versions differ');
let publishedAt = null;
try {
  const previous = JSON.parse(await readFile(resolve(root, 'src/data/releases.json'), 'utf8'));
  if (previous?.desktop?.version === desktop.version)
    publishedAt = previous.desktop.publishedAt ?? null;
} catch {}
if (!publishedAt) {
  try {
    const release = await fetch(`https://api.github.com/repos/${repository}/releases/latest`, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'hongguo-site-build' },
    });
    if (release.ok) {
      const payload = await release.json();
      if (payload.tag_name === `v${desktop.version}`) publishedAt = payload.published_at ?? null;
    }
  } catch {}
}
const output = {
  fetchedAt: new Date().toISOString(),
  desktop: { ...desktop, publishedAt },
  tv: { ...tv, publishedAt },
};
const target = resolve(root, 'src/data/releases.json');
await writeFile(target, `${JSON.stringify(output, null, 2)}\n`);
await writeFile(resolve(root, 'public/api/releases.json'), `${JSON.stringify(output, null, 2)}\n`);
console.log(`validated ${desktop.version}: ${desktop.assets.length + tv.assets.length} assets`);
