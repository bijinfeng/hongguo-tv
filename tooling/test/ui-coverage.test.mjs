import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { collectUiCoverage, uiCoveragePlan } from '../src/ui-coverage.mjs';

async function workspace() {
  const base = await mkdtemp(resolve(tmpdir(), 'hongguo-ui-coverage-'));
  return {
    base,
    dispose: () => rm(base, { recursive: true, force: true }),
  };
}

async function writeReports(base, target, junit) {
  const app = resolve(base, 'apps', target);
  await mkdir(resolve(app, '.nsh/coverage'), { recursive: true });
  await mkdir(dirname(junit), { recursive: true });
  await writeFile(resolve(app, '.nsh/coverage/lcov.info'), `TN:\nSF:${target}.tsx\n`);
  await writeFile(junit, `<testsuites name="${target}"/>`);
}

test('each UI entry collects its own coverage and JUnit reports', async () => {
  const { base, dispose } = await workspace();
  const calls = [];
  try {
    const directory = await collectUiCoverage({
      base,
      selected: ['harness', 'desktop', 'tv'],
      runTarget: async (command, target, args) => {
        calls.push({ command, target, args });
        const plan = uiCoveragePlan(target, resolve(base, 'coverage/ui'), base);
        await writeReports(base, target, plan.junit);
      },
    });

    assert.equal(directory, resolve(base, 'coverage/ui'));
    assert.deepEqual(
      calls.map(({ command, target }) => `${command} ${target}`),
      ['test harness', 'test desktop', 'test tv'],
    );
    for (const target of ['harness', 'desktop', 'tv']) {
      const plan = uiCoveragePlan(target, directory, base);
      assert.deepEqual(plan.args.slice(0, 3), ['App.test.tsx', '--coverage', '--junit']);
      assert.equal(
        await readFile(plan.report, 'utf8'),
        await readFile(resolve(base, 'apps', target, '.nsh/coverage/lcov.info'), 'utf8'),
      );
      assert.equal(await readFile(plan.junit, 'utf8'), `<testsuites name="${target}"/>`);
    }
  } finally {
    await dispose();
  }
});

test('a failing app still contributes complete reports and fails the command', async () => {
  const { base, dispose } = await workspace();
  try {
    await assert.rejects(
      collectUiCoverage({
        base,
        selected: ['harness', 'desktop'],
        runTarget: async (_command, target) => {
          const plan = uiCoveragePlan(target, resolve(base, 'coverage/ui'), base);
          await writeReports(base, target, plan.junit);
          if (target === 'desktop') throw new Error('desktop tests failed');
        },
      }),
      (error) =>
        error instanceof AggregateError &&
        error.errors.length === 1 &&
        error.errors[0].message === 'desktop tests failed',
    );
    assert.match(
      await readFile(resolve(base, 'coverage/ui/desktop.lcov.info'), 'utf8'),
      /desktop\.tsx/,
    );
    assert.match(await readFile(resolve(base, 'coverage/ui/desktop.junit.xml'), 'utf8'), /desktop/);
  } finally {
    await dispose();
  }
});

test('a command that leaves no report cannot pass as an empty target', async () => {
  const { base, dispose } = await workspace();
  try {
    await assert.rejects(
      collectUiCoverage({
        base,
        selected: ['harness'],
        runTarget: async () => {},
      }),
      (error) =>
        error instanceof AggregateError &&
        error.errors.length === 1 &&
        error.errors[0].message.includes('NSH wrote no coverage') &&
        error.errors[0].message.includes('JUnit'),
    );
    await assert.rejects(readFile(resolve(base, 'coverage/ui/harness.lcov.info')));
  } finally {
    await dispose();
  }
});

test('a report with no source records is not evidence', async () => {
  const { base, dispose } = await workspace();
  try {
    await assert.rejects(
      collectUiCoverage({
        base,
        selected: ['harness'],
        runTarget: async (_command, target, args) => {
          const app = resolve(base, 'apps', target);
          await mkdir(resolve(app, '.nsh/coverage'), { recursive: true });
          await writeFile(resolve(app, '.nsh/coverage/lcov.info'), 'TN:\n');
          await writeFile(args.at(-1), '<testsuites/>');
        },
      }),
      (error) =>
        error instanceof AggregateError &&
        error.errors.length === 1 &&
        error.errors[0].message.includes('coverage records'),
    );
  } finally {
    await dispose();
  }
});

test('an empty JUnit report is not evidence', async () => {
  const { base, dispose } = await workspace();
  try {
    await assert.rejects(
      collectUiCoverage({
        base,
        selected: ['harness'],
        runTarget: async (_command, target, args) => {
          const app = resolve(base, 'apps', target);
          await mkdir(resolve(app, '.nsh/coverage'), { recursive: true });
          await writeFile(resolve(app, '.nsh/coverage/lcov.info'), 'SF:harness.tsx\n');
          await writeFile(args.at(-1), '');
        },
      }),
      (error) =>
        error instanceof AggregateError &&
        error.errors.length === 1 &&
        error.errors[0].message.includes('JUnit records'),
    );
  } finally {
    await dispose();
  }
});
