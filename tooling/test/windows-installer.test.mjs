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

async function fakeCompiler(dir) {
  // Stands in for `ISCC /J`: records its arguments and writes the release-named installer
  // the way the real compiler does.
  const implementation = join(dir, 'fake-iscc.mjs');
  await writeFile(
    implementation,
    [
      "import { writeFile } from 'node:fs/promises';",
      "import { join } from 'node:path';",
      'const args = process.argv.slice(2);',
      "const out = args.find((arg) => arg.startsWith('/O')).slice(2);",
      "const name = args.find((arg) => arg.startsWith('/F')).slice(2);",
      "await writeFile(join(out, `${name}.exe`), ['localized', ...args].join(' '));",
    ].join('\n'),
  );
  return { compiler: process.execPath, compilerArgs: [implementation] };
}

test('recompiles the NSH script with the languages fragment under the release name', async () => {
  const files = await fixture();
  const { compiler, compilerArgs } = await fakeCompiler(files.dir);
  const destination = join(files.dir, 'release', 'hongguo-desktop-1.2.3-windows-x86_64-setup.exe');
  const result = await stageWindowsInstaller({
    outDir: files.out,
    destination,
    appId: 'dev.hongguo.desktop',
    version: '1.2.3',
    compiler,
    compilerArgs,
  });
  assert.equal(result.destination, destination);
  const staged = await readFile(destination, 'utf8');
  assert.match(staged, /^localized /);
  assert.match(staged, /\/J.*tooling[\\/]inno[\\/]languages\.iss/);
  assert.match(staged, /红果\.iss$/);
  assert.equal(result.size, Buffer.byteLength(staged));
});

test('a missing or ambiguous NSH installer fails instead of publishing portable only', async () => {
  const files = await fixture();
  await rm(join(files.out, '红果-setup.exe'));
  await assert.rejects(findWindowsInstaller(files.out), /Inno Setup 7\.1\.1/);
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
