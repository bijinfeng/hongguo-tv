import { createServer } from 'node:net';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { browsingFixture } from './browsing-fixture.mjs';
import {
  cargo,
  child,
  executable,
  nativeTarget,
  root,
  run,
  runtimeConfig,
  rustEnvironment,
} from './process.mjs';

export async function freePort() {
  const server = createServer();
  await new Promise((res, rej) => {
    server.once('error', rej);
    server.listen(0, '127.0.0.1', res);
  });
  const port = server.address().port;
  await new Promise((res, rej) => server.close((error) => (error ? rej(error) : res())));
  return port;
}
export async function ready(subprocess, timeoutMs = 15000) {
  const lines = createInterface({ input: subprocess.stdout });
  try {
    return await new Promise((res, rej) => {
      const timer = setTimeout(() => rej(new Error('Rust API startup timed out')), timeoutMs);
      const finish = (fn) => (value) => {
        clearTimeout(timer);
        fn(value);
      };
      subprocess.done.then(
        finish(() => rej(new Error('Rust API exited before readiness'))),
        finish(rej),
      );
      lines.on('line', (line) => {
        try {
          const event = JSON.parse(line);
          if (event.event !== 'ready') return;
          const url = new URL(event.origin);
          if (
            url.protocol !== 'http:' ||
            url.hostname !== '127.0.0.1' ||
            !url.port ||
            url.origin !== event.origin
          )
            throw new Error('Invalid API readiness origin');
          finish(res)(url.origin);
        } catch (error) {
          finish(rej)(error);
        }
      });
    });
  } finally {
    lines.close();
  }
}
export async function stop(subprocess) {
  if (!subprocess || subprocess.exitCode !== null || subprocess.signalCode) return;
  subprocess.kill('SIGTERM');
  let timer;
  try {
    await Promise.race([
      subprocess.done.catch(() => {}),
      new Promise((res) => {
        timer = setTimeout(() => {
          subprocess.kill('SIGKILL');
          res();
        }, 3000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Attempt every owned-host cleanup phase, even when process-group signalling fails. */
export async function stopLiveHost(host, group = false) {
  const errors = [];
  if (!host) return errors;
  const attempt = async (phase, operation) => {
    try {
      await operation();
    } catch (error) {
      errors.push(`${phase}: ${error.message}`);
    }
  };
  const signalGroup = (signal) => {
    if (!group || !host.pid) return;
    try {
      process.kill(-host.pid, signal);
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  };
  await attempt('host group SIGTERM', () => signalGroup('SIGTERM'));
  await attempt('host process stop', () => stop(host));
  await attempt('host group SIGKILL', () => signalGroup('SIGKILL'));
  return errors;
}
export async function nativeDev(target, mode, base = root, entry) {
  await runtimeConfig(target, undefined, base, mode);
  // `t0` has its own probe entry; anything else may name one (the harness runs the TV target
  // through `TvApp.tsx`, while its default `App.tsx` is the desktop one).
  const module = entry ?? (mode === 't0' ? 'T0Probe.tsx' : undefined);
  const host = child(
    executable('nsh'),
    ['run', ...(module ? [module] : []), '--target', nativeTarget(target)],
    { cwd: resolve(base, 'apps', target), env: rustEnvironment() },
  );
  let closing = false;
  const close = () => {
    closing = true;
    void stop(host);
  };
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
  try {
    console.log(`Native ${target}: ${mode}; no computer API or adb reverse.`);
    await host.done;
  } catch (error) {
    if (!closing) throw error;
  } finally {
    await stop(host);
    process.off('SIGINT', close);
    process.off('SIGTERM', close);
  }
}
/** Starts the real loopback core with an exact browser origin and owns its child process. */
export async function startCoreApi(uiOrigin) {
  await cargo(['build', '--locked', '-p', 'hongguo-core-api']);
  const binary = resolve(
    root,
    'target/debug',
    process.platform === 'win32' ? 'hongguo-core-api.exe' : 'hongguo-core-api',
  );
  const api = child(
    binary,
    ['--allow-origin', uiOrigin, '--data-dir', resolve(root, '.local/data/rust')],
    {
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  );
  try {
    const origin = await ready(api);
    return { origin, done: api.done, close: () => stop(api) };
  } catch (error) {
    await stop(api);
    throw error;
  }
}

export async function dev(target, mode, entry) {
  if (mode !== 'http-preview') return nativeDev(target, mode, root, entry);
  const port = await freePort();
  const api = await startCoreApi(`http://127.0.0.1:${port}`);
  let host, reversePort;
  let closing = false;
  const close = async () => {
    if (closing) return;
    closing = true;
    await stop(host);
    await api.close();
    if (reversePort) await run('adb', ['reverse', '--remove', `tcp:${reversePort}`]);
  };
  const onSignal = () => {
    void close().catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  try {
    const origin = api.origin;
    await runtimeConfig(target, origin);
    if (target === 'tv') {
      reversePort = new URL(origin).port;
      await run('adb', ['reverse', `tcp:${reversePort}`, `tcp:${reversePort}`]);
    }
    if (closing) return;
    console.log(
      `Rust API ${origin}; UI http://127.0.0.1:${port}. Anonymous catalog, guest history and playback services ready; account migration pending.`,
    );
    host = child(
      executable('nsh'),
      ['run', ...(entry ? [entry] : []), '--target', nativeTarget(target), '--port', String(port)],
      { cwd: resolve(root, 'apps', target), env: rustEnvironment() },
    );
    await Promise.race([
      host.done,
      api.done.then(() => {
        throw new Error('Rust API stopped unexpectedly');
      }),
    ]);
  } catch (error) {
    if (!closing) throw error;
  } finally {
    await close();
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  }
}

/**
 * Development-only preview: the real app against the browsing fixture instead of the Rust core.
 * Fixture responses are synthetic, so this entry never counts as acceptance evidence — acceptance
 * runs `pnpm dev --target … --data live` (or a packaged build) against the real core.
 */
export async function fixtureDev(target, entry) {
  const fixture = await browsingFixture({ feed: false });
  const port = await freePort();
  let host, reversePort;
  let closing = false;
  const close = async () => {
    if (closing) return;
    closing = true;
    await stop(host);
    if (reversePort) await run('adb', ['reverse', '--remove', `tcp:${reversePort}`]);
    await fixture.close();
  };
  const onSignal = () => {
    void close().catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  try {
    await runtimeConfig(target, fixture.origin);
    if (target === 'tv') {
      reversePort = new URL(fixture.origin).port;
      await run('adb', ['reverse', `tcp:${reversePort}`, `tcp:${reversePort}`]);
    }
    if (closing) return;
    console.log(
      `Native ${target}: synthetic fixture data at ${fixture.origin}; acceptance uses --data live.`,
    );
    host = child(
      executable('nsh'),
      ['run', ...(entry ? [entry] : []), '--target', nativeTarget(target), '--port', String(port)],
      { cwd: resolve(root, 'apps', target), env: rustEnvironment() },
    );
    await host.done;
  } catch (error) {
    if (!closing) throw error;
  } finally {
    await close();
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  }
}
