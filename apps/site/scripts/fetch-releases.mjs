import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  desktopInstaller,
  fail,
  repository,
  validateDesktop,
  validateMobile,
  validateTv,
} from './release-validation.mjs';

const root = resolve(import.meta.dirname, '..');
const latest = `https://github.com/${repository}/releases/latest/download/latest.json`;
const tvLatest = `https://github.com/${repository}/releases/latest/download/tv-latest.json`;
const mobileLatest = `https://github.com/${repository}/releases/latest/download/mobile-latest.json`;
const desktopRecord = `https://github.com/${repository}/releases/latest/download/desktop-release.json`;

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
let mobile = null;
const mobileResponse = await fetch(mobileLatest, {
  headers: { accept: 'application/json', 'user-agent': 'hongguo-site-build' },
});
if (mobileResponse.status !== 404) {
  if (!mobileResponse.ok) fail(`mobile manifest HTTP ${mobileResponse.status}`);
  mobile = validateMobile(await mobileResponse.json());
  if (desktop.version !== mobile.version) fail('desktop and mobile versions differ');
}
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
  ...(mobile ? { mobile: { ...mobile, publishedAt } } : {}),
};
const target = resolve(root, 'src/data/releases.json');
await writeFile(target, `${JSON.stringify(output, null, 2)}\n`);
await writeFile(resolve(root, 'public/api/releases.json'), `${JSON.stringify(output, null, 2)}\n`);
console.log(
  `validated ${desktop.version}: ${desktop.assets.length + tv.assets.length + (mobile?.assets.length ?? 0)} assets`,
);
