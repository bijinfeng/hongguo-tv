import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { findWasmEnvironment, wasmEnvironment } from '../src/wasm-environment.mjs';

test('explicit WASM tools survive without replacing native tools or mutating the caller', () => {
  for (const separator of ['_', '-']) {
    const target = ['wasm32', 'unknown', 'unknown'].join(separator);
    const env = {
      CC: 'native-clang',
      AR: 'native-ar',
      [`CC_${target}`]: 'custom-cc',
      [`AR_${target}`]: 'custom-ar',
    };
    const result = wasmEnvironment(env, []);
    assert.deepEqual(result, env);
    assert.notEqual(result, env);
  }
});

test('missing WASM tools fail with actionable instructions before NSH starts', () => {
  assert.equal(findWasmEnvironment({}, []), undefined);
  assert.throws(() => wasmEnvironment({}, []), /Install LLVM.*CC_wasm32_unknown_unknown/);
});

test(
  'unsupported clang and missing ar are rejected; a complete WASM toolchain is selected',
  { skip: process.platform === 'win32' },
  async () => {
    const dir = await mkdtemp(resolve(tmpdir(), 'hongguo-wasm-'));
    try {
      const native = resolve(dir, 'apple-clang');
      const compiler = resolve(dir, 'clang');
      const archiver = resolve(dir, 'llvm-ar');
      await writeFile(native, '#!/bin/sh\necho "aarch64 - ARM"\n', { mode: 0o755 });
      await writeFile(compiler, '#!/bin/sh\necho "wasm32 - WebAssembly 32-bit"\n', { mode: 0o755 });
      await writeFile(archiver, '#!/bin/sh\necho "LLVM ar"\n', { mode: 0o755 });
      const env = { ...process.env, CC: native, AR: 'native-ar' };
      const snapshot = { ...env };
      const result = wasmEnvironment(env, [
        [native, archiver],
        [compiler, resolve(dir, 'missing-ar')],
        [compiler, archiver],
      ]);
      assert.equal(result.CC_wasm32_unknown_unknown, compiler);
      assert.equal(result.AR_wasm32_unknown_unknown, archiver);
      assert.equal(result.CC, native);
      assert.equal(result.AR, 'native-ar');
      assert.deepEqual(env, snapshot);
      const explicit = wasmEnvironment({ ...env, CC_wasm32_unknown_unknown: 'custom-cc' }, [
        [native, archiver],
      ]);
      assert.equal(explicit.CC_wasm32_unknown_unknown, 'custom-cc');
      assert.equal(explicit.AR_wasm32_unknown_unknown, archiver);
      assert.throws(
        () => wasmEnvironment(env, [[native, archiver]]),
        /requires clang with the wasm32 backend/,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
);
