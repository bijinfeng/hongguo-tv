/**
 * Runs the native desktop title bar suite against the real macOS entry.
 *
 * The shared title bar tests intentionally keep their native half out of the desktop App.test.tsx
 * registration: that file owns the normal product suite, while this runner keeps the four window
 * sizes/appearances on a real macOS window. The generated file is ignored and is left in place on
 * failure so screenshots remain available for diagnosis.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { executable, root, run, rustEnvironment } from './process.mjs';
import { hostSuiteArgs } from './host-suite.mjs';

export const TITLEBAR_HOST_NAME = 'TitleBarControls';
export const TITLEBAR_HOST = 'macos';
export const TITLEBAR_ENTRY = '../Preview.tsx';

/**
 * Generates the ignored NSH test entry for the native title bar suite.
 *
 * @param {string} artifacts Absolute directory where the native suite writes screenshots.
 */
export function titlebarTestEntry(artifacts) {
  return `import { registerTitleBarHostTests } from '@hongguo/app/testing/title-bar';
registerTitleBarHostTests('${TITLEBAR_ENTRY}', ${JSON.stringify(artifacts)}, 'native');
`;
}

/** The exact native command used by this host runner. */
export function titlebarHostArgs() {
  return hostSuiteArgs({
    name: TITLEBAR_HOST_NAME,
    host: TITLEBAR_HOST,
    foreground: true,
  });
}

/**
 * Writes the ignored test entry and executes it on the macOS desktop host.
 *
 * @param {{ application?: string, artifacts?: string }} [options]
 *   Paths are injectable for tooling tests; the default paths are the real workspace entry and
 *   ignored evidence directory.
 */
export async function runTitlebarHost({
  application = resolve(root, 'apps/desktop'),
  artifacts = resolve(root, 'artifacts/titlebar/macos'),
} = {}) {
  if (process.platform !== 'darwin')
    throw new Error('titlebar-host requires the macOS native host');
  const project = resolve(application, '.nsh');
  const entry = resolve(project, `${TITLEBAR_HOST_NAME}.test.tsx`);
  await mkdir(project, { recursive: true });
  await mkdir(artifacts, { recursive: true });
  await writeFile(entry, titlebarTestEntry(artifacts));
  console.log(`Title bar host artifacts: ${artifacts}`);
  // Do not clean up on failure: the generated test and any screenshots are the failure evidence.
  await run(executable('nsh'), titlebarHostArgs(), {
    cwd: application,
    env: rustEnvironment(),
  });
}

if (import.meta.main) await runTitlebarHost();
