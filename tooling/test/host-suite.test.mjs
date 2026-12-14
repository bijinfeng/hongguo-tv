import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hostArgs, hostSuiteArgs, mountEntry, testEntry } from '../src/host-suite.mjs';

// Fixture-backed host suites built the same two files and the same `nsh test` invocation.
// The generators are pure strings, so they are tested as strings — running a suite would need a
// real harness and would not say anything about whether the emitted text is right.

test('the mount entry configures the fixture origin and mounts the desktop App', () => {
  const entry = mountEntry('http://127.0.0.1:4010');
  assert.match(entry, /configureClient\("http:\/\/127\.0\.0\.1:4010"\)/);
  assert.match(entry, /mount\(\(\) => <App logoMark=\{logoMark\} \/>\)/);
  assert.match(entry, /import \{App\} from '@hongguo\/app\/desktop'/);
  assert.match(entry, /import \{mount\} from 'nsh'/);
  assert.match(
    entry,
    /import logoMark from '\.\.\/assets\/hongguo-logo\.png'/,
    'the logo path resolves from .nsh/',
  );
});

test('the register call names the module, the sibling entry and the artifacts directory', () => {
  const file = testEntry({
    register: 'registerRankingsHostTests',
    module: 'rankings-host',
    name: 'RankingsHost-web',
    artifacts: '/tmp/artifacts',
    host: 'web',
  });
  assert.match(
    file,
    /import \{registerRankingsHostTests\} from '@hongguo\/app\/testing\/rankings-host'/,
  );
  assert.match(
    file,
    /registerRankingsHostTests\('\.\/RankingsHost-web\.tsx', "\/tmp\/artifacts", 'web'\)/,
  );
});

test('headless runs without --target', () => {
  // The one real difference between the suites: rankings accepts `headless`, and `nsh test
  // --target headless` does not exist.
  assert.deepEqual(hostSuiteArgs({ name: 'R', host: 'headless', headless: true }), [
    'test',
    '.nsh/R.test.tsx',
  ]);
});

test('a graphical host passes its target', () => {
  assert.deepEqual(hostSuiteArgs({ name: 'R', host: 'macos' }), [
    'test',
    '.nsh/R.test.tsx',
    '--target',
    'macos',
  ]);
});

test('foreground and filter are appended only when present', () => {
  assert.deepEqual(hostSuiteArgs({ name: 'R', host: 'macos', foreground: true }), [
    'test',
    '.nsh/R.test.tsx',
    '--target',
    'macos',
    '--foreground',
  ]);
  assert.deepEqual(hostSuiteArgs({ name: 'R', host: 'web', filter: 'focus ring' }), [
    'test',
    '.nsh/R.test.tsx',
    '--target',
    'web',
    '--filter',
    'focus ring',
  ]);
});

function withArgv(argv, run) {
  const original = process.argv;
  process.argv = ['node', 'suite.mjs', ...argv];
  try {
    return run();
  } finally {
    process.argv = original;
  }
}

// `node:util.parseArgs` owns strict flag handling. These pin the repository rule that stays ours:
// only a native macOS window accepts `--foreground`.

test('returns the accepted host and parsed flags', () => {
  const result = withArgv(['macos', '--foreground', '--filter', 'focus ring'], () =>
    hostArgs({ hosts: ['web', 'macos'] }),
  );
  assert.equal(result.host, 'macos');
  assert.equal(result.foreground, true);
  assert.equal(result.filter, 'focus ring');
});

test('accepts headless only where the suite allows it and lists every host on failure', () => {
  assert.equal(
    withArgv(['headless'], () => hostArgs({ hosts: ['headless', 'web', 'macos'] })).host,
    'headless',
  );
  assert.throws(
    () => withArgv(['headless'], () => hostArgs({ hosts: ['web', 'macos'] })),
    /^Error: Expected web\\|macos$/,
  );
  assert.throws(
    () => withArgv(['android'], () => hostArgs({ hosts: ['headless', 'web', 'macos'] })),
    /^Error: Expected headless\\|web\\|macos$/,
  );
});

test('restricts --foreground to macOS', () => {
  assert.throws(
    () => withArgv(['web', '--foreground'], () => hostArgs({ hosts: ['web', 'macos'] })),
    /--foreground is available only on macos/,
  );
});

test('strict parsing rejects unknown flags and missing values', () => {
  assert.throws(
    () => withArgv(['web', '--bogus'], () => hostArgs({ hosts: ['web', 'macos'] })),
    (error) => error.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION',
  );
  assert.throws(
    () => withArgv(['web', '--filter'], () => hostArgs({ hosts: ['web', 'macos'] })),
    (error) => error.code === 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE',
  );
  assert.throws(
    () =>
      withArgv(['macos', '--filter', '--foreground'], () => hostArgs({ hosts: ['web', 'macos'] })),
    (error) => error.code === 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE',
  );
});

test('rejects stray positionals with the suite message and exposes suite flags', () => {
  assert.throws(
    () =>
      withArgv(['web', 'surprise'], () =>
        hostArgs({
          hosts: ['web', 'macos'],
          message: 'Expected only --foreground and/or --filter text',
        }),
      ),
    /^Error: Expected only --foreground and\/or --filter text$/,
  );
  const result = withArgv(['web', '--product', 'tv'], () =>
    hostArgs({ hosts: ['headless', 'web', 'macos'], options: { product: { type: 'string' } } }),
  );
  assert.equal(result.flags.get('--product'), 'tv');
});
