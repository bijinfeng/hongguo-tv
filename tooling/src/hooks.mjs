import { run, root } from './process.mjs';

try {
  await run(process.execPath, ['tooling/src/cli.mjs', 'fmt:check'], { cwd: root });
  await run(process.execPath, ['tooling/src/cli.mjs', 'lint'], { cwd: root });
  await run(process.execPath, ['tooling/src/codegen.mjs', '--check'], { cwd: root });
  await run(process.execPath, ['tooling/src/nsh-pin.mjs', '--check'], { cwd: root });
  await run(process.execPath, ['--test', 'tooling/test/agent-contract.test.mjs'], { cwd: root });
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
