import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, request as httpRequest } from 'node:http';
import { cpus } from 'node:os';
import { browsingFixture } from './browsing-fixture.mjs';
import { calendarFixture } from './calendar-fixture.mjs';
import { radarFixture } from './radar-fixture.mjs';
import { closeFixtureServer } from './fixture-server.mjs';
import { startCoreApi, stop } from './dev.mjs';
import { child, executable, output, root, rustEnvironment } from './process.mjs';
import { wasmEnvironment } from './wasm-environment.mjs';

/** All UI work uses the NSH Web host; target identifies the product layout only. */
export async function uiWeb({ command, target, port, data = 'fixture', browser, filter }) {
  if (command === 'test' && data !== 'fixture') throw new Error('ui:test requires fixture data');
  const selectedBrowser = browser
    ? { executable: resolve(root, browser), version: output(resolve(root, browser), ['--version']) }
    : undefined;
  const environment = wasmEnvironment(rustEnvironment());
  const fixtures = [];
  let proxy;
  let core;
  let host;
  let closing = false;
  const close = async () => {
    if (closing) return;
    closing = true;
    const stopped = await Promise.allSettled([stop(host)]);
    const results = [
      ...stopped,
      ...(await Promise.allSettled([
        ...(core ? [core.close()] : []),
        ...(proxy ? [closeFixtureServer(proxy)] : []),
        ...fixtures.map((fixture) => fixture.close()),
      ])),
    ];
    const errors = results.filter((result) => result.status === 'rejected');
    if (errors.length)
      throw new AggregateError(
        errors.map((error) => error.reason),
        'UI cleanup failed',
      );
  };
  const onSignal = () => {
    process.exitCode = 1;
    void close().catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  try {
    let origin;
    if (data === 'live') {
      core = await startCoreApi(`http://127.0.0.1:${port}`);
      if (closing) {
        await core.close();
        return;
      }
      origin = core.origin;
    } else {
      const browsing = await browsingFixture({ feed: true });
      fixtures.push(browsing);
      const calendar = await calendarFixture();
      fixtures.push(calendar);
      const radar = await radarFixture();
      fixtures.push(radar);
      const routes = [
        { matches: /^\/api\/v1\/lists\/(?:calendar|new)(?:\?|$)/, origin: calendar.origin },
        { matches: /^\/api\/v1\/(?:lists\/rank|radar)(?:\?|$)/, origin: radar.origin },
        // These synthetic identities belong only to the rankings fixture. Browsing owns
        // the shared detail path for its own IDs, including the overlapping drama 201.
        { matches: /^\/api\/v1\/actors\/works\?actor_id=(?:101|202)$/, origin: radar.origin },
        {
          matches:
            /^\/api\/v1\/series\/(?:detail|seasons)\?series_id=(?:101|102|5[0-4]\d|55[01]|90[12])(?:&|$)/,
          origin: radar.origin,
        },
      ];
      proxy = createServer(async (request, response) => {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        const origin = routes.find((route) => route.matches.test(request.url)).origin;
        const upstream = httpRequest(
          new URL(request.url, origin),
          { method: request.method, headers: request.headers },
          (reply) => {
            response.writeHead(reply.statusCode, reply.headers);
            reply.pipe(response);
          },
        );
        upstream.on('error', () => {
          response.writeHead(502);
          response.end();
        });
        upstream.end(chunks.length ? Buffer.concat(chunks) : undefined);
      });
      // All routes not owned by calendar or radar belong to the shared browsing fixture.
      routes.push({ matches: /./, origin: browsing.origin });
      await new Promise((done, reject) => {
        proxy.once('error', reject);
        proxy.listen(0, '127.0.0.1', done);
      });
      origin = `http://127.0.0.1:${proxy.address().port}`;
    }
    const failures = [];
    const products = target === 'all' ? ['desktop', 'tv'] : [target];
    for (const product of products) {
      const project = resolve(
        root,
        'apps/harness/.nsh',
        command === 'preview' ? `ui-${product}-${data}-${port}` : `ui-${product}`,
      );
      const artifacts = resolve(root, 'artifacts/ui/web', product);
      const previewRemoteKeys = command === 'preview' && product === 'tv';
      await mkdir(project, { recursive: true });
      if (command === 'test') await rm(artifacts, { recursive: true, force: true });
      await mkdir(artifacts, { recursive: true });
      const manifest = JSON.parse(await readFile(resolve(root, 'apps/harness/nsh.json'), 'utf8'));
      await writeFile(
        resolve(project, 'nsh.json'),
        JSON.stringify(
          {
            name: '红果 UI',
            id: `dev.hongguo.ui.${product}`,
            version: '0.0.0',
            build: 1,
            dependencies: manifest.dependencies,
            theme: `../../../../packages/ui/theme${product === 'tv' ? '.tv' : ''}.json`,
            appearance: 'system',
            capabilities: { network: { hosts: ['127.0.0.1'] } },
            ...(previewRemoteKeys && { web: { host: 'tv-preview-keys.mjs' } }),
          },
          null,
          2,
        ) + '\n',
      );
      await writeFile(
        resolve(project, 'tsconfig.json'),
        JSON.stringify(
          { extends: './.nsh/tsconfig.json', include: ['**/*.ts', '**/*.tsx'] },
          null,
          2,
        ) + '\n',
      );
      // Keep transitive icon dependencies on the same resolved versions as the app.
      await cp(resolve(root, 'apps/harness/nsh.lock'), resolve(project, 'nsh.lock'));
      await writeFile(
        resolve(project, 'logo.png'),
        await readFile(resolve(root, 'apps/harness/assets/hongguo-logo.png')),
      );
      for (const layout of ['desktop', 'tv'])
        await writeFile(
          resolve(project, `${layout}-theme.json`),
          await readFile(resolve(root, `packages/ui/theme${layout === 'tv' ? '.tv' : ''}.json`)),
        );
      await writeFile(resolve(project, 'App.tsx'), pageEntry(origin, product));
      if (previewRemoteKeys)
        await cp(
          new URL('./tv-preview-keys.mjs', import.meta.url),
          resolve(project, 'tv-preview-keys.mjs'),
        );
      await writeFile(resolve(project, 'Preview.tsx'), previewEntry(origin, product));
      // The shared suites mount the app's own preview page; copying it keeps one page per app
      // instead of one per suite. Its logo asset is the only file it reads relatively.
      await writeFile(
        resolve(project, 'SuitePreview.tsx'),
        await readFile(resolve(root, `apps/${product}/Preview.tsx`)),
      );
      await mkdir(resolve(project, 'assets'), { recursive: true });
      await writeFile(
        resolve(project, 'assets/hongguo-logo.png'),
        await readFile(resolve(root, `apps/${product}/assets/hongguo-logo.png`)),
      );
      const samples = [
        ['Gallery', 'ComponentGallery', '@hongguo/ui/testing/gallery', true],
        ['Dates', 'CalendarChoices', '@hongguo/ui/preview/date-choice', false],
        ['Seasons', 'SeasonChoices', '@hongguo/ui/preview/season-choice', false],
        ['Rankings', 'RankingRows', '@hongguo/ui/preview/ranking-card', true],
        ['Radar', 'RadarTables', '@hongguo/ui/preview/radar-table', true],
      ];
      for (const [file, component, module, targeted] of samples)
        await writeFile(
          resolve(project, `${file}.tsx`),
          `import {mount} from 'nsh';\nimport {${component}} from '${module}';\nmount(() => <${component}${targeted ? ` target="${product}"` : ''} />);\n`,
        );
      if (command === 'preview') {
        console.log(
          `UI preview · ${product} · ${data === 'live' ? 'live Rust core' : 'synthetic data'} · Web · http://127.0.0.1:${port}`,
        );
        host = child(
          executable('nsh'),
          ['run', 'Preview.tsx', '--target', 'web', '--port', String(port)],
          { cwd: project, env: environment },
        );
        await Promise.race([
          host.done,
          ...(core
            ? [
                core.done.then(() => {
                  throw new Error('Rust API stopped unexpectedly');
                }),
              ]
            : []),
        ]);
        continue;
      }
      const tests = {
        Business: businessTestEntry(product),
        ...sweepTestEntries(product, artifacts),
        Preview: previewTestEntry(product, artifacts),
        ...sharedTestEntries(product),
      };
      // Only the screenshot and visual-sweep suites need a real browser. The behavior suites
      // run on the headless engine, which is 50-100x faster per test (3.7s vs 4m31s for the
      // same 120 declarations) and needs no browser at all; the Web host stays for what only
      // it can prove. Files run concurrently because they share no mutable state: each test
      // opens its own app and artifacts are written by name.
      const browserSuites = (suite) => suite.startsWith('Pages') || suite === 'Preview';
      // Screenshot files are the long pole and each drives its own browser page, so the limit
      // follows the machine: a 2-core CI runner keeps to 2, a workstation opens more.
      const concurrency = Math.max(2, Math.min(4, cpus().length));
      const entries = Object.entries(tests);
      // Drop files from an earlier generation: a renamed or split suite must not keep running
      // from a stale file while the new ones run beside it.
      for (const name of await readdir(project))
        if (name.endsWith('.test.tsx')) await rm(resolve(project, name), { force: true });
      for (const [suite, source] of entries)
        await writeFile(resolve(project, `${suite}.test.tsx`), source);
      const runSuite = async ([suite]) => {
        const browser = browserSuites(suite);
        try {
          const subprocess = child(
            executable('nsh'),
            [
              'test',
              `${suite}.test.tsx`,
              ...(browser
                ? [
                    '--target',
                    'web',
                    ...(selectedBrowser ? ['--browser', selectedBrowser.executable] : []),
                  ]
                : []),
              ...(filter ? ['--filter', filter] : []),
            ],
            {
              cwd: project,
              env: environment,
            },
          );
          await subprocess.done;
        } catch (error) {
          if (closing) return;
          failures.push(new Error(`${product}/${suite}: ${error.message}`));
        }
      };
      // NSH installs modules and initializes its Web runtime in a shared cache.
      // Finish one browser suite before the others can build against a cold cache.
      const warmup = entries.find(([suite]) => browserSuites(suite));
      if (warmup) await runSuite(warmup);
      const remaining = entries.filter((entry) => entry !== warmup);
      for (let index = 0; index < remaining.length; index += concurrency)
        await Promise.all(remaining.slice(index, index + concurrency).map(runSuite));
      await writeFile(
        resolve(artifacts, 'manifest.json'),
        JSON.stringify(
          {
            source: output('git', ['rev-parse', 'HEAD']),
            dirty: !!output('git', ['status', '--porcelain']),
            host: 'web',
            browser: selectedBrowser,
            product,
            command: `pnpm ui:test --target ${product}${filter ? ` --filter ${JSON.stringify(filter)}` : ''}`,
            screenshots: (await readdir(artifacts)).filter((name) => name.endsWith('.png')).sort(),
            scope:
              'Production TSX, synthetic HTTP and app-owned combinations; no native IME, remote adapter, decoding or real-data acceptance.',
            failures: failures
              .filter((error) => error.message.startsWith(product + '/'))
              .map((error) => error.message),
          },
          null,
          2,
        ) + '\n',
      );
    }
    if (failures.length) throw new AggregateError(failures, 'UI Web suites failed');
  } catch (error) {
    if (!closing) throw error;
  } finally {
    await close();
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  }
}

export function previewTestEntry(product, artifacts) {
  return `import {expect,open,test} from 'nsh/test';
test('preview switches product layout, business examples and appearance', async () => {
  const app=await open('./Preview.tsx',{width:1440,height:1000,network:'live',reducedMotion:true});
  try {
    await app.waitFor('id:app-${product}');
    await app.press('role:radio[${product === 'tv' ? '桌面' : 'TV'}]');
    await app.waitFor('id:app-${product === 'tv' ? 'desktop' : 'tv'}');
    await app.press('role:tab[业务组合]');
    await app.waitFor('id:business-gallery');
    await app.press('role:button[日期]');
    await app.waitFor('id:date-choice-inline');
    // App settings restore the saved/system appearance after mounting.
    if (app.shows('role:button[浅色]')) await app.press('role:button[浅色]');
    await app.waitFor('role:button[深色]');
    const lightBackground=app.viewStyle('id:business-gallery')?.backgroundColor;
    expect(lightBackground).not.toBeUndefined();
    await app.screenshot(${JSON.stringify(resolve(artifacts, 'preview-business-light.png'))});
    await app.press('role:button[深色]');
    await app.waitFor('role:button[浅色]');
    expect(app.shows('id:business-gallery')).toBe(true);
    const background=app.viewStyle('id:business-gallery')?.backgroundColor;
    expect(background).not.toBeUndefined();
    expect(background).not.toBe(lightBackground);
    await app.screenshot(${JSON.stringify(resolve(artifacts, 'preview-business-dark.png'))});
    await app.press('role:tab[页面]');
    await app.waitFor('id:app-${product === 'tv' ? 'desktop' : 'tv'}');
    await app.waitFor('role:button[浅色]');
    expect(app.viewStyle('id:app-${product === 'tv' ? 'desktop' : 'tv'}')?.backgroundColor).toBe(background);
    await app.screenshot(${JSON.stringify(resolve(artifacts, 'preview-page-dark.png'))});
  } finally {app.dispose();}
});
`;
}

export function pageEntry(origin, product) {
  return `import {mount} from 'nsh';\nimport {App} from '@hongguo/app';\nimport {configureClient} from '@hongguo/core-client';\nimport logo from './logo.png';\nconfigureClient(${JSON.stringify(origin)});\nmount(() => <App target="${product}" logoMark={logo} />);\n`;
}

export function previewEntry(origin, product) {
  return `import {mount, signal, View, colorScheme, setColorScheme, setTheme} from 'nsh';
import {Button, Tabs, TabsList, TabsTrigger} from 'nsh-longbridge';
import {BusinessGallery} from '@hongguo/ui/preview';
import {App} from '@hongguo/app';
import {configureClient} from '@hongguo/core-client';
import logo from './logo.png';
import desktopTheme from './desktop-theme.json';
import tvTheme from './tv-theme.json';
configureClient(${JSON.stringify(origin)});
setTheme({cssVars: ${product === 'tv' ? 'tvTheme' : 'desktopTheme'}.cssVars});
const product = signal<'desktop'|'tv'>('${product}');
const surface = signal('pages');
mount(() => <View class="flex-1 min-h-0 bg-background">
  <View testID="preview-toolbar" class="flex-row flex-wrap items-center justify-between gap-4 px-4 py-2 border-b border-border">
    <Tabs value={surface()} onChange={({value}) => surface.set(value)}>
      <TabsList size="sm" accessibilityLabel="预览内容">
        <TabsTrigger value="pages">页面</TabsTrigger>
        <TabsTrigger value="business">业务组合</TabsTrigger>
      </TabsList>
    </Tabs>
    <View class="flex-row items-center gap-3">
      <Tabs value={product()} onChange={({value}) => {setTheme({cssVars:(value==='tv'?tvTheme:desktopTheme).cssVars});product.set(value as 'desktop'|'tv');}}>
        <TabsList size="sm" role="radiogroup" accessibilityLabel="产品布局">
          <TabsTrigger value="desktop">桌面</TabsTrigger>
          <TabsTrigger value="tv">TV</TabsTrigger>
        </TabsList>
      </Tabs>
      <Button size="sm" variant="outline" onPress={() => setColorScheme(colorScheme()==='light'?'dark':'light')}>{colorScheme()==='light'?'深色':'浅色'}</Button>
    </View>
  </View>
  <Each of={[product()]} key={(value) => value}>{(value) => <View class="flex-1 min-h-0">
    <View class={surface()==='pages'?'flex-1 min-h-0':'hidden'}><App target={value()} logoMark={logo} /></View>
    <View class={surface()==='business'?'flex-1 min-h-0':'hidden'}><BusinessGallery target={value()} /></View>
  </View>}</Each>
</View>);
`;
}

export function businessTestEntry(product) {
  return `import {registerComponentTests,registerOverlayTests,registerDateChoiceTests} from '@hongguo/ui/testing';
import {registerSeasonChoiceTests} from '@hongguo/ui/testing/season-choice';
import {registerRankingCardTests} from '@hongguo/ui/testing/ranking-card';
import {registerRadarTableTests} from '@hongguo/ui/testing/radar-table';
registerComponentTests('./Gallery.tsx', {target:'${product}'});
registerOverlayTests('./Gallery.tsx', {target:'${product}'});
registerDateChoiceTests('./Dates.tsx','${product}');
registerSeasonChoiceTests('./Seasons.tsx','${product}');
registerRankingCardTests('./Rankings.tsx','${product}');
registerRadarTableTests('./Radar.tsx','${product}');
`;
}

/** The screenshot sweep, one file per viewport and appearance so the runner parallelizes them. */
export function sweepTestEntries(product, artifacts) {
  const entry = './App.tsx';
  if (product === 'tv')
    return Object.fromEntries(
      ['light', 'dark'].map((scheme) => [
        `Pages-${scheme}`,
        `import { registerVisualSweep } from '@hongguo/app/testing/visual-sweep';\nregisterVisualSweep('${entry}', ${JSON.stringify(artifacts)}, { scheme: '${scheme}' });\n`,
      ]),
    );
  return Object.fromEntries(
    [
      [1180, 780],
      [1440, 1000],
    ].flatMap(([width, height]) =>
      ['light', 'dark'].map((colorScheme) => [
        `Pages-${width}-${colorScheme}`,
        `import { registerDesktopVisualSweep } from '@hongguo/app/testing/visual-sweep';\nregisterDesktopVisualSweep('${entry}', ${JSON.stringify(artifacts)}, { width: ${width}, height: ${height}, colorScheme: '${colorScheme}' });\n`,
      ]),
    ),
  );
}

/**
 * The shared page suites, split so `nsh test` can run the files in parallel. Each file names the
 * app's single preview page and the product layout. They run on the headless engine: only the
 * screenshot suites need Chromium, and a headless run needs no browser at all.
 *
 * The mode is `shared`: the `native` declarations belong to each app's own entry, which runs
 * them on the native host. A local `nsh test` in `apps/*` is `all`, so it still covers both.
 */
export function sharedTestEntries(product) {
  const preview = './SuitePreview.tsx';
  const app = './App.tsx';
  return {
    SharedApplication: `import { registerApplicationTests } from '@hongguo/app/testing';\nregisterApplicationTests('${product}', '${app}', undefined, 'shared');\n`,
    SharedBrowsing: `import {
  registerBrowsingTests,
  registerAccountTests,
  registerSettingsTests,
  registerLibraryTests,
  registerPlaybackTests,
  registerWatchStatisticsTests,
  registerTitleBarTests,
  registerTopbarTests,
  registerTargetShellTests,
} from '@hongguo/app/testing';
registerBrowsingTests('${product}', '${app}', '${preview}', 'shared');
registerAccountTests('${product}', '${app}', { mode: 'shared' });
registerSettingsTests('${product}', '${app}', 'shared');
registerLibraryTests('${preview}');
registerPlaybackTests();
registerWatchStatisticsTests();
registerTargetShellTests('${product}', '${app}', 'shared');
${product === 'desktop' ? `registerTitleBarTests('${preview}', 'shared');\nregisterTopbarTests('${app}', 'shared');\n` : ''}
`,
    SharedCalendar: `import { registerCalendarTests, registerCalendarBackTests } from '@hongguo/app/testing';\nimport { registerCategoryTests } from '@hongguo/app/testing/category';\nregisterCalendarTests('${preview}', 'shared');\nregisterCalendarBackTests('${preview}');\nregisterCategoryTests('${preview}', 'shared');\n`,
    SharedRankings: `import { registerRankingsTests } from '@hongguo/app/testing';\nimport { registerRadarTests } from '@hongguo/app/testing/radar';\nregisterRankingsTests('${preview}', 'shared');\nregisterRadarTests('${preview}', 'shared');\n`,
    SharedSeasons: `import { registerSeasonsTests } from '@hongguo/app/testing/seasons';
import { registerSeasonDetailTests } from '@hongguo/app/testing/season-detail';
import { registerSeasonPickerTests } from '@hongguo/app/testing/season-picker';
import { registerDetailExtrasStateTests } from '@hongguo/app/testing/detail-extras-state-tests';
import { registerHistoryManagementTests } from '@hongguo/app/testing/history-management';
import { registerNotificationsStateTests } from '@hongguo/app/testing/notifications-state-tests';
import { registerReservationStateTests } from '@hongguo/app/testing/reservations-state-tests';
registerSeasonsTests('${preview}', 'shared');
registerSeasonDetailTests('${preview}', 'shared');
registerSeasonPickerTests('${preview}', '${product}', 'shared');
registerDetailExtrasStateTests('${preview}', '${product}', 'shared');
registerHistoryManagementTests('${preview}', '${product}', undefined, 'shared');
registerNotificationsStateTests('${preview}');
registerReservationStateTests('${preview}');
`,
  };
}
