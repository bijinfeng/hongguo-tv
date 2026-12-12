import { access, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { executable, root, run, rustEnvironment } from './process.mjs';

/**
 * Real desktop entry smoke. The native bridge owns private data_dir and the updater adapter can
 * consume a receipt at startup; this script refuses an implicit run so a fixture cannot be
 * mistaken for isolated native evidence.
 */
if (process.platform !== 'darwin') throw new Error('entry-smoke requires the macOS native host');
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
