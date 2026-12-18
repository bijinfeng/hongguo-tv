import { readFile, access, rm, appendFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import {
  baseDoctor,
  cargo,
  executable,
  nativeTarget,
  nshDistribution,
  nsh,
  output,
  parallel,
  parseArgs,
  packageCargoEnv,
  packageSignArgs,
  pnpm,
  prepareNsh,
  nshSpec,
  products,
  root,
  run,
  runtimeConfig,
  runtimeMode,
  targets,
} from './process.mjs';
import { boundaries } from './boundaries.mjs';
import { entryMatrixOutput, selectJobsReport } from './ci-paths.mjs';
import { codegen } from './codegen.mjs';
import { checkI18n } from './i18n.mjs';
import { dev } from './dev.mjs';
import { checkNshDependencies } from './nsh-deps.mjs';
import { packageTvHost, tvAbi, tvHostEnvironment } from './tv-host.mjs';
import { checkReleaseVersion, readProductVersion } from './release.mjs';
import {
  findWindowsInstaller,
  requireInnoSetup,
  verifyWindowsInstaller,
} from './windows-installer.mjs';

const tvToolchain = JSON.parse(readFileSync(resolve(root, 'tooling/tv-toolchain.json'), 'utf8'));

function androidSdk() {
  return (
    process.env.ANDROID_HOME ||
    process.env.ANDROID_SDK_ROOT ||
    resolve(homedir(), process.platform === 'darwin' ? 'Library/Android/sdk' : 'Android/Sdk')
  );
}

function readRevision(file) {
  const text = readFileSync(file, 'utf8');
  return text.match(/^Pkg\.Revision\s*=\s*(.+)$/m)?.[1]?.trim() || 'unknown';
}

async function requireFile(file) {
  await access(file);
  return file;
}

const { command, target, entry } = parseArgs(process.argv.slice(2));
const selected = target ? [target] : targets;
/**
 * `dev` and `package` run and ship a product; the harness only exists to be tested, so asking
 * for it here is a mistake worth naming rather than a build nobody asked for.
 */
function requireProduct(command) {
  if (!target) throw new Error(`${command} requires --target desktop|tv`);
  if (!products.includes(target))
    throw new Error(`${command} needs a product target (${products.join('|')}), not ${target}`);
}
async function doctor({ requireDevice = true } = {}) {
  const results = baseDoctor();
  if (target === 'tv') {
    const sdk = androidSdk();
    const buildTools = resolve(sdk, 'build-tools', tvToolchain.android.buildTools);
    const ndk = resolve(sdk, 'ndk', tvToolchain.android.ndk);
    const checks = [
      [
        'jdk',
        () => {
          const version = output('java', ['-version']);
          const javac = output('javac', ['-version']);
          if (!version.includes(`"${tvToolchain.jdk.version}"`))
            throw new Error(`Expected JDK ${tvToolchain.jdk.version}`);
          return `${version}; ${javac}`;
        },
      ],
      ['adb', () => output('adb', ['version'])],
      [
        'tv-host',
        async () => {
          tvHostEnvironment();
          const wrapper = await readFile(
            resolve(root, 'apps/tv/android/gradle/wrapper/gradle-wrapper.properties'),
            'utf8',
          );
          if (!/^distributionSha256Sum=[a-f0-9]{64}$/m.test(wrapper))
            throw new Error('TV Gradle distribution checksum is missing');
          output('curl', ['--version']);
          output('unzip', ['-v']);
          return 'JDK 17, curl, unzip, pinned Gradle wrapper';
        },
      ],
      [
        'android-platform',
        async () => {
          const platform = resolve(sdk, 'platforms', tvToolchain.android.platform);
          await requireFile(resolve(platform, 'android.jar'));
          return `${platform} (${readRevision(resolve(platform, 'source.properties'))})`;
        },
      ],
      [
        'android-build-tools',
        async () => {
          for (const file of ['aapt2', 'zipalign', 'apksigner'])
            await requireFile(
              resolve(buildTools, process.platform === 'win32' ? `${file}.exe` : file),
            );
          return `${buildTools} (${readRevision(resolve(buildTools, 'source.properties'))})`;
        },
      ],
      [
        'android-ndk',
        async () => {
          await requireFile(resolve(ndk, 'source.properties'));
          return `${ndk} (${readRevision(resolve(ndk, 'source.properties'))})`;
        },
      ],
      [
        'rust-android-targets',
        () => {
          const installed = output(executable('rustup'), ['target', 'list', '--installed']).split(
            /\s+/,
          );
          const missing = tvToolchain.rustTargets.filter((name) => !installed.includes(name));
          if (missing.length) throw new Error(`Missing Rust targets: ${missing.join(', ')}`);
          return tvToolchain.rustTargets.join(', ');
        },
      ],
      [
        'nsh-android-runtime',
        async () => {
          const distribution = nshDistribution();
          const runtime = resolve(distribution, 'runtime', tvToolchain.nsh.runtime);
          const metadata = JSON.parse(
            await readFile(resolve(distribution, 'components', 'android.json'), 'utf8'),
          );
          if (
            `${metadata.version}` !== tvToolchain.nsh.version ||
            metadata.commit !== tvToolchain.nsh.commit
          )
            throw new Error(
              `Expected NSH Android runtime ${tvToolchain.nsh.version} (${tvToolchain.nsh.commit})`,
            );
          for (const file of [
            'classes.dex',
            'lib/arm64-v8a/libnsh.so',
            'lib/armeabi-v7a/libnsh.so',
            'lib/x86_64/libnsh.so',
          ])
            await requireFile(resolve(runtime, file));
          return `${runtime} (${metadata.version}, ${metadata.commit})`;
        },
      ],
    ];
    if (requireDevice)
      checks.push([
        'android-device',
        () => {
          const devices = output('adb', ['devices', '-l'])
            .split('\n')
            .filter((line) => /^\S+\s+device\b/.test(line));
          if (devices.length !== 1)
            throw new Error(`Expected exactly one ready device, found ${devices.length}`);
          return devices[0];
        },
      ]);
    for (const [name, check] of checks) {
      try {
        results.push({ name, ok: true, version: await check() });
      } catch (error) {
        results.push({ name, ok: false, error: error.message });
      }
    }
  }
  console.log(JSON.stringify({ target: target || 'portable', checks: results }, null, 2));
  if (results.some((result) => !result.ok))
    throw new Error('Toolchain prerequisites failed. See README.md.');
}
const fmt = async (check) => {
  await parallel([
    {
      name: 'Oxfmt',
      command: 'pnpm',
      options: { shell: process.platform === 'win32' },
      args: [
        'exec',
        'oxfmt',
        check ? '--check' : '--write',
        'apps',
        'packages',
        'app',
        'tooling',
        'scripts',
        'contracts',
        '.github/workflows',
        '.github/pull_request_template.md',
        '.vscode',
        'README.md',
        'AGENTS.md',
        'DESIGN.md',
        'THIRD_PARTY_NOTICES.md',
        // The four contracts live here now; without this the format gate stops covering them.
        'docs/**/*.md',
        'package.json',
        'pnpm-workspace.yaml',
        '.config/lefthook.yml',
        'renovate.json',
        'tsconfig.json',
        '.oxfmtrc.json',
        '.oxlintrc.json',
        '!**/.nsh/**',
        '!**/node_modules/**',
        '!**/runtime.generated.json',
        '!packages/contracts/src/generated.ts',
        '!contracts/openapi.json',
      ],
    },
    {
      name: 'Rustfmt',
      command: executable('cargo'),
      args: ['fmt', '--all', ...(check ? ['--', '--check'] : [])],
    },
  ]);
};
const lint = async () => {
  await pnpm([
    'exec',
    'oxlint',
    '--deny-warnings',
    'apps',
    'packages',
    'app',
    'tooling',
    'scripts',
  ]);
  await boundaries();
};
const fuzz = async () => {
  const channel = (await readFile(resolve(root, 'fuzz/rust-toolchain.toml'), 'utf8')).match(
    /^channel = "([^"]+)"/m,
  )[1];
  await cargo([`+${channel}`, 'fuzz', 'run', 'byte_range', '--', '-max_total_time=30']);
};
// NSH installs modules in a shared cache without locking. Let the first app finish
// before the others start; later failures must still be collected across all targets.
const check = async () => {
  // Clippy drives the same type-check pass, so a separate `cargo check` only compiles twice.
  await cargo(['clippy', '--locked', '--workspace', '--all-targets', '--', '-D', 'warnings']);
  for (const app of selected) await prepareNsh(app);
  await parallel(
    selected.map((app) => nshSpec('check', app)),
    { serialFirst: true },
  );
};
const build = async () => {
  await cargo(['build', '--locked', '--workspace']);
  for (const app of selected) await prepareNsh(app);
  await parallel(
    selected.map((app) => nshSpec('build', app)),
    { serialFirst: true },
  );
};
const test = async () => {
  await run(process.execPath, ['--test', 'tooling/test/*.test.mjs']);
  await cargo(['nextest', 'run', '--locked', '--workspace']);
  await cargo(['test', '--locked', '--workspace', '--doc']);
  // Fixtures, ports and temp storage are independent; only module-cache initialization is shared.
  for (const app of selected) await prepareNsh(app);
  await parallel(
    selected.map((app) => nshSpec('test', app)),
    { serialFirst: true },
  );
};

/** Run independent checks together, but wait for every task so one failure cannot hide another. */
const parallelTasks = async (tasks) => {
  const results = await Promise.all(
    tasks.map(async ([name, task]) => {
      const started = Date.now();
      try {
        await task();
        return { name, ok: true, seconds: (Date.now() - started) / 1000 };
      } catch (error) {
        return { name, ok: false, error, seconds: (Date.now() - started) / 1000 };
      }
    }),
  );
  for (const result of results)
    console.log(`${result.ok ? '✓' : '✗'} ${result.name} ${result.seconds.toFixed(1)}s`);
  const failed = results.filter((result) => !result.ok);
  for (const result of failed) console.error(`${result.name}: ${result.error.message}`);
  if (failed.length)
    throw new Error(`Failed tasks: ${failed.map((result) => result.name).join(', ')}`);
};

const verifyReadOnly = async () => {
  await parallelTasks([
    ['format', () => fmt(true)],
    ['lint', () => lint()],
    ['codegen', () => codegen(true)],
    ['i18n', () => checkI18n()],
    ['NSH dependencies', () => checkNshDependencies()],
    ['site check', () => pnpm(['check:site'])],
    ['site test', () => pnpm(['test:site'])],
    ['status web test', () => pnpm(['test:status-web'])],
  ]);
};

const verifyQuick = async () => {
  await doctor();
  await verifyReadOnly();
  const product = await checkReleaseVersion();
  console.log(JSON.stringify({ release: { ok: true, ...product } }));
  await run(process.execPath, ['--test', 'tooling/test/*.test.mjs']);
  if (target) {
    await check();
    return;
  }
  console.log(
    'verify:quick skipped cargo clippy and NSH checks; pass --target harness|desktop|tv to include them. Build and behavior suites never run in quick mode.',
  );
};
try {
  switch (command) {
    case 'doctor':
      await doctor();
      break;
    case 'setup':
      // Prepare a target for development: toolchain, runtime config, and the NSH checks that
      // read it. The workspace `cargo check` this used to run belongs to `pnpm check`, which
      // already runs clippy over the same targets — a cold 400s in CI for nothing.
      await doctor();
      for (const app of selected) {
        await runtimeConfig(app);
        await nsh('check', app);
      }
      console.log(
        'Workspace ready. pnpm setup:tools installs pinned Rust quality tools; pnpm hooks:install enables Git hooks.',
      );
      break;
    case 'setup:tools': {
      const tools = JSON.parse(await readFile(resolve(root, 'tooling/tools.json'), 'utf8'));
      for (const [name, version] of Object.entries(tools))
        await cargo(['install', '--locked', name, '--version', version]);
      await run(executable('rustup'), [
        'component',
        'add',
        'llvm-tools-preview',
        '--toolchain',
        '1.97.0',
      ]);
      break;
    }
    case 'prepare':
      // Writes the gitignored runtime config the app entry imports. CI calls this first: the
      // macOS behavior step runs `nsh test` directly and skips `nsh check`/`build` — the
      // commands that would otherwise write this file.
      for (const app of selected) await runtimeConfig(app);
      break;
    case 'dev':
      requireProduct('dev');
      await doctor();
      await dev(target, runtimeMode(target), entry);
      break;
    case 'api':
      await cargo([
        'run',
        '--locked',
        '-p',
        'hongguo-core-api',
        '--',
        '--data-dir',
        resolve(root, '.local/data/rust'),
      ]);
      break;
    case 'fmt':
      await fmt(false);
      break;
    case 'fmt:check':
      await fmt(true);
      break;
    case 'lint':
      await lint();
      break;
    case 'check':
      await check();
      break;
    case 'build':
      await build();
      break;
    case 'test:rust':
      await cargo(['nextest', 'run', '--locked', '--workspace']);
      await cargo(['test', '--locked', '--workspace', '--doc']);
      break;
    case 'test':
      await test();
      break;
    case 'fuzz':
      await fuzz();
      break;
    case 'verify':
      await doctor();
      await verifyReadOnly();
      await check();
      await build();
      await parallelTasks([
        ['tests', () => test()],
        ['site build', () => pnpm(['build:site'])],
      ]);
      break;
    case 'verify:quick':
      await verifyQuick();
      break;
    case 'security':
      await cargo(['deny', '--locked', '--config', 'tooling/deny.toml', 'check']);
      await pnpm(['audit', '--audit-level', 'moderate']);
      break;
    case 'ci:jobs': {
      // Writes `rust`, `desktop` and `tv` as GitHub Actions step outputs. Skipped jobs
      // can only come from paths whose reach is provably limited; anything else is the full
      // matrix, so a wrong guess fails safe towards running more.
      const report = await selectJobsReport({
        base: process.env.CI_BASE_SHA,
        head: process.env.CI_HEAD_SHA || 'HEAD',
        cwd: root,
      });
      const selection = report.selection;
      const outputs = Object.entries(selection).map(([name, needed]) => `${name}=${needed}`);
      // `entry` cannot branch on `matrix` in a job-level `if`, so its matrix is decided here.
      const matrix = entryMatrixOutput(selection, { event: process.env.GITHUB_EVENT_NAME });
      outputs.push(`entry=${matrix}`);
      if (process.env.GITHUB_OUTPUT)
        await appendFile(process.env.GITHUB_OUTPUT, `${outputs.join('\n')}\n`);
      console.log(
        JSON.stringify({
          ...selection,
          entry: matrix ? JSON.parse(matrix).include : [],
          paths: report.paths,
          reasons: report.reasons,
        }),
      );
      break;
    }
    case 'package':
      requireProduct('package');
      {
        const mode = runtimeMode(target);
        if (mode === 'http-preview' && !process.env.HONGGUO_CORE_ORIGIN)
          throw new Error('HTTP preview packages require explicit HONGGUO_CORE_ORIGIN');
        if (target === 'desktop' && process.platform === 'win32') {
          console.log(`Inno Setup compiler: ${await requireInnoSetup()}`);
        }
        await doctor({ requireDevice: false });
        await runtimeConfig(target, process.env.HONGGUO_CORE_ORIGIN, root, mode);
        const entry = mode === 't0' ? ['T0Probe.tsx'] : [];
        await nsh('check', target);
        await rm(resolve(root, 'apps', target, '.nsh/out'), { recursive: true, force: true });
        await nsh('build', target, entry);
        console.log(`Packaging ${target}: ${mode}`);
        await nsh(
          'package',
          target,
          [
            ...entry,
            '--target',
            nativeTarget(target),
            ...(target === 'tv' ? ['--abi', tvAbi()] : []),
            ...packageSignArgs(target),
          ],
          packageCargoEnv(target),
        );
        if (target === 'desktop' && process.platform === 'win32') {
          const entryFile = resolve(root, 'apps/desktop/nsh.json');
          const manifest = JSON.parse(await readFile(entryFile, 'utf8'));
          const product = await readProductVersion();
          const installer = await findWindowsInstaller(resolve(root, 'apps/desktop/.nsh/out'));
          const verified = await verifyWindowsInstaller({
            ...installer,
            appId: manifest.id,
            version: product.version,
          });
          console.log(`Windows installer: ${verified.setup}`);
        }
      }
      if (target === 'tv') await packageTvHost();
      break;
    default:
      throw new Error(`Unknown command: ${command || '(missing)'}`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
