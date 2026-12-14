import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

/** Disable Lefthook's implicit stash/index handling for every installed hook. */
export function hookArgs(args) {
  return args[0] === 'run' ? [...args, '--no-stage-fixed', '--no-auto-install'] : args;
}

function runRepositoryChecks() {
  const root = resolve(import.meta.dirname, '../..');
  for (const args of [
    ['tooling/src/cli.mjs', 'fmt:check'],
    ['tooling/src/cli.mjs', 'lint'],
    ['tooling/src/codegen.mjs', '--check'],
    ['tooling/src/nsh-pin.mjs', '--check'],
    ['--test', 'tooling/test/agent-contract.test.mjs'],
  ]) {
    const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`${args.join(' ')} exited ${result.status}`);
  }
}

if (import.meta.main) {
  try {
    if (process.argv[2] === 'check') {
      runRepositoryChecks();
      process.exit();
    }
    const require = createRequire(import.meta.url);
    const result = spawnSync(
      process.execPath,
      [require.resolve('lefthook/bin/index.js'), ...hookArgs(process.argv.slice(2))],
      { stdio: 'inherit' },
    );
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
