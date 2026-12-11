import { copyFile, mkdir, readFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { nsh, root, targets } from './process.mjs';

/**
 * One coverage and JUnit pair per app entry. Both files must exist: a missing report is a failed
 * run, not a target that silently contributed nothing.
 */
export function uiCoveragePlan(target, directory, base = root) {
  if (!targets.includes(target)) throw new Error(`Unknown target: ${target}`);
  const app = resolve(base, 'apps', target);
  const junit = resolve(directory, `${target}.junit.xml`);
  return {
    args: ['App.test.tsx', '--coverage', '--junit', junit],
    junit,
    lcov: resolve(app, '.nsh/coverage/lcov.info'),
    report: resolve(directory, `${target}.lcov.info`),
  };
}

export async function collectUiCoverage({ base = root, selected = targets, runTarget = nsh } = {}) {
  const directory = resolve(base, 'coverage/ui');
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });
  const failures = [];
  // NSH initializes modules in a shared cache without a lock; one app at a time keeps a cold run
  // deterministic instead of racing three engines for the same dependency checkout.
  for (const target of selected) {
    const plan = uiCoveragePlan(target, directory, base);
    await rm(plan.lcov, { force: true });
    let runFailure;
    try {
      await runTarget('test', target, plan.args);
    } catch (error) {
      runFailure = error;
    }
    const missing = [];
    try {
      const lcov = await readFile(plan.lcov, 'utf8');
      if (!/^SF:/m.test(lcov)) missing.push(`coverage records (${plan.lcov})`);
    } catch {
      missing.push(`coverage (${plan.lcov})`);
    }
    try {
      const junit = await readFile(plan.junit, 'utf8');
      if (!junit.includes('<testsuites')) missing.push(`JUnit records (${plan.junit})`);
    } catch {
      missing.push(`JUnit (${plan.junit})`);
    }
    if (missing.length) {
      failures.push(new Error(`${target}: NSH wrote no ${missing.join(' or ')}`));
    } else {
      try {
        await copyFile(plan.lcov, plan.report);
        console.log(`${runFailure ? '✗' : '✓'} ${target} reports: ${plan.report} + ${plan.junit}`);
      } catch (error) {
        failures.push(new Error(`${target}: could not collect reports: ${error.message}`));
      }
    }
    if (runFailure) failures.push(runFailure);
  }
  if (failures.length) {
    throw new AggregateError(
      failures,
      `UI coverage failed: ${failures.map((failure) => failure.message).join('; ')}`,
    );
  }
  console.log(`UI coverage and JUnit reports: ${directory}`);
  return directory;
}

if (import.meta.main) {
  try {
    await collectUiCoverage();
  } catch (error) {
    for (const failure of error instanceof AggregateError ? error.errors : [error])
      console.error(failure instanceof Error ? failure.message : failure);
    process.exitCode = 1;
  }
}
