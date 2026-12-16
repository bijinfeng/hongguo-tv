import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { root } from '../src/process.mjs';

// A pre-commit hook that measures the whole worktree blocks every commit while another session
// has one half-formatted file. This branch lost three commits to that, each going in with
// --no-verify and therefore running no checks at all. The configuration is asserted here so a
// future edit cannot quietly widen it back.

const config = async () => readFile(resolve(root, '.config/lefthook.yml'), 'utf8');
// lint-staged reads its tasks from the `lint-staged` key of package.json, which it searches first.
const lintStagedConfig = async () =>
  JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'))['lint-staged'];

test('pre-commit checks only the staged files', async () => {
  const text = await config();
  const preCommit = text.slice(text.indexOf('pre-commit:'), text.indexOf('commit-msg:'));
  assert.match(preCommit, /lint-staged/, 'pre-commit delegates to lint-staged');
  assert.doesNotMatch(
    preCommit,
    /hooks:check/,
    'the whole-tree gate belongs to pre-push; putting it back here re-breaks parallel commits',
  );
});

test('pre-commit never stashes the worktree', async () => {
  // lint-staged's default stashes the whole worktree to isolate the index, which would sweep up
  // another session's in-flight edits. --no-stash passes the staged content only: measured on a
  // partial stage (index holds one version, the worktree adds another line), the formatter
  // receives the staged content, the reformatted result lands in the index, and the unstaged line
  // survives untouched in the worktree.
  const text = await config();
  assert.match(text, /lint-staged --no-stash/);
});

test('pre-push keeps the whole-tree gate', async () => {
  const text = await config();
  const prePush = text.slice(text.indexOf('pre-push:'));
  assert.match(
    prePush,
    /hooks:check/,
    'contract drift and package boundaries are too expensive for a commit but must run before push',
  );
});

test('formatters rewrite staged files instead of failing on them', async () => {
  // oxfmt without --check formats and exits zero, and lint-staged re-stages the result. That is
  // the documented trade: a commit is fixed rather than rejected, and only staged paths are
  // passed, so nothing unstaged can be committed by the hook.
  const format = (await lintStagedConfig())['*'];
  assert.match(format, /oxfmt/, 'staged files are formatted');
  assert.doesNotMatch(format, /--check/, 'a --check formatter would reject instead of fix');
  assert.match(
    format,
    /--no-error-on-unmatched-pattern/,
    'ignored staged paths must not make the formatter reject an otherwise valid commit',
  );
});

test('lint fails the commit on a real error', async () => {
  const lint = (await lintStagedConfig())['*.{ts,tsx,js,mjs,cjs}'];
  assert.match(lint, /oxlint --deny-warnings/, 'warnings are errors here, as in pnpm lint');
  assert.match(
    lint,
    /--no-error-on-unmatched-pattern/,
    'an ignored generated TypeScript file must not reject an otherwise valid commit',
  );
});

test('staged paths are appended by lint-staged, not interpolated by hand', async () => {
  // A string task keeps lint-staged in charge of the filename arguments: it appends the matched
  // paths as a raw argv array, so a path with a space stays one argument. A function-built
  // command would be re-tokenized and every path would need manual quoting again.
  const tasks = await lintStagedConfig();
  assert.equal(typeof tasks['*'], 'string', 'the formatter task is a plain command');
  assert.equal(
    typeof tasks['*.{ts,tsx,js,mjs,cjs}'],
    'string',
    'the linter task is a plain command',
  );
});
