import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, request as httpRequest } from 'node:http';
import { browsingFixture } from './browsing-fixture.mjs';
import { calendarFixture } from './calendar-fixture.mjs';
import { radarFixture } from './radar-fixture.mjs';
import { closeFixtureServer } from './fixture-server.mjs';
import { startCoreApi, stop } from './dev.mjs';
import { child, executable, output, root, rustEnvironment } from './process.mjs';
import { wasmEnvironment } from './wasm-environment.mjs';

/** All UI work uses the NSH Web host; target identifies the product layout only. */
export async function uiWeb({ command, target, port, data = 'fixture', browser }) {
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
      await writeFile(resolve(project, 'Preview.tsx'), previewEntry(origin, product));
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
        Pages: `import {${product === 'tv' ? 'registerVisualSweep' : 'registerDesktopVisualSweep'}} from '@hongguo/app/testing/visual-sweep';\n${product === 'tv' ? 'registerVisualSweep' : 'registerDesktopVisualSweep'}('./App.tsx', ${JSON.stringify(artifacts)});\n`,
        Preview: previewTestEntry(product, artifacts),
      };
      for (const [suite, source] of Object.entries(tests)) {
        await writeFile(resolve(project, `${suite}.test.tsx`), source);
        try {
          host = child(
            executable('nsh'),
            [
              'test',
              `${suite}.test.tsx`,
              '--target',
              'web',
              ...(selectedBrowser ? ['--browser', selectedBrowser.executable] : []),
            ],
            {
              cwd: project,
              env: environment,
            },
          );
          await host.done;
        } catch (error) {
          if (closing) return;
          failures.push(new Error(`${product}/${suite}: ${error.message}`));
        }
      }
      await writeFile(
        resolve(artifacts, 'manifest.json'),
        JSON.stringify(
          {
            source: output('git', ['rev-parse', 'HEAD']),
            dirty: !!output('git', ['status', '--porcelain']),
            host: 'web',
            browser: selectedBrowser,
            product,
            command: `pnpm ui:test --target ${product}`,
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
registerComponentTests('./Gallery.tsx', {target:'${product}',host:'web'});
registerOverlayTests('./Gallery.tsx', {target:'${product}',host:'web'});
registerDateChoiceTests('./Dates.tsx','${product}');
registerSeasonChoiceTests('./Seasons.tsx','${product}');
registerRankingCardTests('./Rankings.tsx','${product}');
registerRadarTableTests('./Radar.tsx','${product}');
`;
}
