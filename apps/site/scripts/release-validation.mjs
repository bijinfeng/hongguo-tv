export const repository = 'bijinfeng/hongguo-tv';
export const assetPrefix = `https://github.com/${repository}/releases/download/`;

export function fail(message) {
  throw new Error(message);
}

export function isSha256(value) {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

export function isVersion(value) {
  return typeof value === 'string' && /^\d+\.\d+\.\d+$/.test(value);
}

export function validateAsset(platform, asset) {
  if (!asset || typeof asset !== 'object') fail(`missing asset ${platform}`);
  if (typeof asset.url !== 'string' || !asset.url.startsWith(assetPrefix)) {
    fail(`asset ${platform} is not a ${repository} release URL`);
  }
  if (!isSha256(asset.sha256)) fail(`asset ${platform} has an invalid SHA256`);
  if (!Number.isSafeInteger(asset.size) || asset.size <= 0)
    fail(`asset ${platform} has an invalid size`);
  return { platform, url: asset.url, sha256: asset.sha256, size: asset.size };
}

export function validateDesktop(payload) {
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

export function desktopInstaller(record, version) {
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

export function validateTv(payload) {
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

export function validateMobile(payload) {
  if (payload?.id !== 'dev.hongguo.mobile') fail('mobile manifest has a foreign application id');
  if (payload.channel !== 'stable') fail('mobile manifest is not stable');
  if (!isVersion(payload.version)) fail('mobile manifest has an invalid version');
  const android = payload.platforms?.android;
  if (android?.packageName !== 'dev.hongguo.mobile') fail('mobile package name mismatch');
  if (android.minSdk !== 26) fail('mobile minSdk mismatch');
  if (
    !Array.isArray(android.abis) || android.abis.length !== 1 || android.abis[0] !== 'arm64-v8a'
  ) {
    fail('mobile abi mismatch');
  }
  if (!Number.isSafeInteger(android.versionCode) || android.versionCode <= 0)
    fail('mobile versionCode invalid');
  const expected =
    `${assetPrefix}v${payload.version}/hongguo-mobile-${payload.version}-android-arm64.apk`;
  if (android.url !== expected) fail('mobile asset URL mismatch');
  return {
    version: payload.version,
    assets: [validateAsset('android-phone-arm64', android)],
  };
}
