import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { extname, relative, resolve, sep } from 'node:path';
import { root } from '../src/process.mjs';

const sourceExtensions = new Set(['.ts', '.tsx']);
const javascriptExtensions = new Set(['.js', '.jsx', '.mjs', '.cjs']);

async function sourceModule(path) {
  const extension = extname(path);
  const withoutExtension = javascriptExtensions.has(extension)
    ? path.slice(0, -extension.length)
    : path;
  const candidates = sourceExtensions.has(extension)
    ? [path]
    : extension === '' || javascriptExtensions.has(extension)
      ? [
          path,
          `${withoutExtension}.ts`,
          `${withoutExtension}.tsx`,
          resolve(withoutExtension, 'index.ts'),
          resolve(withoutExtension, 'index.tsx'),
        ]
      : [];
  for (const candidate of candidates) {
    try {
      const info = await stat(candidate);
      if (info.isFile() && sourceExtensions.has(extname(candidate))) return candidate;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return undefined;
}

function moduleSpecifiers(text) {
  const specifiers = new Set();
  for (const pattern of [
    /\b(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\sfrom\s*)?["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  ]) {
    for (const match of text.matchAll(pattern)) specifiers.add(match[1]);
  }
  return specifiers;
}

function conditionalExport(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    for (const item of value) {
      const target = conditionalExport(item);
      if (target) return target;
    }
    return undefined;
  }
  if (!value || typeof value !== 'object') return undefined;
  for (const key of ['import', 'node', 'types', 'default']) {
    const target = conditionalExport(value[key]);
    if (target) return target;
  }
  return undefined;
}

function exportTarget(exportsField, subpath) {
  if (typeof exportsField === 'string' || Array.isArray(exportsField))
    return subpath === '.' ? conditionalExport(exportsField) : undefined;
  if (!exportsField || typeof exportsField !== 'object') return undefined;
  if (Object.hasOwn(exportsField, subpath)) return conditionalExport(exportsField[subpath]);
  if (subpath === '.' && !Object.keys(exportsField).some((key) => key.startsWith('.')))
    return conditionalExport(exportsField);
  for (const [key, value] of Object.entries(exportsField)) {
    if (!key.endsWith('*')) continue;
    const prefix = key.slice(0, -1);
    if (!subpath.startsWith(prefix)) continue;
    const target = conditionalExport(value);
    if (target) return target.replaceAll('*', subpath.slice(prefix.length));
  }
  return undefined;
}

function workspaceImport(specifier) {
  const parts = specifier.split('/');
  const name = parts.slice(0, 2).join('/');
  return { name, subpath: parts.length === 2 ? '.' : `./${parts.slice(2).join('/')}` };
}

async function workspacePackages() {
  const packages = new Map();
  for (const entry of await readdir(resolve(root, 'packages'), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const directory = resolve(root, 'packages', entry.name);
    const manifest = JSON.parse(await readFile(resolve(directory, 'package.json'), 'utf8'));
    packages.set(manifest.name, { directory, exports: manifest.exports });
  }
  return packages;
}

async function packageModule(packages, specifier) {
  const { name, subpath } = workspaceImport(specifier);
  const packageInfo = packages.get(name);
  if (!packageInfo) throw new Error(`Unknown workspace package import ${specifier}`);
  const target = exportTarget(packageInfo.exports, subpath);
  if (!target?.startsWith('./'))
    throw new Error(`Workspace package export missing for ${specifier}`);
  const path = resolve(packageInfo.directory, target);
  const packagePrefix = `${packageInfo.directory}${sep}`;
  if (!path.startsWith(packagePrefix))
    throw new Error(`Workspace package export escapes ${specifier}`);
  const source = await sourceModule(path);
  if (!source) throw new Error(`Workspace package export is not source ${specifier}: ${target}`);
  return source;
}

async function graph(entries, packages) {
  const files = new Set();
  const external = new Set();
  const visit = async (file) => {
    const path = resolve(file);
    if (files.has(path)) return;
    files.add(path);
    const text = await readFile(path, 'utf8');
    for (const specifier of moduleSpecifiers(text)) {
      if (specifier.startsWith('.')) {
        const source = await sourceModule(resolve(path, '..', specifier));
        if (source) {
          await visit(source);
        } else if (!extname(specifier)) {
          throw new Error(
            `Unresolved relative source import ${relative(root, path)}: ${specifier}`,
          );
        }
      } else if (specifier.startsWith('@hongguo/')) {
        await visit(await packageModule(packages, specifier));
      } else {
        external.add(specifier);
      }
    }
  };
  for (const entry of entries) await visit(entry);
  return { files, external };
}

function under(path, directory) {
  return path.startsWith(`${directory}${sep}`);
}

function assertNoFilesUnder(result, directory, message) {
  const found = [...result.files].filter((path) => under(path, directory));
  assert.deepEqual(
    found,
    [],
    `${message}: ${found.map((path) => relative(root, path)).join(', ')}`,
  );
}

function assertReachable(result, path, message) {
  assert.ok(result.files.has(path), `${message}: ${relative(root, path)}`);
}

test('production app entries keep target graphs isolated and reach every target wrapper', async () => {
  const packages = await workspacePackages();
  const desktopEntry = resolve(root, 'apps/desktop/App.tsx');
  const tvEntry = resolve(root, 'apps/tv/App.tsx');
  const desktop = await graph([desktopEntry], packages);
  const tv = await graph([tvEntry], packages);
  const appSource = resolve(root, 'packages/app/src');
  const desktopSource = resolve(appSource, 'desktop');
  const tvSource = resolve(appSource, 'tv');
  const tvFixture = await graph([resolve(root, 'apps/tv/HttpFixture.tsx')], packages);

  assertNoFilesUnder(desktop, tvSource, 'desktop must not reach the TV composition');
  assertNoFilesUnder(tv, desktopSource, 'TV must not reach the desktop composition');
  for (const packageInfo of packages.values())
    assertNoFilesUnder(
      desktop,
      resolve(packageInfo.directory, 'test'),
      'desktop must not reach tests',
    );
  for (const packageInfo of packages.values())
    assertNoFilesUnder(tv, resolve(packageInfo.directory, 'test'), 'TV must not reach tests');

  assert.equal(desktop.external.has('hongguo-tv/native'), false);
  assert.equal(tv.external.has('hongguo-desktop/native'), false);
  assert.equal(tv.external.has('nsh/desktop'), false);
  assert.equal(desktop.external.has('nsh/mobile'), false);

  for (const [result, target] of [
    [desktop, 'desktop'],
    [tv, 'tv'],
  ]) {
    assertReachable(
      result,
      resolve(root, 'apps', target, 'updates.ts'),
      `${target} production entry keeps its update adapter`,
    );
    assertReachable(
      result,
      resolve(appSource, target, 'navigation.ts'),
      `${target} production entry keeps its target policy`,
    );
  }
  assertReachable(
    tvFixture,
    resolve(root, 'apps/tv/focus.ts'),
    'TV HTTP fixture keeps focus adapter',
  );
  assertNoFilesUnder(
    tvFixture,
    desktopSource,
    'TV HTTP fixture must not reach desktop composition',
  );

  for (const target of ['desktop', 'tv']) {
    const result = target === 'desktop' ? desktop : tv;
    for (const wrapper of [
      'Detail',
      'Actor',
      'Player',
      'Account',
      'Settings',
      'account/LoginDialog',
      'settings/content',
      'settings/appearance',
      'settings/playback',
      'settings/updates',
      'settings/diagnostics',
    ])
      assertReachable(
        result,
        resolve(appSource, target, `${wrapper}.tsx`),
        `${target} must reach its ${wrapper} wrapper`,
      );
    for (const retired of [
      'pages/Account.tsx',
      'pages/SettingsPage.tsx',
      'pages/Actor.tsx',
      'pages/PosterPage.tsx',
      'pages/Detail.tsx',
      'PosterCollection.tsx',
      'shell/PageScroll.tsx',
      'pages/account/login-dialog.tsx',
      'pages/settings/appearance.tsx',
      'pages/settings/playback.tsx',
      'pages/settings/updates.tsx',
      'pages/settings/diagnostics.tsx',
    ])
      assert.equal(
        result.files.has(resolve(appSource, retired)),
        false,
        `${target}: retired ${retired}`,
      );
    for (const shared of ['pages/account/page-state.ts', 'account-state.ts', 'settings.ts'])
      assertReachable(result, resolve(appSource, shared), `${target} keeps its shared state owner`);
  }

  const publicApi = await graph([await packageModule(packages, '@hongguo/app')], packages);
  assertNoFilesUnder(publicApi, desktopSource, 'the root app API must not reach desktop pages');
  assertNoFilesUnder(publicApi, tvSource, 'the root app API must not reach TV pages');
});
