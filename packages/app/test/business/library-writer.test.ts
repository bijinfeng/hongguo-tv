import { expect, test } from 'nsh/test';
import {
  createLibraryWriter,
  LibraryWriteError,
  type LibraryWriteRequest,
  type LibraryWriteResult,
  validLibrarySnapshot,
} from '../../../core-client/src/library-writer';
import { rejection, settle } from './support';

type LibraryChange = LibraryWriteResult['change'];

const token = 'a'.repeat(32);
const empty = { owner_id: '', entries: [], favorites: [] };
const clear: LibraryChange = { action: 'clear', kind: 'history', owner_id: '' };
const remove: LibraryChange = {
  action: 'remove',
  kind: 'history',
  owner_id: '',
  series_id: '123',
};
const receipt = (
  operation_id = '1',
  outcome: unknown = { status: 'committed', library: empty },
) => ({
  session_id: token,
  operation_id,
  outcome,
});
const operationPath = (id = '1') =>
  `/api/v1/library/operation?session_id=${token}&operation_id=${id}`;
const unresolved = (error: unknown) =>
  error instanceof LibraryWriteError && error.status === 'unresolved';
const failure = (error: unknown) => error as LibraryWriteError;
const requestOf = (fn: (path: string, abort?: AbortSignal, body?: any) => Promise<unknown>) =>
  fn as unknown as LibraryWriteRequest;

export function registerLibraryWriterTests() {
  test('library writer lazily opens one guest session and advances exact decimal operation identities', async () => {
    const calls: { path: string; abort?: AbortSignal; body?: unknown }[] = [];
    const writer = createLibraryWriter(
      requestOf(async (path, abort, body) => {
        calls.push({ path, abort, body });
        return path.endsWith('/session')
          ? { session_id: token }
          : receipt(String(calls.length - 1));
      }),
    );
    expect(await writer.resolve()).toBeUndefined();
    expect(calls.length).toBe(0);
    expect(await writer.write(clear)).toEqual({
      change: clear,
      library: empty,
      session_id: token,
      operation_id: '1',
    });
    expect((await writer.write(remove)).operation_id).toBe('2');
    expect(calls.map(({ path, body }) => ({ path, body }))).toEqual([
      { path: '/api/v1/library/session', body: { owner_id: '' } },
      { path: operationPath(), body: clear },
      { path: operationPath('2'), body: remove },
    ]);
    await rejection(writer.write({ ...clear, owner_id: 'another-owner' } as LibraryChange));
    expect(calls.length).toBe(3);
  });

  test('lost session creation preserves the original intent and explicit resolve safely creates a new session', async () => {
    const calls: { path: string; body?: unknown }[] = [];
    const writer = createLibraryWriter(
      requestOf(async (path, _abort, body) => {
        calls.push({ path, body });
        if (calls.length === 1) throw new Error('session response lost');
        return path.endsWith('/session') ? { session_id: token } : receipt();
      }),
    );
    const lost = await rejection(writer.write(remove));
    expect(
      unresolved(lost)
        && failure(lost).session_id === undefined
        && failure(lost).operation_id === '1'
        && (failure(lost).change as { series_id?: string }).series_id === '123',
    ).toBe(true);
    expect(unresolved(await rejection(writer.write(clear)))).toBe(true);
    expect(calls.length).toBe(1);
    expect((await writer.resolve())?.change).toEqual(remove);
    expect(calls.map(({ path }) => path)).toEqual([
      '/api/v1/library/session',
      '/api/v1/library/session',
      operationPath(),
    ]);
  });

  test('HTTP and network failures keep the same immutable identity and payload behind an explicit barrier', async () => {
    const input = { ...remove };
    const bodies: unknown[] = [];
    const paths: string[] = [];
    const writer = createLibraryWriter(
      requestOf(async (path, _abort, body) => {
        if (path.endsWith('/session')) return { session_id: token };
        paths.push(path);
        bodies.push(JSON.parse(JSON.stringify(body)));
        if (paths.length === 1) {
          body.series_id = '999';
          throw Object.assign(new Error('service unavailable'), {
            code: 'LIBRARY_BUSY',
            status: 503,
          });
        }
        return receipt();
      }),
    );
    const busy = await rejection(writer.write(input));
    expect(unresolved(busy) && failure(busy).code === 'LIBRARY_BUSY').toBe(true);
    (input as { series_id?: string }).series_id = '456';
    expect(unresolved(await rejection(writer.write(input)))).toBe(true);
    const resolved = await writer.resolve();
    expect(resolved?.change).toEqual(remove);
    expect(paths).toEqual([operationPath(), operationPath()]);
    expect(bodies).toEqual([remove, remove]);
    expect(await writer.resolve()).toBeUndefined();
  });

  test('only exact failed receipts release the original operation; business retries receive a new ID', async () => {
    const paths: string[] = [];
    const writer = createLibraryWriter(
      requestOf(async (path) => {
        if (path.endsWith('/session')) return { session_id: token };
        paths.push(path);
        return paths.length === 1
          ? receipt('1', { status: 'failed', code: 'LIBRARY_IO', error: 'write rejected' })
          : receipt('2');
      }),
    );
    const failed = await rejection(writer.write(clear));
    expect(
      failed instanceof LibraryWriteError
        && failed.status === 'failed'
        && failed.code === 'LIBRARY_IO'
        && failed.operation_id === '1',
    ).toBe(true);
    expect(await writer.resolve()).toBeUndefined();
    expect((await writer.write(clear)).operation_id).toBe('2');
    expect(paths).toEqual([operationPath(), operationPath('2')]);
  });

  test('a failed error thrown by a transport cannot impersonate an exact failed receipt', async () => {
    let attempts = 0;
    const writer = createLibraryWriter(
      requestOf(async (path) => {
        if (path.endsWith('/session')) return { session_id: token };
        if (++attempts === 1) {
          throw new LibraryWriteError(
            'failed',
            'LIBRARY_IO',
            'transport failure',
            clear,
            '1',
            token,
          );
        }
        return receipt();
      }),
    );
    expect(unresolved(await rejection(writer.write(clear)))).toBe(true);
    expect(unresolved(await rejection(writer.write(remove)))).toBe(true);
    expect((await writer.resolve())?.change).toEqual(clear);
  });

  test('mismatched identities and malformed outcomes never settle an original operation', async () => {
    const invalid = [
      { ...receipt(), session_id: 'b'.repeat(32) },
      { ...receipt(), operation_id: 1 },
      { ...receipt(), operation_id: '01' },
      receipt('1', { status: 'failed', error: 'missing code' }),
      receipt('1', { status: 'committed', library: { ...empty, owner_id: 'account' } }),
      receipt('1', { status: 'committed', library: { entries: [{}] } }),
      receipt('1', { status: 'pending' }),
    ];
    for (const value of invalid) {
      let reads = 0;
      const writer = createLibraryWriter(
        requestOf(async (path) =>
          path.endsWith('/session') ? { session_id: token } : ++reads === 1 ? value : receipt()
        ),
      );
      const error = await rejection(writer.write(clear));
      expect(unresolved(error) && failure(error).code === 'LIBRARY_RECEIPT_INVALID').toBe(true);
      expect(unresolved(await rejection(writer.write(remove)))).toBe(true);
      expect(reads).toBe(1);
      expect((await writer.resolve())?.change).toEqual(clear);
    }
  });

  test('one in-flight dispatch blocks both a new write and a duplicate resolution request', async () => {
    let release: ((value: unknown) => void) | undefined;
    let calls = 0;
    const writer = createLibraryWriter(
      requestOf(async (path) => {
        calls++;
        if (path.endsWith('/session')) return { session_id: token };
        return new Promise((resolve) => {
          release = resolve;
        });
      }),
    );
    const pending = writer.write(clear);
    await settle();
    expect(unresolved(await rejection(writer.write(remove)))).toBe(true);
    const busy = await rejection(writer.resolve());
    expect(unresolved(busy) && failure(busy).code === 'LIBRARY_WRITE_BUSY').toBe(true);
    expect(calls).toBe(2);
    release?.(receipt());
    expect((await pending).change).toEqual(clear);
  });

  test('cancellation, including a late receipt after abort, remains unresolved until same-ID replay', async () => {
    const abort = new AbortController();
    const paths: string[] = [];
    const writer = createLibraryWriter(
      requestOf(async (path, signal) => {
        if (path.endsWith('/session')) return { session_id: token };
        paths.push(path);
        if (paths.length === 1) {
          expect(signal).toBe(abort.signal);
          abort.abort();
        }
        return receipt();
      }),
    );
    const cancelled = await rejection(writer.write(clear, abort.signal));
    expect(unresolved(cancelled) && failure(cancelled).code === 'CORE_CANCELLED').toBe(true);
    expect((await writer.resolve())?.change).toEqual(clear);
    expect(paths).toEqual([operationPath(), operationPath()]);
  });

  test('unknown or expired known sessions never trigger automatic session replacement', async () => {
    const paths: string[] = [];
    const writer = createLibraryWriter(
      requestOf(async (path) => {
        paths.push(path);
        if (path.endsWith('/session')) return { session_id: token };
        throw Object.assign(new Error('expired session'), {
          code: 'LIBRARY_SESSION_UNKNOWN',
          status: 410,
        });
      }),
    );
    expect(unresolved(await rejection(writer.write(clear)))).toBe(true);
    expect(unresolved(await rejection(writer.resolve()))).toBe(true);
    expect(unresolved(await rejection(writer.write(remove)))).toBe(true);
    expect(paths).toEqual(['/api/v1/library/session', operationPath(), operationPath()]);
  });

  test('invalid session tokens cannot dispatch writes or discard the original pending change', async () => {
    const paths: string[] = [];
    const writer = createLibraryWriter(
      requestOf(async (path) => {
        paths.push(path);
        if (paths.length === 1) return { session_id: 'A'.repeat(32) };
        return path.endsWith('/session') ? { session_id: token } : receipt();
      }),
    );
    const invalid = await rejection(writer.write(remove));
    expect(unresolved(invalid) && failure(invalid).code === 'LIBRARY_SESSION_INVALID').toBe(true);
    expect((await writer.resolve())?.change).toEqual(remove);
    expect(paths).toEqual([
      '/api/v1/library/session',
      '/api/v1/library/session',
      operationPath(),
    ]);
  });

  test('controller revocation before dispatch or during lazy session creation cannot dispatch or replay operations', async () => {
    for (const initiallyAllowed of [false, true]) {
      const paths: string[] = [];
      let allowed = initiallyAllowed;
      let finish: (() => void) | undefined;
      const writer = createLibraryWriter(
        requestOf(
          async (path) =>
            new Promise((resolve) => {
              paths.push(path);
              finish = () => resolve({ session_id: token });
            }),
        ),
        () => allowed,
      );
      const pending = writer.write(remove);
      if (initiallyAllowed) {
        expect(paths).toEqual(['/api/v1/library/session']);
        allowed = false;
        finish?.();
      }
      const early = await rejection(pending);
      expect(unresolved(early) && failure(early).code === 'LIBRARY_OWNER_DISPOSED').toBe(true);
      const replay = await rejection(writer.resolve());
      expect(unresolved(replay) && failure(replay).code === 'LIBRARY_OWNER_DISPOSED').toBe(true);
      expect(paths).toEqual(initiallyAllowed ? ['/api/v1/library/session'] : []);
    }
  });

  test('account writers capture exact owner in session and every payload and receipt', async () => {
    const calls: { path: string; body?: unknown }[] = [];
    const owner_id = '00123456789012345678901234567890';
    const writer = createLibraryWriter(
      requestOf(async (path, _abort, body) => {
        calls.push({ path, body });
        return path.endsWith('/session')
          ? { session_id: token }
          : receipt('1', { status: 'committed', library: { ...empty, owner_id } });
      }),
    );
    expect((await writer.write({ ...clear, owner_id } as LibraryChange)).library.owner_id).toBe(
      owner_id,
    );
    expect(calls[0].body).toEqual({ owner_id });
    await rejection(writer.write(clear));
    expect(calls.length).toBe(2);
  });

  test('an account receipt cannot cross owner boundaries even with a correct operation identity', async () => {
    let reads = 0;
    const writer = createLibraryWriter(
      requestOf(async (path) =>
        path.endsWith('/session')
          ? { session_id: token }
          : receipt('1', {
            status: 'committed',
            library: { ...empty, owner_id: ++reads === 1 ? '456' : '123' },
          })
      ),
    );
    expect(unresolved(await rejection(writer.write({ ...clear, owner_id: '123' })))).toBe(true);
    expect(unresolved(await rejection(writer.write({ ...clear, owner_id: '456' })))).toBe(true);
    expect((await writer.resolve())?.library.owner_id).toBe('123');
  });

  test('reset rejects pending and in-flight work; successful same-owner reentry opens a fresh session', async () => {
    let finish: ((value: unknown) => void) | undefined;
    let sessions = 0;
    let operations = 0;
    const writer = createLibraryWriter(
      requestOf(async (path) => {
        if (path.endsWith('/session')) {
          sessions++;
          return { session_id: token };
        }
        operations++;
        if (operations === 1) {
          return new Promise((resolve) => {
            finish = resolve;
          });
        }
        return receipt('1', { status: 'committed', library: { ...empty, owner_id: '123' } });
      }),
    );
    const pending = writer.write({ ...clear, owner_id: '123' });
    await settle();
    let thrown: unknown;
    try {
      writer.reset();
    } catch (error) {
      thrown = error;
    }
    expect(thrown instanceof Error).toBe(true);
    finish?.(receipt('1', { status: 'committed', library: { ...empty, owner_id: '123' } }));
    await pending;
    writer.reset();
    expect((await writer.write({ ...clear, owner_id: '123' })).operation_id).toBe('1');
    expect(sessions).toBe(2);
  });

  test('invalid owner identifiers fail before any session is admitted', async () => {
    let requests = 0;
    for (const owner_id of ['0', '000', '-1', '1e4', '123 ', '1'.repeat(33), {}, 123]) {
      const writer = createLibraryWriter(
        requestOf(async () => {
          requests++;
        }),
      );
      await rejection(writer.write({ ...clear, owner_id } as unknown as LibraryChange));
    }
    expect(requests).toBe(0);
  });

  const drama = {
    series_id: '123',
    title: 'Synthetic compact card',
    cover: '',
    intro: '',
  };

  test('readable cloud history may lack a playable episode while malformed identities remain invalid', async () => {
    for (const video_id of [undefined, '456']) {
      const library = {
        ...empty,
        entries: [
          {
            drama,
            episode: 0,
            video_id,
            position: 0,
            duration: 30,
            completed: false,
            last_played_at: 1000,
          },
        ],
      };
      expect(validLibrarySnapshot(library)).toBe(true);
      const writer = createLibraryWriter(
        requestOf(async (path) =>
          path.endsWith('/session')
            ? { session_id: token }
            : receipt('1', { status: 'committed', library })
        ),
      );
      expect((await writer.write(clear)).library).toEqual(library);
      for (const patch of [
        { episode: -1 },
        { episode: 0.5 },
        { episode: 10001 },
        { episode: null },
        { video_id: '' },
        { video_id: '0' },
        { video_id: 'bad' },
        { video_id: null },
      ]) {
        expect(
          validLibrarySnapshot({ ...library, entries: [{ ...library.entries[0], ...patch }] }),
        ).toBe(false);
      }
    }
  });

  test('provider-qualified snapshots accept opaque IDs and reject malformed provider identities', () => {
    const drama = {
      provider_id: 'xifan',
      series_id: 'xifan:shanhai:3749590668411404',
      title: 'Provider card',
      cover: '',
      intro: '',
    };
    const entry = {
      drama,
      episode: 1,
      video_id: 'xifan:shanhai:3749590668411404:86733',
      position: 12,
      duration: 147,
      last_played_at: 1000,
      completed: false,
    };
    expect(validLibrarySnapshot({ ...empty, entries: [entry] })).toBe(true);
    expect(
      validLibrarySnapshot({ ...empty, favorites: [{ drama, favorite_at: 1000 }] }),
    ).toBe(true);
    for (const patch of [
      { provider_id: '', series_id: 'xifan:1' },
      { provider_id: 'Bad Provider', series_id: 'xifan:1' },
      { provider_id: 'xifan', series_id: '' },
      { provider_id: 'xifan', series_id: ' xifan:1' },
      { provider_id: 'xifan', series_id: 'xifan:\n1' },
      { provider_id: 'xifan', series_id: `xifan:${'a'.repeat(251)}` },
    ]) {
      expect(
        validLibrarySnapshot({
          ...empty,
          entries: [{ ...entry, drama: { ...drama, ...patch } }],
        }),
      ).toBe(false);
    }
    for (const video_id of ['', ' xifan:1', 'xifan:\n1', `xifan:${'a'.repeat(251)}`]) {
      expect(
        validLibrarySnapshot({
          ...empty,
          entries: [{ ...entry, video_id }],
        }),
      ).toBe(false);
    }
  });

  test('synthetic committed snapshots keep favorites independent of history at safe timestamp bounds', async () => {
    for (const favorite_at of [1, 1731600000000, Number.MAX_SAFE_INTEGER]) {
      const library = {
        ...empty,
        entries: [{ drama, episode: 2, video_id: '456', position: 30, last_played_at: 1000 }],
        favorites: [{ drama: { ...drama, series_id: '789' }, favorite_at }],
      };
      const writer = createLibraryWriter(
        requestOf(async (path) =>
          path.endsWith('/session')
            ? { session_id: token }
            : receipt('1', { status: 'committed', library })
        ),
      );
      const result = await writer.write(clear);
      expect(result.library).toEqual(library);
      expect(result.library.entries.map(({ drama }) => drama.series_id)).toEqual(['123']);
      expect(result.library.favorites.map(({ drama }) => drama.series_id)).toEqual(['789']);
    }
  });

  test('synthetic malformed favorite snapshots preserve the exact unresolved write until valid replay', async () => {
    const favorite = { drama, favorite_at: 1731600000000 };
    const invalid: unknown[] = [
      { owner_id: '', entries: [] },
      ...[null, {}, 'favorites'].map((favorites) => ({ ...empty, favorites })),
      ...[undefined, null, {}, { favorite_at: 1 }].map((entry) => ({
        ...empty,
        favorites: [entry],
      })),
      ...[undefined, null, 0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '1'].map(
        (favorite_at) => ({ ...empty, favorites: [{ drama, favorite_at }] }),
      ),
      ...[
        undefined,
        [],
        { ...drama, series_id: '0' },
        { ...drama, series_id: '1'.repeat(33) },
        { ...drama, title: 123 },
        { ...drama, cover: null },
        { ...drama, intro: false },
        { ...drama, episode_count: 10001 },
        { ...drama, episode_count: 1.5 },
        { ...drama, tags: ['valid', 1] },
        { ...drama, episodes: [] },
        { ...drama, episodes: [{ video_id: '456' }] },
      ].map((drama) => ({ ...empty, favorites: [{ ...favorite, drama }] })),
      { ...empty, favorites: [{ ...favorite, episode: 1 }] },
      { ...empty, favorites: [{ ...favorite, position: 30 }] },
      { ...empty, entries: [{ drama: { ...drama, episodes: [] } }] },
    ];
    for (const library of invalid) {
      let reads = 0;
      const writer = createLibraryWriter(
        requestOf(async (path) =>
          path.endsWith('/session')
            ? { session_id: token }
            : ++reads === 1
            ? receipt('1', { status: 'committed', library })
            : receipt()
        ),
      );
      const error = await rejection(writer.write(clear));
      expect(
        unresolved(error)
          && failure(error).code === 'LIBRARY_RECEIPT_INVALID'
          && failure(error).operation_id === '1',
      ).toBe(true);
      expect(unresolved(await rejection(writer.write(remove)))).toBe(true);
      expect(reads).toBe(1);
      expect((await writer.resolve())?.change).toEqual(clear);
      expect(reads).toBe(2);
    }
  });
}
