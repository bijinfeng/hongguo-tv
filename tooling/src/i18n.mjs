import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { root } from './process.mjs';

/** Canonical catalogs live in the shared app package and are copied to every app entry. */
export const catalogSource = resolve(root, 'packages/app/locales');
export const catalogTargets = [
  'apps/desktop/locales',
  'apps/tv/locales',
  'apps/harness/locales',
].map((path) => resolve(root, path));
const languages = ['zh', 'en'];

const posix = (path) => path.split('\\').join('/');

async function readTree(directory) {
  const files = new Map();
  const visit = async (current) => {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const path = resolve(current, entry.name);
      if (entry.isDirectory()) await visit(path);
      else if (entry.isFile()) files.set(posix(relative(directory, path)), await readFile(path));
      else throw new Error(`Unexpected non-file in locale catalog: ${path}`);
    }
  };
  await visit(directory);
  return new Map([...files.entries()].sort(([left], [right]) => left.localeCompare(right)));
}

/** Parse the strict `_version: 2` subset our catalogs use and validate key/placeholder parity. */
export function parseCatalog(files) {
  const entries = new Map();
  for (const [file, contents] of files) {
    if (!file.endsWith('.yml')) throw new Error(`Unsupported locale file: ${file}`);
    const lines = contents.toString('utf8').split(/\r?\n/);
    let index = 0;
    let version = false;
    const next = () => {
      while (index < lines.length) {
        const line = lines[index++].trim();
        if (!line || line.startsWith('#')) continue;
        return line;
      }
      return undefined;
    };
    const header = next();
    if (header !== '_version: 2')
      throw new Error(`${file}: expected \`_version: 2\` on the first line`);
    version = true;
    let key;
    let values;
    for (;;) {
      const line = next();
      if (line === undefined) {
        if (key !== undefined) finishKey();
        break;
      }
      if (key === undefined && /^[A-Za-z0-9_.-]+:$/.test(line)) {
        key = line.slice(0, -1);
        if (!/^[a-z][A-Za-z0-9_.-]*$/.test(key))
          throw new Error(`${file}: key must start with a lowercase domain (${key})`);
        if (entries.has(key)) throw new Error(`${file}: duplicate translation key ${key}`);
        values = {};
        continue;
      }
      if (key === undefined) throw new Error(`${file}: unexpected line: ${line}`);
      const match = /^([a-z]{2}):\s*(".*")$/.exec(line);
      if (!match) throw new Error(`${file}: expected a quoted zh/en value under ${key}: ${line}`);
      const language = match[1];
      if (!languages.includes(language))
        throw new Error(`${file}: unsupported language ${language} under ${key}`);
      if (Object.hasOwn(values, language))
        throw new Error(`${file}: duplicate ${language} value under ${key}`);
      let value;
      try {
        value = JSON.parse(match[2]);
      } catch {
        throw new Error(`${file}: ${key}.${language} must be a valid JSON-style quoted string`);
      }
      if (typeof value !== 'string' || !value.trim())
        throw new Error(`${file}: ${key}.${language} must be a non-empty string`);
      values[language] = value;
      if (Object.keys(values).length === languages.length) {
        finishKey();
        key = undefined;
        values = undefined;
      }
    }
    if (!version) throw new Error(`${file}: missing _version: 2`);
    function finishKey() {
      for (const language of languages)
        if (!Object.hasOwn(values, language))
          throw new Error(`${file}: ${key} is missing its ${language} translation`);
      const placeholders = (text) =>
        [...text.matchAll(/%\{([A-Za-z0-9_]+)\}/g)].map((match) => match[1]).sort();
      const zh = placeholders(values.zh);
      const en = placeholders(values.en);
      if (zh.join(',') !== en.join(','))
        throw new Error(
          `${file}: ${key} placeholder mismatch: zh=[${zh.join(',')}] en=[${en.join(',')}]`,
        );
      entries.set(key, values);
    }
  }
  if (!entries.size) throw new Error('Locale catalog is empty');
  return entries;
}

function compareTrees(label, expected, actual) {
  for (const [file, contents] of expected) {
    if (!actual.has(file)) throw new Error(`${label}/${file} is missing; run pnpm i18n:sync`);
    if (!actual.get(file).equals(contents))
      throw new Error(`${label}/${file} drifted from packages/app/locales; run pnpm i18n:sync`);
  }
  for (const file of actual.keys())
    if (!expected.has(file)) throw new Error(`${label}/${file} is extra; run pnpm i18n:sync`);
}

export async function syncI18n(options = {}) {
  const source = options.source ?? catalogSource;
  const targets = options.targets ?? catalogTargets;
  const sourceExists = await readTree(source).catch((error) => {
    if (error.code === 'ENOENT') throw new Error(`Locale source not found: ${source}`);
    throw error;
  });
  parseCatalog(sourceExists);
  for (const target of targets) {
    await rm(target, { recursive: true, force: true });
    for (const [file, contents] of sourceExists) {
      const path = resolve(target, file);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, contents);
    }
  }
}

export async function checkI18n(options = {}) {
  const source = options.source ?? catalogSource;
  const targets = options.targets ?? catalogTargets;
  const expected = await readTree(source).catch((error) => {
    if (error.code === 'ENOENT') throw new Error(`Locale source not found: ${source}`);
    throw error;
  });
  parseCatalog(expected);
  for (const target of targets) {
    const actual = await readTree(target).catch((error) => {
      if (error.code === 'ENOENT')
        throw new Error(`${posix(relative(root, target))} is missing; run pnpm i18n:sync`);
      throw error;
    });
    compareTrees(posix(relative(root, target)), expected, actual);
  }
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 1 || !['sync', 'check'].includes(args[0]))
      throw new Error('Expected i18n sync|check');
    if (args[0] === 'sync') await syncI18n();
    else await checkI18n();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
