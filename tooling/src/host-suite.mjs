/**
 * The scaffolding shared by the harness host suites.
 *
 * Fixture-backed suites under `apps/harness` build the same three pieces before calling
 * `nsh test`: a `.nsh` entry that mounts `@hongguo/app` against a fixture origin, a sibling
 * `.test.tsx` that hands the artifacts directory to a register function exported from
 * `@hongguo/app/testing`, and the run itself with `--foreground` / `--filter` passed through.
 * The bodies were identical apart from the register name and the target flag, so they live here
 * once.
 *
 * What stays with each suite is its fixture and whatever it asserts afterwards — that part really
 * does differ, and centralising it would mean inventing a vocabulary for evidence no two suites
 * share.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { child, executable, root, run, rustEnvironment } from './process.mjs';
import { tvHostEnvironment } from './tv-host.mjs';
import { detailExtrasFixture, verifyDetailExtrasRequests } from './browsing-fixture.mjs';
import { rankingsFixture } from './rankings-fixture.mjs';
import { seasonsFixture } from './seasons-fixture.mjs';

/** Where the host entries are written. One directory shared by every suite. */
const APPLICATION = resolve(root, 'apps/harness');

/**
 * Parses the host, `--foreground` and `--filter` shared by the fixture-backed suites.
 *
 * Five suites had drifted copies of this parser. `node:util.parseArgs` owns strict flag handling;
 * what remains here is the repository rule that only macOS has a foreground native window.
 */
export function hostArgs({ hosts, options = {}, message, args = process.argv.slice(2) } = {}) {
  if (!hosts) throw new Error('hostArgs requires the accepted hosts');
  const names = Object.keys(options);
  const { values, positionals } = parseArgs({
    args,
    options: {
      foreground: { type: 'boolean' },
      filter: { type: 'string' },
      ...options,
    },
    allowPositionals: true,
    strict: true,
  });

  const [host, ...rest] = positionals;
  if (!hosts.includes(host)) throw new Error(`Expected ${hosts.join('|')}`);
  if (rest.length) throw new Error(message ?? 'Expected only the documented flags');
  if (values.foreground && host !== 'macos')
    throw new Error('--foreground is available only on macos');

  const flags = new Map(names.map((name) => [`--${name}`, values[name]]));
  return { host, foreground: values.foreground === true, filter: values.filter, flags };
}

/**
 * Builds the mount entry for a suite. Every fixture-backed host renders the same desktop App; the
 * suite differs only in what its test file asserts.
 *
 * Exported so it can be tested as a string rather than through a filesystem and a real `nsh test`.
 */
export function mountEntry(origin) {
  return `import {mount} from 'nsh';
import {App} from '@hongguo/app/desktop';
import {configureClient} from '@hongguo/core-client';
import logoMark from '../assets/hongguo-logo.png';
configureClient(${JSON.stringify(origin)});
mount(() => <App logoMark={logoMark} />);
`;
}

/** The test file that registers a suite's assertions against the entry above. */
export function testEntry({ register, module, name, artifacts, host }) {
  return `import {${register}} from '@hongguo/app/testing/${module}';
${register}('./${name}.tsx', ${JSON.stringify(artifacts)}, '${host}');
`;
}

/** The `nsh test` arguments for one suite. `headless` has no value for `--target`. */
export function hostSuiteArgs({ name, host, headless, foreground, filter }) {
  return [
    'test',
    `.nsh/${name}.test.tsx`,
    ...(headless ? [] : ['--target', host]),
    ...(foreground ? ['--foreground'] : []),
    ...(filter ? ['--filter', filter] : []),
  ];
}

/**
 * Writes the entry and test files, then runs them.
 *
 * @param {object} config
 * @param {string} config.name       Prefix for the generated files, e.g. `RankingsHost-web`.
 * @param {string} config.register   Exported register function, e.g. `registerRankingsHostTests`.
 * @param {string} config.module     Testing module that exports it, e.g. `rankings-host`.
 * @param {string} config.host       `headless` | `web` | `macos` | `android`.
 * @param {string} config.origin     Fixture origin the client is configured against.
 * @param {string} config.artifacts  Absolute artifacts directory, already created by the caller.
 * @param {boolean} [config.foreground]
 * @param {string} [config.filter]
 * @param {boolean} [config.headless] Runs without `--target`, which headless has no value for.
 */
export async function runHostSuite({
  name,
  register,
  module,
  host,
  origin,
  artifacts,
  foreground,
  filter,
  headless = false,
}) {
  await mkdir(resolve(APPLICATION, '.nsh'), { recursive: true });
  await mkdir(artifacts, { recursive: true });
  await writeFile(resolve(APPLICATION, `.nsh/${name}.tsx`), mountEntry(origin));
  await writeFile(
    resolve(APPLICATION, `.nsh/${name}.test.tsx`),
    testEntry({ register, module, name, artifacts, host }),
  );
  await run(executable('nsh'), hostSuiteArgs({ name, host, headless, foreground, filter }), {
    cwd: APPLICATION,
    env: rustEnvironment(),
  });
}

export const TITLEBAR_HOST_NAME = 'TitleBarControls';
export const TITLEBAR_HOST = 'macos';
export const TITLEBAR_ENTRY = '../Preview.tsx';

export function titlebarTestEntry(artifacts) {
  return `import { registerTitleBarHostTests } from '@hongguo/app/testing/title-bar';
registerTitleBarHostTests('${TITLEBAR_ENTRY}', ${JSON.stringify(artifacts)}, 'native');
`;
}

export function titlebarHostArgs() {
  return hostSuiteArgs({
    name: TITLEBAR_HOST_NAME,
    host: TITLEBAR_HOST,
    foreground: true,
  });
}

export async function runTitlebarHost({
  application = resolve(root, 'apps/desktop'),
  artifacts = resolve(root, 'artifacts/titlebar/macos'),
} = {}) {
  if (process.platform !== 'darwin')
    throw new Error('titlebar host requires the macOS native host');
  const project = resolve(application, '.nsh');
  const entry = resolve(project, `${TITLEBAR_HOST_NAME}.test.tsx`);
  await mkdir(project, { recursive: true });
  await mkdir(artifacts, { recursive: true });
  await writeFile(entry, titlebarTestEntry(artifacts));
  console.log(`Title bar host artifacts: ${artifacts}`);
  await run(executable('nsh'), titlebarHostArgs(), {
    cwd: application,
    env: rustEnvironment(),
  });
}

export async function runDesktopUpdatesHost() {
  if (process.platform !== 'darwin')
    throw new Error('This acceptance requires the macOS native host.');
  const artifacts = resolve(root, 'artifacts/client-updates/macos');
  const entry = resolve(root, 'apps/desktop/.nsh/UpdatesHost.test.tsx');
  await mkdir(artifacts, { recursive: true });
  await mkdir(resolve(root, 'apps/desktop/.nsh'), { recursive: true });
  await writeFile(
    entry,
    `import { open, test } from 'nsh/test';
const artifacts = ${JSON.stringify(artifacts)};
for (const colorScheme of ['light', 'dark'] as const) {
  test('native update presentation ' + colorScheme, async () => {
    const app = await open('../UpdatesStatePreview.tsx', {
      width: 1280, height: 800, colorScheme,
      host: { params: { presentation: true } },
    });
    await app.waitFor('有新版本 1.1.0');
    await app.wait(250);
    await app.screenshot(artifacts + '/' + colorScheme + '-available.png');
    await app.hover('id:navigation-primary-update');
    await app.screenshot(artifacts + '/' + colorScheme + '-hover.png');
    await app.press('id:navigation-primary-update');
    await app.waitUntil(() => app.texts().some((value) => value.includes('正在下载')));
    await app.screenshot(artifacts + '/' + colorScheme + '-download.png');
    await app.waitFor('更新已下载，可以安装');
    await app.screenshot(artifacts + '/' + colorScheme + '-ready.png');
    await app.press('id:navigation-primary-update');
    await app.waitFor('观看进度未能保存，请重试');
    await app.screenshot(artifacts + '/' + colorScheme + '-save-error.png');
  });
}
`,
  );
  await run(executable('nsh'), ['test', entry, '--target', 'macos', '--foreground'], {
    cwd: resolve(root, 'apps/desktop'),
    env: rustEnvironment(),
  });
}

export async function runEntrySmokeHost() {
  if (process.platform !== 'darwin') throw new Error('entry smoke requires the macOS native host');
  if (process.env.HONGGUO_ENTRY_SMOKE_ALLOW_HOST_PRIVATE !== '1')
    throw new Error(
      'Set HONGGUO_ENTRY_SMOKE_ALLOW_HOST_PRIVATE=1 only after recording the host-private data/receipt boundary',
    );

  const runtime = resolve(root, 'apps/desktop/runtime.generated.json');
  const project = resolve(root, 'apps/desktop/.nsh');
  const entry = resolve(project, 'EntrySmoke.test.tsx');
  const artifacts = resolve(root, 'artifacts/entry-smoke/macos');
  await access(runtime);
  await mkdir(project, { recursive: true });
  await mkdir(artifacts, { recursive: true });
  await writeFile(
    entry,
    `import {open,test} from 'nsh/test';
const artifacts=${JSON.stringify(artifacts)};
test('production desktop entry opens settings/account/login without submitting', async () => {
  const app=await open('../App.tsx',{width:1440,height:1000,colorScheme:'light',reducedMotion:true,network:'live'});
  try {
    await app.waitFor('id:app-desktop');
    await app.press('id:nav-settings');
    await app.waitFor('id:settings-page');
    await app.screenshot(artifacts + '/settings.png');
    await app.keyboard.press('escape');
    await app.press('id:nav-account');
    await app.waitFor('id:account-summary');
    await app.press('id:account-login-open');
    await app.waitFor('id:account-login-dialog');
    await app.screenshot(artifacts + '/account-login.png');
    await app.keyboard.press('escape');
  } finally { app.dispose(); }
});
`,
  );
  await writeFile(
    resolve(artifacts, 'manifest.json'),
    JSON.stringify(
      {
        host: 'macos',
        source: 'apps/desktop/App.tsx',
        runtime,
        dataBoundary:
          'NativeCore uses host-private data_dir; this smoke snapshots runtime only and does not prove DB or updater-receipt isolation.',
        writes:
          'No account/SMS/cloud command is submitted; startup receipt consumption remains an explicit limitation.',
      },
      null,
      2,
    ) + '\n',
  );
  await run(executable('nsh'), ['test', entry, '--target', 'macos', '--foreground'], {
    cwd: resolve(root, 'apps/desktop'),
    env: rustEnvironment(),
  });
}

export async function playerMediaHost(target) {
  if (!['web', 'macos', 'android'].includes(target)) throw new Error('Expected web|macos|android');
  const directory = resolve(root, target === 'android' ? 'apps/tv' : 'apps/harness');
  const artifacts = resolve(root, `artifacts/playback/media-${target}`);
  await mkdir(artifacts, { recursive: true });
  const samples = await Promise.all(
    ['a', 'b'].map((name) => readFile(resolve(root, `apps/tv/fixtures/t0-${name}.mp4`))),
  );
  const server = createServer((request, response) => {
    const token = request.url?.split('/').at(-1);
    const sample =
      token === 'a'.repeat(64) ? samples[0] : token === 'b'.repeat(64) ? samples[1] : undefined;
    if (!sample || !['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(404).end();
      return;
    }
    response.setHeader('Access-Control-Allow-Origin', '*');
    response.setHeader('Content-Type', 'video/mp4');
    response.setHeader('Accept-Ranges', 'bytes');
    response.setHeader('Cache-Control', 'no-store');
    let start = 0,
      end = sample.length - 1;
    if (request.headers.range) {
      const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range);
      if (
        !range ||
        Number(range[1]) >= sample.length ||
        (range[2] && Number(range[2]) < Number(range[1]))
      ) {
        response.writeHead(416, { 'Content-Range': `bytes */${sample.length}` }).end();
        return;
      }
      start = Number(range[1]);
      end = range[2] ? Math.min(Number(range[2]), end) : end;
      response.statusCode = 206;
      response.setHeader('Content-Range', `bytes ${start}-${end}/${sample.length}`);
    }
    response.setHeader('Content-Length', end - start + 1);
    response.end(request.method === 'HEAD' ? undefined : sample.subarray(start, end + 1));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const entry = `.nsh/PlayerMedia-${target}.tsx`;
  await writeFile(
    resolve(directory, entry),
    `import { mount } from 'nsh';
import { App } from '@hongguo/app/${target === 'android' ? 'tv' : 'desktop'}';
import { configureClient } from '@hongguo/core-client';
import logoMark from '../assets/hongguo-logo.png';
configureClient('${origin}');
mount(() => <App logoMark={logoMark} />);
`,
  );
  const file = `.nsh/PlayerMedia-${target}.test.tsx`;
  await writeFile(
    resolve(directory, file),
    `import { registerPlayerMediaHost } from '@hongguo/app/testing/player-media-host';
registerPlayerMediaHost('./PlayerMedia-${target}.tsx', ${JSON.stringify(artifacts)}, '${target}');
`,
  );
  try {
    if (target === 'android')
      await run(
        'adb',
        ['reverse', `tcp:${server.address().port}`, `tcp:${server.address().port}`],
        { env: tvHostEnvironment() },
      );
    let trace = '';
    const host = child(
      executable('nsh'),
      [
        'test',
        file,
        '--target',
        target,
        '--trace',
        ...(target === 'macos' ? ['--foreground'] : []),
      ],
      {
        cwd: directory,
        env: rustEnvironment(target === 'android' ? tvHostEnvironment() : process.env),
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    for (const [stream, destination] of [
      [host.stdout, process.stdout],
      [host.stderr, process.stderr],
    ]) {
      stream.on('data', (data) => {
        trace += data;
        destination.write(data);
      });
    }
    await host.done;
    const videos = new Set(
      [...trace.matchAll(/Create \{ id: (\d+), kind: Video \}/g)].map((match) => match[1]),
    );
    assert.equal(
      videos.size,
      2,
      'Only episode changes may recreate Video; controls, options, panels and replay retain it',
    );
    assert.match(trace, /Video\(VideoProps \{[^\n]*rate: 1\.5,/);
    if (target === 'web') assert.match(trace, /Video\(VideoProps \{[^\n]*volume: 0\.0,/);
    console.log('Verified two stable video hosts and applied media options');
  } finally {
    try {
      if (target === 'android')
        await run('adb', ['reverse', '--remove', `tcp:${server.address().port}`], {
          env: tvHostEnvironment(),
        });
    } finally {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    }
  }
}

const PLAYER_SUITES = {
  player: {
    module: 'player-host',
    register: 'registerPlayerHost',
    // On Android the native host renders the HTTP fixture; the harness and desktop render the App.
    entry: (target) => (target === 'android' ? '../HttpFixture.tsx' : '../App.tsx'),
    artifacts: (target) => `artifacts/playback/player-${target}`,
    file: (target) => `PlayerHost-${target}`,
  },
  controls: {
    // Not `controls-host`: the testing module keeps the player prefix the original named.
    module: 'player-controls-host',
    register: 'registerPlayerControlsHost',
    entry: () => '../PlayerPreview.tsx',
    artifacts: (target) => `artifacts/playback/controls-${target}`,
    file: (target) => `PlayerControlsHost-${target}`,
  },
};

/** Writes and runs one of the two player host suites. */
export async function playerHost(suite, target) {
  const spec = PLAYER_SUITES[suite];
  if (!spec) throw new Error(`Unknown player suite: ${suite}`);
  if (!['web', 'macos', 'android'].includes(target)) throw new Error('Expected web|macos|android');

  const app = resolve(root, target === 'android' ? 'apps/tv' : 'apps/harness');
  const artifacts = resolve(root, spec.artifacts(target));
  await mkdir(artifacts, { recursive: true });
  const file = resolve(app, `.nsh/${spec.file(target)}.test.tsx`);
  await writeFile(
    file,
    `import { ${spec.register} } from '@hongguo/app/testing/${spec.module}';\n${spec.register}('${spec.entry(target)}', ${JSON.stringify(artifacts)}, '${target}');\n`,
  );
  await run(
    executable('nsh'),
    ['test', file, '--target', target, ...(target === 'macos' ? ['--foreground'] : [])],
    {
      cwd: app,
      env: rustEnvironment(target === 'android' ? tvHostEnvironment() : process.env),
    },
  );
}

export async function detailExtrasHost(args) {
  const { host, foreground, filter } = hostArgs({
    hosts: ['web', 'macos'],
    message: 'Expected --foreground and/or --filter text',
    args,
  });
  const artifacts = resolve(
    root,
    `artifacts/detail-extras-ui/${host}/${new Date().toISOString().replace(/[:.]/g, '-')}`,
  );
  console.log(`Detail extras host artifacts: ${artifacts}`);
  const fixture = await detailExtrasFixture();
  let completed = false;
  try {
    await runHostSuite({
      name: `DetailExtrasHost-${host}`,
      register: 'registerDetailExtrasHostTests',
      module: 'detail-extras-host',
      host,
      origin: fixture.origin,
      artifacts,
      foreground,
      filter,
    });
    completed = true;
  } finally {
    await writeFile(
      resolve(artifacts, 'requests.json'),
      JSON.stringify(
        {
          requests: fixture.requests,
          writes: fixture.writes,
          media: fixture.media,
          unknown: fixture.unknown,
        },
        null,
        2,
      ) + '\n',
    );
    await fixture.close();
    const evidence = verifyDetailExtrasRequests(fixture, { completed });
    await writeFile(
      resolve(artifacts, 'request-assertions.json'),
      JSON.stringify(evidence, null, 2) + '\n',
    );
  }
}

export async function rankingsHost(args) {
  const { host, foreground, filter } = hostArgs({
    hosts: ['headless', 'web', 'macos'],
    message: 'Expected only --foreground and/or --filter text',
    args,
  });
  const artifacts = resolve(root, `artifacts/rankings-ui/${host}/desktop`);
  const fixture = await rankingsFixture();
  try {
    await runHostSuite({
      name: `RankingsHost-${host}`,
      register: 'registerRankingsHostTests',
      module: 'rankings-host',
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

export async function seasonsHost(args) {
  const { host, foreground, filter } = hostArgs({
    hosts: ['web', 'macos'],
    message: 'Expected only --foreground and/or --filter text',
    args,
  });
  const application = resolve(root, 'apps/harness');
  const artifacts = resolve(
    root,
    `artifacts/seasons-ui/${host}/desktop/${new Date().toISOString().replaceAll(':', '-')}`,
  );
  await mkdir(resolve(application, '.nsh'), { recursive: true });
  await mkdir(artifacts, { recursive: true });
  const name = `SeasonsHost-${host}`;
  const cases = [],
    fixtures = [],
    failures = [];
  try {
    for (const suite of [
      'details',
      'mismatch',
      'late-detail',
      'player-browse',
      'auto-next',
      'next-retry',
      'late-next',
      'pause-next',
    ])
      for (const [width, height] of [
        [1180, 780],
        [1440, 1000],
      ])
        for (const colorScheme of ['light', 'dark']) {
          const fixture = await seasonsFixture();
          const suffix = `${suite}-${width}-${colorScheme}`;
          fixtures.push({ fixture, suite, suffix });
          if (suite === 'details') fixture.queue('detail', '201', { status: 503 });
          if (suite === 'mismatch')
            fixture.queue('detail', '201', {
              data: { ...fixture.dramas['201'], series_id: '999' },
            });
          if (suite === 'late-detail') fixture.queue('detail', '201', { delayMs: 2000 });
          if (suite === 'next-retry' || suite === 'late-next') {
            // Detail and Player each read the selector; only the current season number is missing.
            const items = Object.entries(fixture.dramas).map(([id, value], index) => {
              const { episodes: _episodes, ...drama } = value;
              return {
                drama,
                ...(id === '101' ? {} : { season_index: index + 1 }),
                label: `第${index + 1}季`,
                playable: id === '101' || id === '201',
                upcoming: id === '301',
                ...(id === '101'
                  ? { first_video_id: '1001' }
                  : id === '201'
                    ? { first_video_id: '2001' }
                    : {}),
                ...(id === '301' ? { reservation_id: id } : {}),
              };
            });
            fixture.queue('seasons', '101', { data: { items } });
            fixture.queue('seasons', '101', { data: { items } });
          }
          if (suite === 'next-retry') fixture.queue('next', '101', { status: 503 });
          if (suite === 'late-next') fixture.queue('next', '101', { delayMs: 2000 });
          if (suite === 'pause-next') fixture.queue('detail', '201', { delayMs: 2000 });
          const entry = `${name}-${suffix}.tsx`;
          await writeFile(
            resolve(application, `.nsh/${entry}`),
            `import {mount${suite === 'pause-next' ? ',keymap' : ''}} from 'nsh';
import {App} from '@hongguo/app/desktop';
import {configureClient} from '@hongguo/core-client';
import logoMark from '../assets/hongguo-logo.png';
configureClient(${JSON.stringify(fixture.origin)});
${
  suite === 'pause-next'
    ? `let receive: ((command: unknown) => void) | undefined;
mount(() => {
  keymap.bind('mod+shift+p', () => receive?.('pause'), {when: 'always'});
  return <App logoMark={logoMark} subscribePlayerCommands={(handler) => {
    receive = handler;
    return () => { receive = undefined; };
  }} />;
});`
    : 'mount(() => <App logoMark={logoMark} />);'
}
`,
          );
          cases.push({ entry: `./${entry}`, suite, width, height, colorScheme });
        }
    await writeFile(
      resolve(application, `.nsh/${name}.test.tsx`),
      `import {registerSeasonsHostTests} from '@hongguo/app/testing/seasons-host';
registerSeasonsHostTests(${JSON.stringify(cases)}, ${JSON.stringify(artifacts)}, '${host}');
`,
    );
    await run(
      executable('nsh'),
      [
        'test',
        `.nsh/${name}.test.tsx`,
        '--target',
        host,
        ...(foreground ? ['--foreground'] : []),
        ...(filter ? ['--filter', filter] : []),
      ],
      { cwd: application, env: rustEnvironment() },
    );
  } catch (error) {
    failures.push(error);
  } finally {
    for (const { fixture, suite, suffix } of fixtures) {
      await fixture.close();
      await writeFile(
        resolve(artifacts, `${suffix}-requests.json`),
        JSON.stringify(
          {
            origin: fixture.origin,
            requests: fixture.requests,
            writes: fixture.writes,
            unknown: fixture.unknown,
          },
          null,
          2,
        ),
      );
      try {
        assert.deepEqual(fixture.unknown, [], `${suffix}: unexpected HTTP traffic`);
        const searched = fixture.writes.filter(
          (write) => new URL(write.url, fixture.origin).pathname === '/api/v1/search/history',
        );
        if (['details', 'mismatch', 'late-detail'].includes(suite))
          fixture.assertReadOnly({ since: searched.length ? searched.at(-1).index + 1 : 0 });
        for (const write of fixture.writes) {
          const path = new URL(write.url, fixture.origin).pathname;
          assert(
            [
              '/api/v1/library/session',
              '/api/v1/library/operation',
              '/api/v1/play/release',
              '/api/v1/search/history',
            ].includes(path),
            `${suffix}: unexpected write`,
          );
          if (path === '/api/v1/search/history')
            assert.deepEqual(write.body, { action: 'add', query: '春山' });
          if (path === '/api/v1/library/session') assert.deepEqual(write.body, { owner_id: '' });
          if (path === '/api/v1/library/operation') {
            assert.equal(write.body.action, 'progress');
            assert(['101', '201'].includes(write.body.drama.series_id));
            assert(['1001', '1002', '2001', '2002'].includes(write.body.video_id));
            assert.equal(write.body.owner_id ?? '', '');
            assert(!write.body.drama.episodes);
          }
        }
      } catch (error) {
        failures.push(error);
      }
    }
  }
  if (failures.length)
    throw new AggregateError(failures, 'Seasons host or fixture traffic assertions failed');
}

if (import.meta.main) {
  const [suite, ...args] = process.argv.slice(2);
  if (['player', 'controls'].includes(suite)) await playerHost(suite, args[0]);
  else if (suite === 'media') await playerMediaHost(args[0]);
  else if (suite === 'detail-extras') await detailExtrasHost(args);
  else if (suite === 'rankings') await rankingsHost(args);
  else if (suite === 'seasons') await seasonsHost(args);
  else if (suite === 'titlebar') await runTitlebarHost();
  else if (suite === 'updates') await runDesktopUpdatesHost();
  else if (suite === 'smoke') await runEntrySmokeHost();
  else
    throw new Error(
      'Expected host-suite.mjs rankings|detail-extras|seasons|player|controls|media|titlebar|updates|smoke ...',
    );
}
