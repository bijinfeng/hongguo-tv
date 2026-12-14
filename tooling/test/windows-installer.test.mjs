import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import {
  findWindowsInstaller,
  requireInnoSetup,
  stageWindowsInstaller,
  verifyWindowsInstaller,
} from '../src/windows-installer.mjs';

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'hongguo-windows-installer-'));
  const out = join(dir, 'out');
  await mkdir(out);
  await writeFile(
    join(out, '红果.iss'),
    'AppId=dev.hongguo.desktop\nAppVersion=1.2.3\nAppName=红果\nOutputBaseFilename=红果-setup\n',
  );
  await writeFile(join(out, '红果-setup.exe'), 'installer fixture\n');
  return { dir, out };
}

test('stages the NSH installer under its release name without changing bytes', async () => {
  const files = await fixture();
  const destination = join(files.dir, 'release', 'hongguo-desktop-1.2.3-windows-x86_64-setup.exe');
  const result = await stageWindowsInstaller({
    outDir: files.out,
    destination,
    appId: 'dev.hongguo.desktop',
    version: '1.2.3',
  });
  assert.equal(result.setup, join(files.out, '红果-setup.exe'));
  assert.equal(result.destination, destination);
  assert.equal(await readFile(destination, 'utf8'), 'installer fixture\n');
  assert.equal(result.size, 18);
});

test('a missing or ambiguous NSH installer fails instead of publishing portable only', async () => {
  const files = await fixture();
  await rm(join(files.out, '红果-setup.exe'));
  await assert.rejects(findWindowsInstaller(files.out), /Inno Setup 6\.7\.3/);
  await writeFile(join(files.out, 'a-setup.exe'), 'a');
  await writeFile(join(files.out, 'b-setup.exe'), 'b');
  await assert.rejects(findWindowsInstaller(files.out), /Expected one Windows installer/);
});

test('installer metadata must match the product release and app identity', async () => {
  const files = await fixture();
  const { setup, script } = await findWindowsInstaller(files.out);
  await assert.rejects(
    verifyWindowsInstaller({ setup, script, appId: 'other.app', version: '1.2.3' }),
    /does not install other\.app/,
  );
  await assert.rejects(
    verifyWindowsInstaller({ setup, script, appId: 'dev.hongguo.desktop', version: '9.9.9' }),
    /does not carry version 9\.9\.9/,
  );
  await writeFile(setup, '');
  await assert.rejects(verifyWindowsInstaller({ setup }), /installer is empty/);
  await rm(setup);
  await assert.rejects(verifyWindowsInstaller({ setup }), /Missing Windows installer/);
});

test('packaging requires a compiler discoverable by NSH before building the app', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'hongguo-inno-'));
  const compilerDir = join(directory, 'Programs', 'Inno Setup 6');
  await mkdir(compilerDir, { recursive: true });
  const compiler = join(compilerDir, 'ISCC.exe');
  await writeFile(compiler, 'compiler fixture');
  assert.equal(await requireInnoSetup({ LOCALAPPDATA: directory }), compiler);
  assert.equal(
    await requireInnoSetup({ Path: [join(directory, 'missing'), compilerDir].join(delimiter) }),
    compiler,
  );
  await rm(compiler);
  await assert.rejects(requireInnoSetup({ LOCALAPPDATA: directory }), /winget install/);
});
