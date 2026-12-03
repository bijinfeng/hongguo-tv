import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { parallel } from '../src/process.mjs';

const job = (name, cwd, source) => ({
  name,
  command: process.execPath,
  args: ['--input-type=module', '-e', source],
  options: { cwd },
});

test('shared dependency initialization completes before concurrent consumers start', async () => {
  const dir = await mkdtemp(resolve(tmpdir(), 'hongguo-jobs-'));
  try {
    await parallel(
      [
        job(
          'initialize',
          dir,
          `
          import {mkdirSync, writeFileSync} from 'node:fs';
          mkdirSync('module');
          setTimeout(() => writeFileSync('module/ready', ''), 80);
        `,
        ),
        ...['desktop', 'tv'].map((name, index) =>
          job(
            name,
            dir,
            `
            import {accessSync, existsSync, writeFileSync} from 'node:fs';
            accessSync('module/ready');
            writeFileSync('${name}', 'started');
            const deadline = Date.now() + 5000;
            while (!existsSync('${index ? 'desktop' : 'tv'}')) {
              if (Date.now() > deadline) throw new Error('consumers did not run concurrently');
              await new Promise(resolve => setTimeout(resolve, 10));
            }
          `,
          ),
        ),
      ],
      { serialFirst: true },
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a failed first job still runs every remaining job and reports each failure', async () => {
  const dir = await mkdtemp(resolve(tmpdir(), 'hongguo-jobs-'));
  try {
    await assert.rejects(
      parallel(
        [
          job('initialize', dir, 'process.exit(2)'),
          job('rejected', dir, 'process.exit(3)'),
          job(
            'survivor',
            dir,
            `
            import {writeFileSync} from 'node:fs';
            writeFileSync('finished', 'done');
          `,
          ),
        ],
        { serialFirst: true },
      ),
      /Failed jobs: initialize, rejected/,
    );
    assert.equal(await readFile(resolve(dir, 'finished'), 'utf8'), 'done');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
