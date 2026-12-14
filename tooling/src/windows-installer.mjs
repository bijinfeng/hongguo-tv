import { copyFile, mkdir, readFile, readdir, stat } from 'node:fs/promises';
import { basename, delimiter, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readProductVersion, sha256File } from './release.mjs';
import { root } from './process.mjs';

const setupSuffix = '-setup.exe';

export async function requireInnoSetup(env = process.env) {
  const environment = Object.fromEntries(
    Object.entries(env).map(([key, value]) => [key.toUpperCase(), value]),
  );
  const candidates = (environment.PATH || '')
    .split(delimiter)
    .filter(Boolean)
    .flatMap((directory) => ['ISCC.exe', 'iscc.exe', 'iscc'].map((name) => join(directory, name)));
  for (const variable of ['PROGRAMFILES(X86)', 'PROGRAMFILES', 'LOCALAPPDATA']) {
    const directory = environment[variable];
    if (directory) {
      candidates.push(join(directory, 'Inno Setup 6', 'ISCC.exe'));
      candidates.push(join(directory, 'Programs', 'Inno Setup 6', 'ISCC.exe'));
    }
  }
  for (const candidate of candidates) {
    try {
      if ((await stat(candidate)).isFile()) return candidate;
    } catch {}
  }
  throw new Error(
    'Windows packaging requires Inno Setup: winget install --id JRSoftware.InnoSetup --exact --version 6.7.3. ' +
      'For a custom installation, add its ISCC.exe directory to PATH.',
  );
}

export async function findWindowsInstaller(outDir) {
  const entries = await readdir(resolve(outDir), { withFileTypes: true });
  const setups = entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(setupSuffix))
    .map((entry) => entry.name);
  if (setups.length === 0) {
    throw new Error(
      `NSH did not build a Windows installer in ${outDir}. ` +
        'Install Inno Setup 6.7.3 and package again.',
    );
  }
  if (setups.length > 1) {
    throw new Error(`Expected one Windows installer in ${outDir}, found: ${setups.join(', ')}`);
  }
  const name = setups[0];
  const stem = name.slice(0, -setupSuffix.length);
  return {
    setup: join(resolve(outDir), name),
    script: join(resolve(outDir), `${stem}.iss`),
  };
}

export async function verifyWindowsInstaller({ setup, script, appId, version }) {
  const file = resolve(setup);
  if (!basename(file).toLowerCase().endsWith(setupSuffix))
    throw new Error(`Windows installer must end with ${setupSuffix}: ${file}`);
  let info;
  try {
    info = await stat(file);
  } catch {
    throw new Error(`Missing Windows installer: ${file}`);
  }
  if (!info.isFile() || info.size === 0) throw new Error(`Windows installer is empty: ${file}`);

  if (script !== undefined && script !== null) {
    let text;
    try {
      text = await readFile(script, 'utf8');
    } catch {
      throw new Error(`Missing Inno Setup script: ${script}`);
    }
    const lines = text.split(/\r?\n/).map((line) => line.trim());
    const outputName = basename(file).slice(0, -'.exe'.length);
    if (!lines.includes(`OutputBaseFilename=${outputName}`))
      throw new Error(`Inno Setup script does not produce ${basename(file)}`);
    if (appId && !lines.includes(`AppId=${appId}`))
      throw new Error(`Windows installer script does not install ${appId}`);
    if (version && !lines.includes(`AppVersion=${version}`))
      throw new Error(`Windows installer script does not carry version ${version}`);
  }

  return { setup: file, size: info.size, sha256: await sha256File(file) };
}

export async function stageWindowsInstaller({ outDir, destination, appId, version }) {
  const { setup, script } = await findWindowsInstaller(outDir);
  const source = await verifyWindowsInstaller({ setup, script, appId, version });
  await mkdir(dirname(resolve(destination)), { recursive: true });
  await copyFile(source.setup, destination);
  const staged = await verifyWindowsInstaller({ setup: destination });
  if (source.sha256 !== staged.sha256) throw new Error('Staged Windows installer hash mismatch');
  return { ...source, destination: resolve(destination), size: staged.size, sha256: staged.sha256 };
}

function parseArgs(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (!arg.startsWith('--')) throw new Error(`Unexpected argument: ${arg}`);
    const [key, inline] = arg.slice(2).split('=', 2);
    const value = inline ?? args[++index];
    if (!value || value.startsWith('--')) throw new Error(`Missing value for --${key}`);
    options[key] = value;
  }
  return options;
}

async function main(args) {
  const options = parseArgs(args);
  if (!options.out || !options.destination)
    throw new Error('Expected --out DIR and --destination FILE');
  const entry = JSON.parse(
    await readFile(resolve(root, options.entry || 'apps/desktop/nsh.json'), 'utf8'),
  );
  const product = await readProductVersion(
    options['version-file'] ? resolve(root, options['version-file']) : undefined,
  );
  const result = await stageWindowsInstaller({
    outDir: resolve(root, options.out),
    destination: resolve(root, options.destination),
    appId: entry.id,
    version: product.version,
  });
  console.log(JSON.stringify({ ok: true, ...result }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
