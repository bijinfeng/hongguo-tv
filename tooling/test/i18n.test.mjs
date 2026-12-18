import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { checkI18n, parseCatalog, syncI18n } from '../src/i18n.mjs';

const valid = `_version: 2

hello:
  zh: "你好，%{name}"
  en: "Hello, %{name}"
`;

async function workspace(t) {
  const base = await mkdtemp(resolve(tmpdir(), 'hongguo-i18n-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const source = resolve(base, 'source');
  const targets = [resolve(base, 'app-a/locales'), resolve(base, 'app-b/locales')];
  await mkdir(source, { recursive: true });
  await writeFile(resolve(source, 'app.yml'), valid);
  return { base, source, targets };
}

test('sync copies the source catalog to every app and check accepts it', async (t) => {
  const { source, targets } = await workspace(t);
  await syncI18n({ source, targets });
  await checkI18n({ source, targets });
  for (const target of targets)
    assert.equal(await readFile(resolve(target, 'app.yml'), 'utf8'), valid);
  await syncI18n({ source, targets });
  await checkI18n({ source, targets });
});

test('check rejects drift, missing files and extra files in app copies', async (t) => {
  const { source, targets } = await workspace(t);
  await syncI18n({ source, targets });
  await writeFile(resolve(targets[0], 'app.yml'), valid.replace('Hello', 'Hi'));
  await assert.rejects(checkI18n({ source, targets }), /drifted from packages\/app\/locales/);
  await syncI18n({ source, targets });
  await writeFile(resolve(targets[1], 'extra.yml'), valid);
  await assert.rejects(checkI18n({ source, targets }), /is extra/);
  await rm(resolve(targets[1], 'extra.yml'));
  await rm(resolve(targets[1], 'app.yml'));
  await assert.rejects(checkI18n({ source, targets }), /is missing/);
});

test('catalog parsing requires both languages and matching placeholders', async (t) => {
  const { source, targets } = await workspace(t);
  await writeFile(resolve(source, 'app.yml'), valid.replace('Hello, %{name}', 'Hello'));
  await assert.rejects(syncI18n({ source, targets }), /placeholder mismatch/);
  await writeFile(resolve(source, 'app.yml'), valid.replace('  en: "Hello, %{name}"\n', ''));
  await assert.rejects(syncI18n({ source, targets }), /missing its en translation/);
  await writeFile(
    resolve(source, 'app.yml'),
    `${valid}
hello:
  zh: "重复"
  en: "Duplicate"
`,
  );
  await assert.rejects(syncI18n({ source, targets }), /duplicate translation key hello/);
});

test('the committed catalogs are complete and every app copy is in sync', async () => {
  await checkI18n();
});

test('catalog parser rejects malformed versions and unquoted values', () => {
  assert.throws(
    () =>
      parseCatalog(new Map([['app.yml', Buffer.from('hello:\n  zh: "你好"\n  en: "Hello"\n')]])),
    /_version: 2/,
  );
  assert.throws(
    () =>
      parseCatalog(
        new Map([['app.yml', Buffer.from('_version: 2\n\nhello:\n  zh: 你好\n  en: "Hello"\n')]]),
      ),
    /quoted zh\/en value/,
  );
});
