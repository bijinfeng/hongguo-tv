import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export const nshVersion = readFileSync(resolve(root, '.nsh-version'), 'utf8').trim();
export const rustVersion = readFileSync(resolve(root, 'rust-toolchain.toml'), 'utf8').match(
  /^channel = "([^"]+)"/m,
)[1];
const packageManifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const pnpmVersion = packageManifest.packageManager.split('@')[1];
/** The versions the tooling accepts: its own `engines.node` range, not the pinned reference. */
const nodeEngine = packageManifest.engines.node;
const { android } = JSON.parse(
  readFileSync(new URL('../tv-toolchain.json', import.meta.url), 'utf8'),
);

function wasmToolchains(env) {
  const sdk =
    env.ANDROID_HOME ||
    env.ANDROID_SDK_ROOT ||
    resolve(homedir(), process.platform === 'darwin' ? 'Library/Android/sdk' : 'Android/Sdk');
  const host = { darwin: 'darwin-x86_64', linux: 'linux-x86_64', win32: 'windows-x86_64' }[
    process.platform
  ];
  const suffix = process.platform === 'win32' ? '.exe' : '';
  return [
    ['clang', 'llvm-ar'],
    ...[
      '/opt/homebrew/opt/llvm/bin',
      '/usr/local/opt/llvm/bin',
      ...(host ? [resolve(sdk, 'ndk', android.ndk, 'toolchains/llvm/prebuilt', host, 'bin')] : []),
    ].map((directory) => [
      resolve(directory, `clang${suffix}`),
      resolve(directory, `llvm-ar${suffix}`),
    ]),
  ];
}

/** Select target-specific tools: Apple's clang has no WASM backend. Never change native CC/AR. */
export function findWasmEnvironment(env = process.env, candidates = wasmToolchains(env)) {
  const cc = env['CC_wasm32-unknown-unknown'] || env.CC_wasm32_unknown_unknown;
  const ar = env['AR_wasm32-unknown-unknown'] || env.AR_wasm32_unknown_unknown;
  if (cc && ar) return { ...env };
  for (const [compiler, archiver] of candidates) {
    if (!cc) {
      const probe = spawnSync(compiler, ['--print-targets'], { env, encoding: 'utf8' });
      if (probe.status !== 0 || !/\bwasm32\b/.test(probe.stdout)) continue;
    }
    if (!ar) {
      const probe = spawnSync(archiver, ['--version'], { env, encoding: 'utf8' });
      if (probe.status !== 0) continue;
    }
    return {
      ...env,
      ...(!cc ? { CC_wasm32_unknown_unknown: compiler } : {}),
      ...(!ar ? { AR_wasm32_unknown_unknown: archiver } : {}),
    };
  }
}

/** Web entry points require these tools; native builds can use the optional finder. */
export function wasmEnvironment(env = process.env, candidates) {
  const selected = findWasmEnvironment(env, candidates);
  if (selected) return selected;
  throw new Error(
    'NSH Web requires clang with the wasm32 backend and llvm-ar. Install LLVM (macOS: brew install llvm), or set CC_wasm32_unknown_unknown and AR_wasm32_unknown_unknown. Apple clang does not support this target.',
  );
}
/**
 * Whether `version` falls inside a `>=a <b` engine range. The tooling has no dependencies on
 * purpose, and this is the only form the project declares, so the subset is spelled out here
 * rather than pulling in a semver package for one comparison.
 */
export function satisfies(version, range) {
  const parts = (text) => text.split('.').map(Number);
  const at = parts(version);
  for (const clause of range.trim().split(/[\s,]+/)) {
    const match = clause.match(/^(>=|<=|>|<|=)\s*(\d+(?:\.\d+){0,2})$/);
    if (!match) throw new Error(`Unsupported engine clause: ${clause}`);
    const bound = parts(match[2]);
    // Compare only the components the bound names, so `>=24.2` does not reject 24.2.0.
    const compare = (a, b) => {
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const [x, y] = [a[i] ?? 0, b[i] ?? 0];
        if (x !== y) return x < y ? -1 : 1;
      }
      return 0;
    };
    const order = compare(at, bound);
    const ok =
      match[1] === '>='
        ? order >= 0
        : match[1] === '<='
          ? order <= 0
          : match[1] === '>'
            ? order > 0
            : match[1] === '<'
              ? order < 0
              : order === 0;
    if (!ok) return false;
  }
  return true;
}
/** Every NSH project in the workspace. The harness is a test host, not a product. */
export const targets = ['harness', 'desktop', 'tv'];
/** The targets that ship to users: `dev` and `package` accept only these. */
export const products = ['desktop', 'tv'];
export function parseArgs(args) {
  const [command, ...rest] = args;
  let target = command === 'dev' ? 'desktop' : undefined;
  let entry;
  let data;
  for (let index = 0; index < rest.length; index += 2) {
    const flag = rest[index];
    const value = rest[index + 1];
    if (flag === '--target' && targets.includes(value)) target = value;
    else if (flag === '--entry' && value) entry = value;
    else if (flag === '--data' && command === 'dev' && ['fixture', 'live'].includes(value))
      data = value;
    else throw new Error(`Invalid option ${flag} ${value ?? ''} for ${command}`);
  }
  // Only present when asked for: `check` and friends return exactly `{ command, target }`.
  return {
    command,
    target,
    ...(entry === undefined ? {} : { entry }),
    ...(data === undefined ? {} : { data }),
  };
}
/** The NSH platform a project builds for; the harness renders in a browser engine. */
export function nativeTarget(target, platform = process.platform) {
  if (!targets.includes(target)) throw new Error(`Unknown target: ${target}`);
  if (target === 'harness') return 'web';
  if (target === 'tv') return 'android';
  const native = { darwin: 'macos', linux: 'linux', win32: 'windows' }[platform];
  if (!native) throw new Error(`Unsupported desktop: ${platform}`);
  return native;
}
export function executable(name, env = process.env) {
  const filename = process.platform === 'win32' ? `${name}.exe` : name;
  if (name === 'nsh' && env.NSH_BIN) return env.NSH_BIN;
  const candidates =
    name === 'nsh'
      ? ['.local/bin', '.nsh/bin'].map((dir) => resolve(homedir(), dir, filename))
      : [resolve(homedir(), '.cargo/bin', filename)];
  return candidates.find(existsSync) || filename;
}
/** Resolve components beside the selected CLI, including installations reached through symlinks. */
export function nshDistribution(env = process.env) {
  const command = executable('nsh', env);
  const selected =
    isAbsolute(command) || /[\\/]/.test(command)
      ? resolve(root, command)
      : (env.PATH ?? env.Path ?? '')
          .split(delimiter)
          .map((directory) => resolve(directory, command))
          .find(existsSync);
  if (!selected) throw new Error(`NSH executable not found: ${command}`);
  const bin = dirname(realpathSync(selected));
  const distribution = dirname(bin);
  if (basename(bin) !== 'bin' || !existsSync(resolve(distribution, 'runtime')))
    throw new Error(`NSH is not an installed distribution: ${selected}`);
  return distribution;
}
/** Give NSH's Cargo subprocesses the same rustup tools the workspace resolves. */
export function rustEnvironment(env = process.env) {
  const cargo = executable('cargo', env);
  const resolved = isAbsolute(cargo)
    ? cargo
    : output(executable('rustup', env), ['which', 'cargo']);
  if (!isAbsolute(resolved)) throw new Error('Rustup did not resolve an absolute Cargo path');
  const key =
    (process.platform === 'win32' &&
      Object.keys(env).find((key) => key.toUpperCase() === 'PATH')) ||
    'PATH';
  const bin = dirname(resolved);
  const paths = (env[key] || '').split(delimiter).filter(Boolean);
  const resolvedEnv = {
    ...env,
    [key]: [bin, ...paths.filter((path) => path !== bin)].join(delimiter),
  };
  // Target-specific CC/AR also reach Web hosts; missing LLVM must not block native builds.
  return findWasmEnvironment(resolvedEnv) ?? resolvedEnv;
}
export function output(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8', ...options });
  if (result.error || result.status !== 0)
    throw new Error(
      `${command} ${args.join(' ')}: ${result.error?.message || result.stderr || `exit ${result.status}`}`,
    );
  return (result.stdout || result.stderr).trim();
}
export function child(command, args, options = {}) {
  const subprocess = spawn(command, args, { cwd: root, stdio: 'inherit', ...options });
  subprocess.done = new Promise((res, rej) => {
    subprocess.once('error', rej);
    subprocess.once('exit', (code, signal) =>
      code === 0 ? res() : rej(new Error(`${command} exited: ${code ?? signal}`)),
    );
  });
  // Keep an early failure observed until its owner awaits it.
  subprocess.done.catch(() => {});
  return subprocess;
}
export async function run(command, args, options) {
  await child(command, args, options).done;
}
/** Cancel only this command's process tree before restoring host acceptance settings. */
export async function acceptanceCommand(command, args, options, signal) {
  signal.throwIfAborted();
  const subprocess = spawn(command, args, {
    cwd: options.cwd,
    env: options.env,
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const kill = (force) => {
    if (!subprocess.pid) return;
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(subprocess.pid), '/T', '/F']);
    } else {
      try {
        process.kill(-subprocess.pid, force ? 'SIGKILL' : 'SIGTERM');
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    }
  };
  let timedOut = false;
  let escalation;
  const cancel = () => {
    kill(false);
    escalation ??= setTimeout(() => kill(true), 500);
  };
  const timeout = setTimeout(() => {
    timedOut = true;
    cancel();
  }, options.timeoutMs ?? 600000);
  signal.addEventListener('abort', cancel, { once: true });
  let report = '';
  const collect = (chunk) => {
    report += chunk;
    options.onOutput?.(chunk);
  };
  subprocess.stdout.on('data', collect);
  subprocess.stderr.on('data', collect);
  try {
    await new Promise((resolve, reject) => {
      subprocess.once('error', reject);
      subprocess.once('close', (code) => {
        if (signal.aborted) reject(signal.reason);
        else if (timedOut) reject(new Error(`${command} timed out\n${report}`));
        else if (code !== 0) reject(new Error(`${command} exited ${code}\n${report}`));
        else resolve();
      });
    });
    return report;
  } finally {
    signal.removeEventListener('abort', cancel);
    clearTimeout(timeout);
    if (signal.aborted || timedOut) {
      // A wrapper can exit before its children; keep the group owned through escalation.
      await new Promise((resolve) => setTimeout(resolve, 500));
      kill(true);
    }
    clearTimeout(escalation);
  }
}
/**
 * Runs independent jobs at once. Each job's output is buffered and printed whole when it ends, so
 * a parallel failure still shows the complete log that explains it; every job is awaited, so one
 * failure never hides another.
 * serialFirst lets one job initialize shared dependencies before the remaining jobs run together.
 */
export async function parallel(jobs, { serialFirst = false } = {}) {
  const runJob = async (job) => {
    const started = Date.now();
    const environment = { cwd: root, ...job.options, env: job.options?.env ?? process.env };
    const subprocess = spawn(job.command, job.args ?? [], {
      stdio: ['ignore', 'pipe', 'pipe'],
      ...environment,
    });
    const chunks = [];
    subprocess.stdout.on('data', (chunk) => chunks.push(chunk));
    subprocess.stderr.on('data', (chunk) => chunks.push(chunk));
    const code = await new Promise((res) => {
      subprocess.once('error', (error) => {
        chunks.push(Buffer.from(`${error.message}\n`));
        res(1);
      });
      subprocess.once('exit', (exit, signal) => res(exit ?? signal ?? 1));
    });
    if (chunks.length) process.stdout.write(Buffer.concat(chunks));
    return { name: job.name, code, seconds: (Date.now() - started) / 1000 };
  };
  const results = [];
  if (serialFirst && jobs.length) results.push(await runJob(jobs[0]));
  results.push(...(await Promise.all(jobs.slice(serialFirst ? 1 : 0).map(runJob))));
  for (const result of results)
    console.log(`${result.code === 0 ? '✓' : '✗'} ${result.name} ${result.seconds.toFixed(1)}s`);
  const failed = results.filter((result) => result.code !== 0);
  if (failed.length)
    throw new Error(`Failed jobs: ${failed.map((result) => result.name).join(', ')}`);
}
export const cargo = (args, options) => run(executable('cargo'), args, options);
export const pnpm = (args, options) =>
  run('pnpm', args, { shell: process.platform === 'win32', ...options });
/** Explicit modes prevent a stale preview address from entering native packages. */
export function runtimeMode(target, env = process.env) {
  if (!targets.includes(target)) throw new Error(`Unknown target: ${target}`);
  const mode =
    env.HONGGUO_RUNTIME_MODE ||
    (env.HONGGUO_CORE_ORIGIN || target === 'harness' ? 'http-preview' : 'native');
  if (
    !['native', 'http-preview', 't0'].includes(mode) ||
    (target === 'harness' && mode !== 'http-preview') ||
    (mode === 't0' && target !== 'tv')
  )
    throw new Error(`Unsupported runtime mode ${mode} for ${target}`);
  if (mode !== 'http-preview' && env.HONGGUO_CORE_ORIGIN)
    throw new Error('HONGGUO_CORE_ORIGIN requires http-preview mode');
  return mode;
}
function checkedRuntime(target, config) {
  if (
    !config ||
    typeof config !== 'object' ||
    Array.isArray(config) ||
    Object.keys(config).some((key) => !['mode', 'coreOrigin'].includes(key)) ||
    (config.mode === undefined && typeof config.coreOrigin !== 'string')
  )
    throw new Error('Invalid runtime configuration');
  if (
    (config.mode !== undefined && (typeof config.mode !== 'string' || !config.mode)) ||
    (config.coreOrigin !== undefined && typeof config.coreOrigin !== 'string')
  )
    throw new Error('Invalid runtime configuration');
  const mode = runtimeMode(target, {
    HONGGUO_RUNTIME_MODE: config.mode,
    HONGGUO_CORE_ORIGIN: config.coreOrigin,
  });
  if (mode !== 'http-preview') {
    if (config.coreOrigin !== undefined)
      throw new Error('Native runtime cannot contain an HTTP origin');
    return { mode };
  }
  const origin = config.coreOrigin;
  const url = new URL(origin);
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin)
    throw new Error('HONGGUO_CORE_ORIGIN must be an http(s) origin without a path');
  return { mode, coreOrigin: origin };
}
export async function runtimeConfig(target, origin, base = root, mode) {
  if (!targets.includes(target)) throw new Error(`Unknown target: ${target}`);
  const file = resolve(base, 'apps', target, 'runtime.generated.json');
  let config;
  if (!origin && !mode) {
    try {
      config = checkedRuntime(target, JSON.parse(await readFile(file, 'utf8')));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  config ??= checkedRuntime(target, {
    mode: mode || (origin || target === 'harness' ? 'http-preview' : 'native'),
    coreOrigin: origin || (target === 'harness' ? 'http://127.0.0.1:18997' : undefined),
  });
  await mkdir(resolve(base, 'apps', target), { recursive: true });
  await writeFile(file, JSON.stringify(config, null, 2) + '\n');
}
export async function nsh(command, target, args = [], env = {}) {
  await prepareNsh(target);
  const { command: cli, args: argv, options } = nshSpec(command, target, args, env);
  await run(cli, argv, options);
}
/** Checks the pinned NSH and writes the target's runtime config; call before spawning jobs. */
export async function prepareNsh(target) {
  const cli = executable('nsh');
  const version = output(cli, ['--version']);
  if (version.split(/\s+/)[1] !== nshVersion)
    throw new Error(`Expected NSH ${nshVersion}: ${version}`);
  await runtimeConfig(target);
}
/** The spawn descriptor for one NSH command, so independent apps can run at once. */
export function nshSpec(command, target, args = [], env = {}) {
  return {
    name: `nsh ${command} ${target}`,
    command: executable('nsh'),
    args: [command, ...args],
    options: { cwd: resolve(root, 'apps', target), env: { ...rustEnvironment(), ...env } },
  };
}
/**
 * Cargo overrides for `nsh package`. The pinned NSH/Rust pair strips macOS release-runner
 * proc-macro dylibs into a malformed Mach-O, so that profile keeps its symbols.
 */
export function packageCargoEnv(target, platform = process.platform) {
  return target === 'desktop' && platform === 'darwin'
    ? { CARGO_PROFILE_RUNNER_STRIP: 'none' }
    : {};
}
export function baseDoctor() {
  const results = [];
  for (const [name, check] of [
    [
      'node',
      () => {
        // The declared engine range decides what may run the tooling; `.node-version` pins the
        // reference version CI installs, so a newer local patch or major inside the range is fine.
        if (!satisfies(process.versions.node, nodeEngine))
          throw new Error(`Expected Node ${nodeEngine}, found ${process.versions.node}`);
        return process.version;
      },
    ],
    [
      'pnpm',
      () => {
        const v = output('pnpm', ['--version'], { shell: process.platform === 'win32' });
        if (v !== pnpmVersion) throw new Error(`Expected pnpm ${pnpmVersion}`);
        return v;
      },
    ],
    [
      'nsh',
      () => {
        const v = output(executable('nsh'), ['--version']);
        if (v.split(/\s+/)[1] !== nshVersion) throw new Error(`Expected NSH ${nshVersion}: ${v}`);
        return v;
      },
    ],
    [
      'rustc',
      () => {
        const v = output(executable('rustc'), ['--version']);
        if (v.split(' ')[1] !== rustVersion) throw new Error(`Expected Rust ${rustVersion}: ${v}`);
        return v;
      },
    ],
    ['cargo', () => output(executable('cargo'), ['--version'])],
  ]) {
    try {
      results.push({ name, ok: true, version: check() });
    } catch (error) {
      results.push({ name, ok: false, error: error.message });
    }
  }
  return results;
}
