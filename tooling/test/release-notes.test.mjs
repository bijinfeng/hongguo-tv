import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { output, root } from '../src/process.mjs';
import { readReleaseNotesFile } from '../src/release-notes.mjs';

const cliffConfig = resolve(root, '.cliff.toml');
const cliffCli = fileURLToPath(import.meta.resolve('git-cliff/cli'));
const releaseWorkflow = await readFile(
  new URL('../../.github/workflows/release-publish.yml', import.meta.url),
  'utf8',
);

test('git-cliff writes one concise Markdown announcement for GitHub and updater manifests', async () => {
  const repository = await mkdtemp(join(tmpdir(), 'hongguo-cliff-'));
  const notesPath = join(repository, 'notes.md');
  const git = (args) => output('git', args, { cwd: repository });
  let sequence = 0;
  const commit = async (message, body) => {
    await writeFile(join(repository, 'history.txt'), `${++sequence}\n`, { flag: 'a' });
    git(['add', 'history.txt']);
    git(['commit', '-m', message, ...(body ? ['-m', body] : [])]);
  };
  try {
    git(['init']);
    git(['config', 'user.email', 'release@example.test']);
    git(['config', 'user.name', 'Release Fixture']);
    git(['config', 'commit.gpgsign', 'false']);
    await commit('feat: initial release');
    git(['tag', 'v0.1.0']);
    await commit('fix(history): preserve resume position (#77)');
    await commit('feat(player): smoother episode switches', 'Release-Note: 选集切换更连贯');
    await commit('chore(release): bump version');
    await commit('refactor(ui): internal cleanup');
    const sha = git(['rev-parse', 'HEAD']);

    output(
      process.execPath,
      [
        cliffCli,
        '--config',
        cliffConfig,
        '--no-exec',
        '--tag',
        'v0.1.1',
        `v0.1.0..${sha}`,
        '--output',
        notesPath,
      ],
      { cwd: repository },
    );
    const notes =
      '## 本版更新\n\n### 播放体验\n\n- 选集切换更连贯\n\n### 观看记录\n\n- preserve resume position\n';
    assert.equal(await readFile(notesPath, 'utf8'), notes);
    assert.equal(await readReleaseNotesFile(notesPath), notes);

    await writeFile(notesPath, '# altered\n');
    await assert.rejects(readReleaseNotesFile(notesPath), /generated user-facing group/);
    await writeFile(notesPath, `## 本版更新\n\n### 新功能\n\n- ${'x'.repeat(17 * 1024)}\n`);
    await assert.rejects(readReleaseNotesFile(notesPath), /exceed 16384 bytes/);
  } finally {
    await rm(repository, { recursive: true, force: true });
  }
});

test('release publishing uses the official action and binds one Markdown body everywhere', () => {
  assert.match(
    releaseWorkflow,
    /release-notes:[\s\S]*?needs: \[security\][\s\S]*?fetch-depth: 0[\s\S]*?uses: orhun\/git-cliff-action@a9a95522b26fe6403f7bb24031f21fb573d0f5ff # v4\.9\.1[\s\S]*?version: v2\.14\.2[\s\S]*?name: release-notes/,
  );
  assert.match(
    releaseWorkflow,
    /name: Prepare release notes directory[\s\S]*?run: mkdir -p "\$RUNNER_TEMP\/release-notes"[\s\S]*?name: Generate release notes/,
  );
  assert.doesNotMatch(releaseWorkflow, /release-notes\.json|pnpm release:notes/);
  assert.match(
    releaseWorkflow,
    /desktop-manifest:[\s\S]*?needs: \[desktop, release-notes\][\s\S]*?--key "\$key" \\\n\s+--notes "\$RUNNER_TEMP\/release-notes\/notes\.md"/,
  );
  assert.match(
    releaseWorkflow,
    /tv:[\s\S]*?needs: \[security, release-notes\][\s\S]*?--key "\$TV_UPDATE_MANIFEST_KEY_FILE" \\\n\s+--notes "\$RUNNER_TEMP\/release-notes\/notes\.md"/,
  );
  assert.match(
    releaseWorkflow,
    /--notes-file "\$notes"[\s\S]*?--json body --jq \.body[\s\S]*?--notes "\$notes"/,
  );
});
