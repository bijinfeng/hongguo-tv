import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { startCoreApi, stop } from './dev.mjs';
import { child, executable, output, root, rustEnvironment, wasmEnvironment } from './process.mjs';

/** Behavior uses headless; Web is reserved for development previews and explicit captures. */
export async function uiWeb({ command, target, port, browser, filter }) {
  const capture = command === 'capture';
  const selectedBrowser = browser
    ? { executable: resolve(root, browser), version: output(resolve(root, browser), ['--version']) }
    : undefined;
  const environment = {
    ...(command === 'test' ? rustEnvironment() : wasmEnvironment(rustEnvironment())),
    ...(command !== 'preview' && { CARGO_TARGET_DIR: resolve(root, 'apps/harness/target') }),
  };
  let core;
  let host;
  let closing = false;
  const close = async () => {
    if (closing) return;
    closing = true;
    const stopped = await Promise.allSettled([stop(host)]);
    const results = [...stopped, ...(await Promise.allSettled([...(core ? [core.close()] : [])]))];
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
    // Page suites read the real upstream through Rust. Keep their writes out of the developer's
    // `.local/data/rust` store so repeated runs start from the same anonymous state.
    const dataDir = resolve(
      root,
      command === 'preview' ? '.local/data/rust' : `.local/data/ui-${command}`,
    );
    if (command !== 'preview') await rm(dataDir, { recursive: true, force: true });
    core = await startCoreApi(`http://127.0.0.1:${port}`, {
      dataDir,
      loopbackOrigins: command !== 'preview',
    });
    if (closing) {
      await core.close();
      return;
    }
    const origin = core.origin;
    const failures = [];
    const products = target === 'all' ? ['desktop', 'tv'] : [target];
    for (const product of products) {
      const project = resolve(
        root,
        'apps/harness/.nsh',
        command === 'preview'
          ? `ui-${product}-live-${port}`
          : `ui-${product}${capture ? '-capture' : ''}`,
      );
      const artifacts = resolve(root, `artifacts/ui/${capture ? 'web' : 'headless'}`, product);
      const previewRemoteKeys = command === 'preview' && product === 'tv';
      await mkdir(project, { recursive: true });
      if (command !== 'preview') await rm(artifacts, { recursive: true, force: true });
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
            ...(command !== 'preview' && { rust: resolve(root, 'apps/harness', manifest.rust) }),
            dependencies: manifest.dependencies,
            theme: `../../../../packages/ui/theme${product === 'tv' ? '.tv' : ''}.json`,
            appearance: 'system',
            timeZones: ['Asia/Shanghai'],
            // The live preview renders real upstream artwork; the generated harness shares the
            // TV host's network policy, not a loopback-only allowlist.
            capabilities: { network: { hosts: ['*'] } },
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
      // The generated project is its own app root; NSH reads `locales/` beside its nsh.json.
      await rm(resolve(project, 'locales'), { recursive: true, force: true });
      await cp(resolve(root, 'apps/harness/locales'), resolve(project, 'locales'), {
        recursive: true,
      });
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
        ['Focus', 'FocusCompositions', '@hongguo/ui/preview/focus', true],
        ['Dates', 'CalendarChoices', '@hongguo/ui/preview/date-choice', false],
        ['Seasons', 'SeasonChoices', '@hongguo/ui/preview/season-choice', false],
        ['Rankings', 'RankingRows', '@hongguo/ui/preview/ranking-card', true],
        ['Remote', 'RemoteCompositions', '@hongguo/ui/preview/remote-compositions', true],
      ];
      for (const [file, component, module, targeted] of samples)
        await writeFile(
          resolve(project, `${file}.tsx`),
          `import {mount} from 'nsh';\nimport {UiTarget} from '@hongguo/ui';\nimport {${component}} from '${module}';\nmount(() => <UiTarget.Provider value={() => '${product}'}><${component}${targeted ? ` target="${product}"` : ''} /></UiTarget.Provider>);\n`,
        );
      if (command === 'preview') {
        console.log(`UI preview · ${product} · live Rust core · Web · http://127.0.0.1:${port}`);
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
      const tests = uiTestEntries(product, artifacts, {
        capture,
        includeCore: product === products[0],
      });
      const entries = Object.entries(tests);
      // Drop files from an earlier generation: a renamed or split suite must not keep running
      // from a stale file while the new ones run beside it.
      for (const name of await readdir(project))
        if (name.endsWith('.test.tsx')) await rm(resolve(project, name), { force: true });
      for (const [suite, source] of entries)
        await writeFile(resolve(project, `${suite}.test.tsx`), source);
      const runSuite = async ([suite]) => {
        try {
          const subprocess = child(
            executable('nsh'),
            [
              'test',
              `${suite}.test.tsx`,
              ...(capture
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
      // NSH writes bundles and runtime state for all these suites into the same project.
      for (const entry of entries) await runSuite(entry);
      await writeFile(
        resolve(artifacts, 'manifest.json'),
        JSON.stringify(
          {
            source: output('git', ['rev-parse', 'HEAD']),
            dirty: !!output('git', ['status', '--porcelain']),
            host: capture ? 'web' : 'headless',
            browser: selectedBrowser,
            product,
            command: `pnpm ui:${capture ? 'capture' : 'test'} --target ${product}${filter ? ` --filter ${JSON.stringify(filter)}` : ''}${selectedBrowser ? ` --browser ${JSON.stringify(selectedBrowser.executable)}` : ''}`,
            screenshots: (await readdir(artifacts)).filter((name) => name.endsWith('.png')).sort(),
            scope:
              'Production TSX against the real Rust API; explicit network stubs cover boundary states; no native IME, remote adapter or decoding acceptance.',
            failures: failures
              .filter((error) => error.message.startsWith(product + '/'))
              .map((error) => error.message),
          },
          null,
          2,
        ) + '\n',
      );
    }
    if (failures.length) throw new AggregateError(failures, 'UI suites failed');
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
  return `import {mount} from 'nsh';\nimport {App} from '@hongguo/app/${product}';\nimport {configureClient} from '@hongguo/core-client';\nimport logo from './logo.png';\nconfigureClient(${JSON.stringify(origin)});\nmount(() => <App logoMark={logo} />);\n`;
}

export function previewEntry(origin, product) {
  return `import {mount, signal, View, colorScheme, setColorScheme, setTheme} from 'nsh';
import {Button, Tabs, TabsList, TabsTrigger} from 'nsh-longbridge';
import {BusinessGallery} from '@hongguo/ui/preview';
import {App} from '@hongguo/app/testing/app';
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
  return `import {registerDateChoiceTests,registerRemoteCompositionTests} from '@hongguo/ui/testing';
import {registerFocusTests} from '@hongguo/ui/testing/focus';
import {registerSeasonChoiceTests} from '@hongguo/ui/testing/season-choice';
import {registerRankingCardTests} from '@hongguo/ui/testing/ranking-card';
registerDateChoiceTests('./Dates.tsx','${product}');
registerSeasonChoiceTests('./Seasons.tsx','${product}');
registerRankingCardTests('./Rankings.tsx','${product}');
registerRemoteCompositionTests('./Remote.tsx',{target:'${product}'});
registerFocusTests('./Focus.tsx','${product}');
`;
}

/** Focused English layout screenshots and legible empty/error states for both product targets. */
export function localizationSweepEntry(product, artifacts) {
  return `import { registerLocalizationSweep } from '@hongguo/app/testing/visual-sweep';\nregisterLocalizationSweep('${product}', './App.tsx', ${JSON.stringify(artifacts)});\n`;
}

export function uiTestEntries(product, artifacts, { capture = false, includeCore = true } = {}) {
  if (capture)
    return {
      ...sweepTestEntries(product, artifacts),
      LocalizationEn: localizationSweepEntry(product, artifacts),
      Preview: previewTestEntry(product, artifacts),
    };
  return {
    Business: businessTestEntry(product),
    Pages:
      product === 'tv'
        ? `import { registerVisualSweep } from '@hongguo/app/testing/visual-sweep';\nregisterVisualSweep('./App.tsx', undefined, { scheme: 'light' });\n`
        : `import { registerDesktopVisualSweep } from '@hongguo/app/testing/visual-sweep';\nregisterDesktopVisualSweep('./App.tsx', undefined, { width: 1440, height: 1000, colorScheme: 'light' });\n`,
    LocalizationEn: localizationSweepEntry(product),
    ...sharedTestEntries(product, { includeCore }),
  };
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
 * The mode is `shared`: the `native` declarations belong to each app's own entry, also headless
 * by default. Target-independent state runs once; product compositions retain both layouts.
 */
export function sharedTestEntries(product, { includeCore = true } = {}) {
  const preview = './SuitePreview.tsx';
  const app = './App.tsx';
  return {
    SharedApplication: `import { registerApplicationTests } from '@hongguo/app/testing';\nregisterApplicationTests('${product}', '${app}', undefined, 'shared');\n`,
    SharedBrowsing: `import {
  registerBrowsingTests,
  registerAccountTests,
  registerSettingsTests,
  registerTitleBarTests,
  registerTopbarTests,
  registerTargetShellTests,
} from '@hongguo/app/testing';
registerBrowsingTests('${product}', '${app}', '${preview}', 'shared');
registerAccountTests('${product}', '${app}', { mode: 'shared' });
registerSettingsTests('${product}', '${app}', 'shared');
registerTargetShellTests('${product}', '${app}', 'shared');
${product === 'desktop' ? `registerTitleBarTests('${preview}', 'shared');\nregisterTopbarTests('${app}', 'shared');\n` : ''}
`,
    ...(includeCore
      ? {
          SharedCore: `import {
  registerCalendarTests,
  registerCalendarBackTests,
  registerRankingsTests,
  registerNativeStartupTests,
  registerLibraryLifecycleTests,
  registerDiagnosticsTests,
  registerLibraryTests,
  registerPlaybackTests,
  registerWatchStatisticsTests,
  registerUpdateTests,
} from '@hongguo/app/testing';
import { registerSeasonsTests } from '@hongguo/app/testing/seasons';
import { registerSeasonDetailTests } from '@hongguo/app/testing/season-detail';
import { registerNotificationsStateTests } from '@hongguo/app/testing/notifications-state-tests';
import { registerReservationStateTests } from '@hongguo/app/testing/reservations-state-tests';
import { registerCategoryTests } from '@hongguo/app/testing/category';
registerCalendarTests('${preview}', 'shared');
registerCalendarBackTests('${preview}');
registerRankingsTests('${preview}', 'shared');
registerNativeStartupTests('${preview}');
registerLibraryLifecycleTests('${preview}');
registerDiagnosticsTests();
registerLibraryTests('${preview}');
registerPlaybackTests();
registerWatchStatisticsTests();
registerUpdateTests('${preview}');
registerSeasonsTests('${preview}', 'shared');
registerSeasonDetailTests('${preview}', 'shared');
registerNotificationsStateTests('${preview}');
registerReservationStateTests('${preview}');
registerCategoryTests('${preview}', 'shared');
`,
        }
      : {}),
    SharedLocalization: `import { registerLocalizationTests } from '@hongguo/app/testing';\nregisterLocalizationTests('${product}', '${app}', 'shared');\n`,
    ...(product === 'tv'
      ? {
          SharedLayout: `import { registerLayoutContractTests } from '@hongguo/app/testing';\nregisterLayoutContractTests('${app}', 'shared');\n`,
        }
      : {}),
    SharedSeasons: `import { registerSeasonPickerTests } from '@hongguo/app/testing/season-picker';
import { registerDetailExtrasStateTests } from '@hongguo/app/testing/detail-extras-state-tests';
import { registerHistoryManagementTests } from '@hongguo/app/testing/history-management';
registerSeasonPickerTests('${preview}', '${product}', 'shared');
registerDetailExtrasStateTests('${preview}', '${product}', 'shared');
registerHistoryManagementTests('${preview}', '${product}', undefined, 'shared');
`,
  };
}
