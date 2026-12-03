import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const { android } = JSON.parse(
  readFileSync(new URL('../tv-toolchain.json', import.meta.url), 'utf8'),
);

function toolchains(env) {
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
export function findWasmEnvironment(env = process.env, candidates = toolchains(env)) {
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
