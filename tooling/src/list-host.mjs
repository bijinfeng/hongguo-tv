/**
 * The rankings host suite.
 *
 * It starts a read-only fixture, renders the desktop App against it, runs one register function,
 * then writes the request log and asserts the fixture saw no writes. The entry file stays a wrapper
 * because its exact command appears in frozen history records, and a record whose command no
 * longer runs is not evidence.
 */
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { root } from './process.mjs';
import { hostArgs } from './host-args.mjs';
import { runHostSuite } from './host-suite.mjs';
import { rankingsFixture } from './rankings-fixture.mjs';

const SUITES = {
  rankings: {
    hosts: ['headless', 'web', 'macos'],
    message: 'Expected only --foreground and/or --filter text',
    fixture: rankingsFixture,
    artifacts: (host) => `artifacts/rankings-ui/${host}/desktop`,
    file: (host) => `RankingsHost-${host}`,
    register: 'registerRankingsHostTests',
    module: 'rankings-host',
  },
};

/**
 * Runs the rankings host suite end to end.
 *
 * @param {'rankings'} suite
 */
export async function listHost(suite) {
  const spec = SUITES[suite];
  if (!spec) throw new Error(`Unknown list suite: ${suite}`);
  const { host, foreground, filter } = hostArgs({
    hosts: spec.hosts,
    message: spec.message,
  });
  const artifacts = resolve(root, spec.artifacts(host));
  const fixture = await spec.fixture();
  try {
    await runHostSuite({
      name: spec.file(host),
      register: spec.register,
      module: spec.module,
      host,
      origin: fixture.origin,
      artifacts,
      foreground,
      filter,
      headless: host === 'headless',
    });
  } finally {
    await writeFile(resolve(artifacts, 'requests.json'), JSON.stringify(fixture.requests, null, 2));
    await fixture.close();
    fixture.assertReadOnly();
  }
}
