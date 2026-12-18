import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nsh, nshVersion, output, root, run } from './process.mjs';

const STRICT_VERIFICATION = '--dependency-verification=strict';
const WRITER_PREFIX = '--write-verification-';
const VERIFICATION_PREFIX = '--dependency-verification=';

/**
 * Add the repository's non-negotiable Gradle dependency verification mode to every TV build.
 *
 * This is an argument builder rather than a Gradle-specific environment variable so the same
 * policy covers normal tooling runners and the cancellable acceptance-command wrapper.
 */
export function tvGradleArgs(args = []) {
  if (!Array.isArray(args)) throw new TypeError('Gradle arguments must be an array');
  const values = args.map((arg) => String(arg));
  const passthrough = [];
  for (let index = 0; index < values.length; index += 1) {
    const arg = values[index];
    if (arg.startsWith(WRITER_PREFIX))
      throw new Error('TV Gradle builds cannot modify dependency verification metadata');
    if (arg === '--dependency-verification') {
      if (values[index + 1] !== 'strict')
        throw new Error('TV Gradle builds require strict dependency verification');
      index += 1;
      continue;
    }
    if (arg.startsWith(VERIFICATION_PREFIX)) {
      if (arg !== STRICT_VERIFICATION)
        throw new Error('TV Gradle builds require strict dependency verification');
      continue;
    }
    passthrough.push(arg);
  }
  return [STRICT_VERIFICATION, ...passthrough];
}

/** Run one TV Gradle invocation with strict dependency verification. */
export async function runTvGradle(command, args = [], options = {}) {
  await run(command, tvGradleArgs(args), options);
}

export function tvHostEnvironment() {
  const androidHome =
    process.env.ANDROID_HOME ||
    process.env.ANDROID_SDK_ROOT ||
    resolve(homedir(), process.platform === 'darwin' ? 'Library/Android/sdk' : 'Android/Sdk');
  const javaHome =
    process.env.TV_JAVA_HOME ||
    (process.platform === 'darwin' &&
    existsSync('/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home')
      ? '/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home'
      : process.env.JAVA_HOME);
  const java = javaHome
    ? resolve(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')
    : 'java';
  if (!output(java, ['-version']).includes('"17.'))
    throw new Error('The TV Gradle host requires JDK 17; set TV_JAVA_HOME.');
  return {
    ...process.env,
    ANDROID_HOME: androidHome,
    ...(javaHome ? { JAVA_HOME: javaHome } : {}),
  };
}

export function tvBuildType(env = process.env) {
  const buildType = env.HONGGUO_TV_BUILD_TYPE || 'debug';
  if (buildType !== 'debug' && buildType !== 'release')
    throw new Error('HONGGUO_TV_BUILD_TYPE must be debug or release');
  return buildType;
}

/**
 * The ABIs this build carries. The release record ships arm64-v8a; an x86_64 workstation cannot
 * run an arm64 emulator at all (the Android emulator refuses cross-architecture guests), so a
 * local run needs an x86_64 build. `HONGGUO_TV_ABI` selects one without touching the committed
 * release policy, which is why this is an override rather than a second abis entry.
 */
export function tvAbi(env = process.env) {
  const abi = env.HONGGUO_TV_ABI;
  if (abi === undefined || abi === '') return 'arm64-v8a';
  if (!['arm64-v8a', 'x86_64'].includes(abi))
    throw new Error('HONGGUO_TV_ABI must be arm64-v8a or x86_64');
  return abi;
}

/** Every ABI the generated Android host stages, in build order. */
export function tvAbis() {
  return [tvAbi()];
}

/**
 * The Android API the acceptance host expects. The release host is API 34; x86_64 workstations
 * only get a 64-bit TV image at API 36, so a local x86_64 run declares that instead of pretending
 * to be 34. Set together with `HONGGUO_TV_ABI`, never on its own.
 */
export function tvApiLevel(env = process.env) {
  const api = env.HONGGUO_TV_API;
  if (api === undefined || api === '') return tvAbi(env) === 'x86_64' ? '36' : '34';
  if (!['34', '36'].includes(api)) throw new Error('HONGGUO_TV_API must be 34 or 36');
  return api;
}

/** The AVD the acceptance suites expect for the ABI this build selected. */
export function tvAvdName(env = process.env) {
  return tvAbi(env) === 'x86_64' ? 'hongguo-tv-api36-x86_64' : 'hongguo-tv-api34-arm64';
}

/** Restores the value returned by `settings get system font_scale`, including an unset value. */
export function fontScaleRestoreArgs(value) {
  return [
    'shell',
    'settings',
    value === 'null' ? 'delete' : 'put',
    'system',
    'font_scale',
    ...(value === 'null' ? [] : [value]),
  ];
}

export function tvAcceptanceProfiles(selected = 'standard', extraLarge = false) {
  const profiles = [
    { name: 'light', night: 'no', font: '1.0' },
    { name: 'dark', night: 'yes', font: '1.0' },
    { name: 'large-text', night: 'yes', font: '1.3' },
    ...(extraLarge ? [{ name: 'extra-large-text', night: 'yes', font: '2.0' }] : []),
  ];
  if (selected === 'standard') return profiles.filter((profile) => profile.font === '1.0');
  if (selected === 'all') return profiles;
  const profile = profiles.find((profile) => profile.name === selected);
  if (!profile) throw new Error(`Unknown TV acceptance profile: ${selected}`);
  return [profile];
}

/**
 * TV suites each opened with the same paragraph: resolve adb from the SDK, list targets,
 * insist on exactly one ready emulator, then build a `device(args)` helper pinned to its serial.
 * The copies drifted only in error wording and whether `env` was forwarded, so both are parameters
 * here. `avd` pins the image by name, which the component matrix needs and the other suites do not.
 *
 * Passing `env` also resolves adb from that environment's SDK; callers that already have a path can
 * pass `adb` directly.
 */
export function tvEmulator({ adb, message, env, avd } = {}) {
  const options = env ? { env } : undefined;
  const command = adb ?? resolve((env ?? process.env).ANDROID_HOME, 'platform-tools/adb');
  const devices = output(command, ['devices'], options)
    .split('\n')
    .slice(1)
    .map((line) => line.trim())
    .filter(Boolean);
  if (devices.length !== 1 || !/^emulator-\d+\s+device$/.test(devices[0]))
    throw new Error(message ?? 'Start exactly one Android TV emulator.');
  const serial = devices[0].split(/\s+/)[0];
  const device = (args) => output(command, ['-s', serial, ...args], options);
  if (avd) {
    const actual = device(['emu', 'avd', 'name']).split('\n')[0].trim();
    if (actual !== avd) throw new Error(`Requires the pinned ${avd} test AVD, got ${actual}.`);
  }
  return { serial, device };
}

/** The custom Android host consumes the same icon as NSH's other packages. */
export async function prepareTvBranding(metadata, appDirectory, generated) {
  if (typeof metadata.icon !== 'string' || !metadata.icon.trim())
    throw new Error('TV app metadata must name its shared PNG icon');
  const drawables = resolve(generated, 'res/drawable-nodpi');
  await mkdir(drawables, { recursive: true });
  await cp(resolve(appDirectory, metadata.icon), resolve(drawables, 'app_icon.png'));
}

/** Preserve resolved NSH token values in Android's dp and ARGB resource formats. */
export async function writeTvThemeResources(
  theme,
  generated,
  colorNames = ['background', 'cinema-focus'],
) {
  // The Android host needs a few base-neutral values before NSH loads its theme.
  // App theme entries still win when present; omitted official tokens keep these defaults.
  const baseColors = {
    light: {
      background: '#ffffffff',
      foreground: '#0a0a0aff',
      primary: '#171717ff',
      'primary-foreground': '#fafafaff',
    },
    dark: {
      background: '#0a0a0aff',
      foreground: '#fafafaff',
      primary: '#e5e5e5ff',
      'primary-foreground': '#171717ff',
    },
  };
  const androidColors = new Set([...colorNames, 'foreground']);
  const tokenValue = (tokens, name, fallback) =>
    Object.hasOwn(tokens, name) ? tokens[name] : fallback;
  const radius = tokenValue(theme.cssVars.theme, 'radius', 10);
  const dimensions = [['radius', radius]]
    .map(([name, value]) => {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
        throw new Error(`TV theme ${name} must be a finite nonnegative number`);
      return `<dimen name="tv_${name.replaceAll('-', '_')}">${value}dp</dimen>`;
    })
    .join('\n');
  const resources = [
    ['light', 'values'],
    ['dark', 'values-night'],
  ].map(([mode, directory]) => {
    const colors = Array.from(androidColors)
      .map((name) => {
        const color = tokenValue(theme.cssVars[mode], name, baseColors[mode][name]);
        if (typeof color !== 'string' || !/^#[a-f\d]{6}(?:[a-f\d]{2})?$/i.test(color))
          throw new Error(`TV theme ${mode}.${name} must be a resolved hex color`);
        const argb = color.length === 9 ? `#${color.slice(7)}${color.slice(1, 7)}` : color;
        return `<color name="tv_${name.replaceAll('-', '_')}">${argb}</color>`;
      })
      .join('\n');
    return {
      directory,
      xml: `<resources>\n${colors}\n${dimensions}\n</resources>\n`,
    };
  });
  for (const { directory, xml } of resources) {
    await mkdir(resolve(generated, 'res', directory), { recursive: true });
    await writeFile(resolve(generated, 'res', directory, 'colors.xml'), xml);
  }
}

export async function packageTvHost() {
  const buildType = tvBuildType();
  const toolchain = JSON.parse(await readFile(resolve(root, 'tooling/tv-toolchain.json'), 'utf8'));
  const archiveHash = toolchain.nsh.embeddingSha256;
  if (!/^[a-f0-9]{64}$/.test(archiveHash ?? ''))
    throw new Error('Missing pinned NSH embedding checksum');
  const metadata = JSON.parse(await readFile(resolve(root, 'apps/tv/nsh.json'), 'utf8'));
  const generated = resolve(root, 'apps/tv/.nsh/android-host');
  await prepareTvBranding(metadata, resolve(root, 'apps/tv'), generated);
  const cache = resolve(root, `.local/tools/nsh-embed-android-${toolchain.nsh.commit}.zip`);
  await mkdir(resolve(root, '.local/tools'), { recursive: true });
  if (!existsSync(cache)) {
    await run('curl', [
      '--fail',
      '--location',
      '--retry',
      '3',
      '--output',
      `${cache}.download`,
      `https://github.com/longbridge/nsh/releases/download/v${nshVersion}/nsh-embed-android.zip`,
    ]);
    const downloaded = createHash('sha256')
      .update(await readFile(`${cache}.download`))
      .digest('hex');
    if (downloaded !== archiveHash) throw new Error('NSH embedding download checksum mismatch');
    await rename(`${cache}.download`, cache);
  }
  const digest = createHash('sha256')
    .update(await readFile(cache))
    .digest('hex');
  if (digest !== archiveHash) throw new Error(`NSH embedding archive checksum mismatch: ${cache}`);
  await mkdir(generated, { recursive: true });
  await run('unzip', ['-oq', cache, '-d', resolve(generated, 'embed')]);
  const aar = resolve(generated, 'embed/nsh-embed-android/nsh.aar');
  await run('unzip', ['-oq', aar, 'classes.jar', '-d', generated]);
  await cp(resolve(generated, 'classes.jar'), resolve(generated, 'nsh-classes.jar'));
  const apk = resolve(root, `apps/tv/.nsh/out/${metadata.name}.apk`);
  await rm(resolve(generated, 'assets'), { recursive: true, force: true });
  // The host APKs the ABIs the toolchain declares. The release ABI is arm64; an x86_64 host can
  // only run an x86_64 emulator, so the same builder has to carry whichever the caller packaged.
  const abis = tvAbis();
  for (const abi of abis) await run('unzip', ['-oq', apk, `lib/${abi}/libnsh.so`, '-d', generated]);
  // NSH package can reuse an older release bundle. The custom host must use this build's entry.
  const fresh = resolve(root, 'apps/tv/.nsh/out');
  const assets = resolve(generated, 'assets/nsh');
  await mkdir(assets, { recursive: true });
  const bundleFiles = ['bundle.nshc', 'app.json'];
  if (metadata.capabilities) bundleFiles.push('capabilities.json');
  for (const file of bundleFiles) await cp(resolve(fresh, file), resolve(assets, file));
  if (existsSync(resolve(fresh, 'assets')))
    await cp(resolve(fresh, 'assets'), resolve(assets, 'assets'), { recursive: true });
  for (const abi of abis) {
    await mkdir(resolve(generated, 'jni', abi), { recursive: true });
    await cp(
      resolve(generated, `lib/${abi}/libnsh.so`),
      resolve(generated, 'jni', abi, 'libnsh.so'),
    );
  }
  const theme = JSON.parse(await readFile(resolve(root, 'apps/tv', metadata.theme), 'utf8'));
  await writeTvThemeResources(theme, generated);
  const env = tvHostEnvironment();
  const host = resolve(root, 'apps/tv/android');
  await runTvGradle(
    process.platform === 'win32' ? 'gradlew.bat' : './gradlew',
    [
      '--no-daemon',
      `assemble${buildType[0].toUpperCase()}${buildType.slice(1)}`,
      `lint${buildType[0].toUpperCase()}${buildType.slice(1)}`,
    ],
    { cwd: host, env },
  );
  await cp(resolve(host, `app/build/outputs/apk/${buildType}/app-${buildType}.apk`), apk);
  const packedBundle = resolve(generated, 'packed-bundle');
  await run('unzip', [
    '-oq',
    apk,
    ...bundleFiles.map((file) => `assets/nsh/${file}`),
    '-d',
    packedBundle,
  ]);
  const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
  for (const file of bundleFiles) {
    if (
      hash(await readFile(resolve(assets, file))) !==
      hash(await readFile(resolve(packedBundle, 'assets/nsh', file)))
    )
      throw new Error(`TV APK ${file} differs from the current NSH build`);
  }
  const buildTools = resolve(env.ANDROID_HOME, 'build-tools', toolchain.android.buildTools);
  output(resolve(buildTools, 'apksigner'), ['verify', '--verbose', apk]);
  output(resolve(buildTools, 'zipalign'), ['-c', '-P', '16', '4', apk]);
  console.log(
    `TV ${buildType} host APK: ${apk}\nSHA256 ${createHash('sha256')
      .update(await readFile(apk))
      .digest('hex')}`,
  );
}

export async function tvEmulatorAcceptance() {
  const env = tvHostEnvironment();
  const abi = tvAbi();
  const api = tvApiLevel();
  const adb = resolve(
    env.ANDROID_HOME,
    'platform-tools',
    process.platform === 'win32' ? 'adb.exe' : 'adb',
  );
  const { serial, device } = tvEmulator({
    adb,
    message: 'Start exactly one Android TV emulator; disconnect other adb targets.',
  });
  if (
    !device(['shell', 'pm', 'list', 'features']).includes('android.software.leanback_only') ||
    device(['shell', 'getprop', 'ro.build.version.sdk']) !== api ||
    device(['shell', 'getprop', 'ro.product.cpu.abi']) !== abi
  )
    throw new Error(
      `This gate requires the pinned Android TV API ${api} ${abi} emulator (HONGGUO_TV_ABI selects it).`,
    );

  const runtime = JSON.parse(
    await readFile(resolve(root, 'apps/tv/runtime.generated.json'), 'utf8'),
  );
  if (runtime.mode !== 't0')
    throw new Error('T0 acceptance requires an explicitly packaged t0 runtime.');

  const artifacts = resolve(root, 'artifacts/tv-emulator');
  await mkdir(artifacts, { recursive: true });
  await nsh('test', 'tv', [
    '--filter',
    'TV T0',
    '--junit',
    resolve(artifacts, 'bridge-headless.xml'),
  ]);
  if (device(['reverse', '--list']))
    throw new Error('Remove development adb reverse rules before independent APK acceptance.');
  const host = resolve(root, 'apps/tv/android');
  await run(
    process.platform === 'win32' ? 'gradlew.bat' : './gradlew',
    tvGradleArgs(['--no-daemon', 'assembleDebugAndroidTest', 'lintDebug']),
    { cwd: host, env },
  );
  const metadata = JSON.parse(await readFile(resolve(root, 'apps/tv/nsh.json'), 'utf8'));
  const apk = resolve(root, `apps/tv/.nsh/out/${metadata.name}.apk`);
  const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
  const digest = hash(await readFile(apk));
  if (digest !== hash(await readFile(resolve(host, 'app/build/outputs/apk/debug/app-debug.apk'))))
    throw new Error(
      'The final APK differs from this host build. Run HONGGUO_RUNTIME_MODE=t0 pnpm package --target tv first.',
    );
  await run(adb, ['-s', serial, 'install', '-r', apk]);
  await run(adb, [
    '-s',
    serial,
    'install',
    '-r',
    resolve(host, 'app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk'),
  ]);
  const launcher = device([
    'shell',
    'cmd',
    'package',
    'query-activities',
    '--brief',
    '-a',
    'android.intent.action.MAIN',
    '-c',
    'android.intent.category.LEANBACK_LAUNCHER',
    metadata.id,
  ]);
  if (!launcher.includes(`${metadata.id}/.MainActivity`))
    throw new Error('Missing TV launcher activity');
  const originalMode = device(['shell', 'cmd', 'uimode', 'night']).match(/Night mode: (\S+)/)?.[1];
  if (!originalMode) throw new Error('Cannot determine emulator night mode');
  try {
    for (const [appearance, mode] of [
      ['light', 'no'],
      ['dark', 'yes'],
    ]) {
      device(['shell', 'cmd', 'uimode', 'night', mode]);
      device(['shell', 'am', 'force-stop', metadata.id]);
      const report = device([
        'shell',
        'am',
        'instrument',
        '-w',
        '-e',
        'appearance',
        appearance,
        `${metadata.id}.test/dev.hongguo.tv.T0Acceptance`,
      ]);
      await writeFile(resolve(artifacts, `${appearance}-acceptance.txt`), report + '\n');
      console.log(report);
      if (
        !report.includes('TV T0 emulator acceptance: 13 checks passed') ||
        report.includes('FAIL ')
      )
        throw new Error(`${appearance} APK acceptance failed`);
      await run(adb, [
        '-s',
        serial,
        'pull',
        `/sdcard/Android/data/${metadata.id}/files/t0-${appearance}.png`,
        resolve(artifacts, `t0-${appearance}.png`),
      ]);
    }
  } finally {
    device(['shell', 'cmd', 'uimode', 'night', originalMode]);
  }
  await writeFile(
    resolve(artifacts, 'apk.json'),
    JSON.stringify(
      {
        source: output('git', ['rev-parse', 'HEAD']),
        dirty: !!output('git', ['status', '--porcelain']),
        apk,
        sha256: digest,
        serial,
        api,
        abi,
        reverseRules: device(['reverse', '--list']),
        result: 'light 13/13; dark 13/13; bridge headless 1/1',
      },
      null,
      2,
    ) + '\n',
  );
  console.log(`TV emulator acceptance passed. APK SHA256 ${digest}`);
}

const TV_TEST_SUITES = [
  'emulator',
  'browsing',
  'calendar',
  'startup',
  'business',
  'retry',
  'updates',
];

const TV_TEST_MODULES = {
  browsing: './tv-browsing.mjs',
  calendar: './calendar-tv-host.mjs',
  startup: './native-startup-host.mjs',
  business: './tv-native-business.mjs',
  retry: './native-startup-host.mjs',
  updates: './tv-updates.mjs',
};

/**
 * Validate the `pnpm test:tv` suite and return the arguments its owner expects.
 * `retry` is the packaged native-startup flow and never takes extra arguments.
 */
export function tvTestArgs(argv = []) {
  const [suite, ...args] = argv;
  if (!suite || !TV_TEST_SUITES.includes(suite))
    throw new Error(`Expected test:tv <${TV_TEST_SUITES.join('|')}> ...`);
  if (suite === 'retry') {
    if (args.length) throw new Error('test:tv retry takes no arguments');
    return ['remote'];
  }
  if (!['browsing', 'calendar', 'startup', 'business'].includes(suite) && args.length)
    throw new Error(`test:tv ${suite} takes no arguments`);
  if (suite === 'browsing' && args[0]?.startsWith('-')) args.unshift('browsing');
  return args;
}

/**
 * Run a suite as its own Node entry point. Importing these modules into the dispatcher leaves
 * their top-level work attached to the importer and can turn an ordinary suite failure into
 * Node's unsettled-top-level-await exit (13) instead of the suite's own status.
 */
export async function runTvSuite(suite, args = []) {
  const module = TV_TEST_MODULES[suite];
  if (!module) throw new Error(`No TV test module for ${suite}`);
  const subprocess = spawn(
    process.execPath,
    [fileURLToPath(new URL(module, import.meta.url)), ...args],
    { cwd: root, stdio: 'inherit' },
  );
  return new Promise((resolve, reject) => {
    subprocess.once('error', reject);
    subprocess.once('exit', (code, signal) => resolve({ code, signal }));
  });
}

if (import.meta.main) {
  try {
    const [suite, ...args] = process.argv.slice(2);
    const suiteArgs = tvTestArgs([suite, ...args]);
    if (suite === 'emulator') await tvEmulatorAcceptance();
    else {
      const result = await runTvSuite(suite, suiteArgs);
      if (result.signal) process.kill(process.pid, result.signal);
      else process.exitCode = result.code ?? 1;
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
