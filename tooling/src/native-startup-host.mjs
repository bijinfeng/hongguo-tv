import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { nsh, executable, root, run, rustEnvironment } from './process.mjs';
import {
  fontScaleRestoreArgs,
  packageTvHost,
  tvAbi,
  tvApiLevel,
  tvEmulator,
  tvHostEnvironment,
} from './tv-host.mjs';

async function nativeStartupHost() {
  const env = tvHostEnvironment();
  const adb = resolve(env.ANDROID_HOME, 'platform-tools/adb');
  const { device } = tvEmulator({ adb, message: 'Start exactly one Android TV emulator.' });
  const previous = device(['shell', 'settings', 'get', 'system', 'font_scale']);
  const app = resolve(root, 'apps/tv');
  const artifacts = resolve(root, 'artifacts/playback/native-startup-android');
  await mkdir(artifacts, { recursive: true });
  const errors = [];
  try {
    for (const scale of ['1.0', '1.3']) {
      device(['shell', 'settings', 'put', 'system', 'font_scale', scale]);
      const file = resolve(app, '.nsh/NativeStartupHost.test.tsx');
      await writeFile(
        file,
        `import { expect, open, test } from 'nsh/test';
test('native startup notice and retry on Android (font ${scale})', async () => {
  const loading = await open('../NativeStartupPreview.tsx', { host: { params: { scenario: 'late', target: 'tv', presentation: true } }, colorScheme: 'light', network: {} });
  await loading.waitFor('正在打开…');
  await loading.screenshot(${JSON.stringify(`${artifacts}/loading-light-${scale}.png`)});
  await loading.setColorScheme('dark');
  await loading.screenshot(${JSON.stringify(`${artifacts}/loading-dark-${scale}.png`)});
  loading.dispose();
  const app = await open('../NativeStartupPreview.tsx', { host: { params: { scenario: 'failure', target: 'tv', presentation: true } }, colorScheme: 'light', network: {} });
  await app.waitFor('加载失败：记录暂时无法读写，请检查可用空间和访问权限后重试');
  await app.screenshot(${JSON.stringify(`${artifacts}/failure-light-${scale}.png`)});
  await app.setColorScheme('dark');
  await app.screenshot(${JSON.stringify(`${artifacts}/failure-dark-${scale}.png`)});
  await app.press('重试');
  await app.waitFor('id:app-tv');
  expect(app.requests().some((r) => r.url.includes('/api/v1'))).toBe(false);
  await app.screenshot(${JSON.stringify(`${artifacts}/ready-dark-${scale}.png`)});
  app.dispose();
});\n`,
      );
      await run(executable('nsh'), ['test', file, '--target', 'android'], {
        cwd: app,
        env: rustEnvironment({ ...env, CARGO_PROFILE_DEV_STRIP: 'debuginfo' }),
      });
    }
  } catch (error) {
    errors.push(error);
  }
  try {
    device(fontScaleRestoreArgs(previous));
  } catch (error) {
    errors.push(error);
  }
  if (errors.length) throw new AggregateError(errors, 'Native startup host acceptance failed');
}

async function nativeStartupRemote() {
  const env = tvHostEnvironment();
  const adb = resolve(env.ANDROID_HOME, 'platform-tools/adb');
  const { serial, device } = tvEmulator({ adb, message: 'Start one TV emulator' });
  assert.equal(device(['shell', 'getprop', 'ro.build.version.sdk']), tvApiLevel());
  assert.equal(device(['reverse', '--list']), '', 'Remove computer reverse rules before this test');
  const previousNight = device(['shell', 'cmd', 'uimode', 'night']).match(/Night mode: (\S+)/)?.[1];
  assert(previousNight);
  const previousScale = device(['shell', 'settings', 'get', 'system', 'font_scale']);
  const artifacts = resolve(root, 'artifacts/playback/native-startup-remote');
  await mkdir(artifacts, { recursive: true });
  const entry = 'NativeStartupRemote.generated.tsx';
  await writeFile(
    resolve(root, 'apps/tv', entry),
    `
import { mount } from 'nsh';
import { NativeApp } from '@hongguo/app/tv';
import logoMark from './assets/hongguo-logo.png';
let attempts = 0;
mount(() => <NativeApp logoMark={logoMark} runtime={{ mode: 'native' }} openCore={async () => {
  if (++attempts === 1) throw new Error(JSON.stringify({ body: { code: 'LIBRARY_STORAGE_UNAVAILABLE', error: '观看记录暂时无法读取，请重试' } }));
  return {
    origin: () => 'http://127.0.0.1:18765', close() {}, dispose() {},
    start(path: string) { return {
      result: async () => JSON.stringify({ status: path === '/api/v1/account' ? 501 : 200, body: path === '/api/v1/account' ? { ok: false, code: 'CORE_NOT_IMPLEMENTED', error: '此功能尚未开放' } : { ok: true, data: { entries: [], favorites: [], owner_id: '' } } }),
      accept() {}, cancel() {}, dispose() {},
    }; },
  };
}} />);
`,
    { flag: 'wx' },
  );
  const xmlPath = '/data/local/tmp/hongguo-native-startup.xml';
  const pngPath = '/data/local/tmp/hongguo-native-startup.png';
  const snapshot = () => {
    device(['shell', 'uiautomator', 'dump', xmlPath]);
    return device(['shell', 'cat', xmlPath]);
  };
  async function waitFor(text) {
    const deadline = Date.now() + 15000;
    let xml;
    do {
      xml = snapshot();
      if (xml.includes(text)) return xml;
      await new Promise((resolve) => setTimeout(resolve, 200));
    } while (Date.now() < deadline);
    throw new Error(`Startup did not show ${text}`);
  }
  async function capture(name, xml) {
    await writeFile(resolve(artifacts, `${name}.xml`), xml);
    device(['shell', 'screencap', '-p', pngPath]);
    await run(adb, ['-s', serial, 'pull', pngPath, resolve(artifacts, `${name}.png`)]);
  }
  const errors = [];
  try {
    await rm(resolve(root, 'apps/tv/.nsh/out'), { recursive: true, force: true });
    await nsh('build', 'tv', [entry]);
    await nsh('package', 'tv', [entry, '--target', 'android', '--abi', tvAbi()]);
    await packageTvHost();
    await run(adb, ['-s', serial, 'install', '-r', resolve(root, 'apps/tv/.nsh/out/红果.apk')]);
    for (const [name, night, scale] of [
      ['light', 'no', '1.0'],
      ['dark', 'yes', '1.0'],
      ['large-text', 'yes', '1.3'],
    ]) {
      device(['shell', 'cmd', 'uimode', 'night', night]);
      device(['shell', 'settings', 'put', 'system', 'font_scale', scale]);
      device(['shell', 'am', 'force-stop', 'dev.hongguo.tv']);
      device(['shell', 'am', 'start', '-n', 'dev.hongguo.tv/.MainActivity']);
      await waitFor('加载失败：记录暂时无法读写，请检查可用空间和访问权限后重试');
      device(['shell', 'input', 'keyevent', '20']);
      const failed = snapshot();
      assert(
        (failed.match(/<node\b[^>]*>/g) || []).some(
          (tag) => tag.includes('focused="true"') && /(?:text|content-desc)="重试"/.test(tag),
        ),
        `${name}: retry focus`,
      );
      await capture(`retry-${name}`, failed);
      device(['shell', 'input', 'keyevent', '23']);
      const ready = await waitFor('去找剧');
      await capture(`ready-${name}`, ready);
      console.log(`PASS ${name}: failed open, visible remote focus, DPAD retry into shared App`);
    }
    console.log('Native startup TV remote: 3 appearance/font cases passed (synthetic core)');
  } catch (error) {
    errors.push(error);
  } finally {
    for (const restore of [
      () => device(['shell', 'am', 'force-stop', 'dev.hongguo.tv']),
      () => device(['shell', 'cmd', 'uimode', 'night', previousNight]),
      () => device(fontScaleRestoreArgs(previousScale)),
      () => device(['shell', 'rm', '-f', xmlPath, pngPath]),
      () => rm(resolve(root, 'apps/tv', entry)),
    ]) {
      try {
        await restore();
      } catch (error) {
        errors.push(error);
      }
    }
  }
  if (errors.length) throw new AggregateError(errors, 'TV startup remote acceptance failed');
}

if (import.meta.main) {
  const mode = process.argv[2] ?? 'host';
  if (mode === 'host') await nativeStartupHost();
  else if (mode === 'remote') await nativeStartupRemote();
  else throw new Error('Expected native-startup-host.mjs [host|remote]');
}
