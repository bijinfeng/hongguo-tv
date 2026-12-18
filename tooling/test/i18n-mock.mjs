import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseCatalog } from '../src/i18n.mjs';
import { root } from '../src/process.mjs';

const directory = resolve(root, 'packages/app/locales');
const files = new Map(
  readdirSync(directory)
    .filter((name) => name.endsWith('.yml'))
    .sort()
    .map((name) => [name, readFileSync(resolve(directory, name))]),
);
const entries = parseCatalog(files);
const zh = Object.fromEntries([...entries].map(([key, values]) => [key, values.zh]));
const en = Object.fromEntries([...entries].map(([key, values]) => [key, values.en]));

/**
 * `nsh/i18n` stand-in for Node tests that import pure app modules: it reads the real
 * committed catalogs so copy assertions keep testing the shipped zh/en strings.
 */
export const i18nURL =
  'data:text/javascript,' +
  encodeURIComponent(`
    const zh = ${JSON.stringify(zh)};
    const en = ${JSON.stringify(en)};
    let current = null;
    export const localeCalls = [];
    export const setLocale = (value) => {
      current = value;
      localeCalls.push(value);
    };
    export const t = (key, options = {}) => {
      const tag = options.locale ?? current;
      const table = tag && String(tag).toLowerCase().startsWith('en') ? en : zh;
      let value = table[key] ?? zh[key] ?? key;
      for (const [name, arg] of Object.entries(options)) {
        if (name === 'locale') continue;
        value = value.replaceAll('%{' + name + '}', String(arg));
      }
      return value;
    };
  `);
