import { expect, test } from 'nsh/test';
import type { captureRequest, Library } from '../../../core-client/src/index';
import { createLibraryState } from '../../src/library-state';
import { deferred, settle } from './support';

type Scope = { owner_id: string; owner_epoch: string };
type Handler = (path: string, abort?: AbortSignal, body?: any) => unknown;
type Request = ReturnType<typeof captureRequest>;

const requestOf = (fn: Handler) => fn as unknown as Request;

const snapshot = (owner_id = ''): Library => ({ owner_id, favorites: [], entries: [] });
const progress = (owner_id = '', position = 1) => ({
  action: 'progress' as const,
  owner_id,
  drama: { series_id: '123', title: 'Synthetic', cover: '', intro: '' },
  episode: 1,
  video_id: '456',
  position,
  duration: 100,
  completed: false,
});

function fixture(handler: Handler = () => {}, accountScope?: () => Scope | undefined) {
  const calls: { path: string; abort?: AbortSignal; body?: any }[] = [];
  let sessions = 0;
  const state = createLibraryState(
    requestOf(async (path, abort, body) => {
      calls.push({ path, abort, body });
      const result = handler(path, abort, body);
      if (result !== undefined) return result;
      if (path.endsWith('/session')) return { session_id: String(++sessions).padStart(32, 'a') };
      if (path.startsWith('/api/v1/library/operation?')) {
        const url = new URL(path, 'http://synthetic');
        return {
          session_id: url.searchParams.get('session_id'),
          operation_id: url.searchParams.get('operation_id'),
          outcome: { status: 'committed', library: snapshot(body.owner_id) },
        };
      }
      return snapshot();
    }),
    accountScope,
  );
  return { state, calls, sessions: () => sessions };
}

const card = (series_id = '123') => ({
  series_id,
  title: 'Synthetic',
  cover: '',
  intro: '',
});
const favorite = (series_id = '123', value = true, owner_id = '') => ({
  action: 'favorite' as const,
  owner_id,
  drama: card(series_id),
  value,
});
const favoriteSnapshot = (ids: string[], owner_id = '') => ({
  ...snapshot(owner_id),
  favorites: ids.map((id) => ({ drama: card(id), favorite_at: 1000 })),
});
const committed = (path: string, library: unknown) => {
  const url = new URL(path, 'http://synthetic');
  return {
    session_id: url.searchParams.get('session_id'),
    operation_id: url.searchParams.get('operation_id'),
    outcome: { status: 'committed', library },
  };
};

export function registerLibraryOwnerTransitionTests() {
  test('transition synchronously blocks new admission and reads while draining accepted writes', async () => {
    const write = deferred<unknown>();
    const switched = deferred<Library>();
    let original: string | undefined;
    const f = fixture((path) => {
      if (path.startsWith('/api/v1/library/operation?') && !original) {
        original = path;
        return write.promise;
      }
    });
    await settle();
    const saved = f.state.save(progress());
    await settle();
    let dispatched = false;
    const transition = f.state.transitionOwner(async () => {
      dispatched = true;
      return switched.promise;
    });
    expect(f.state.ownerBlocked()).toBe(true);
    await f.state.save(progress('', 2));
    await f.state.library.refetch();
    await settle();
    expect(dispatched).toBe(false);
    expect(f.calls.filter(({ path }) => path === '/api/v1/library').length).toBe(1);
    const url = new URL(original!, 'http://synthetic');
    write.resolve({
      session_id: url.searchParams.get('session_id'),
      operation_id: '1',
      outcome: { status: 'committed', library: snapshot() },
    });
    await saved;
    await settle();
    expect(dispatched).toBe(true);
    switched.resolve(snapshot('123'));
    await transition;
    expect(f.state.ownerBlocked()).toBe(false);
    expect(f.state.library()!.owner_id).toBe('123');
    expect(f.state.warning()).toBe('');
    await f.state.save(progress('123'));
    expect(f.sessions()).toBe(2);
  });

  test('an unconfirmed account command keeps all writes sealed until authoritative recovery', async () => {
    const f = fixture();
    await settle();
    await expect(
      f.state.transitionOwner(async () => {
        throw new Error('lost response');
      }),
    ).rejects.toThrow();
    expect(f.state.ownerBlocked()).toBe(true);
    await f.state.save(progress());
    await f.state.library.refetch();
    expect(f.sessions()).toBe(0);
    expect(f.calls.length).toBe(1);
    await f.state.transitionOwner(async () => snapshot('123'));
    expect(f.state.ownerBlocked()).toBe(false);
    await f.state.save(progress('123'));
    expect(f.sessions()).toBe(1);
  });

  test('stale same-owner reads cannot overwrite a completed owner round trip and each return opens a new session', async () => {
    const stale = deferred<unknown>();
    let reads = 0;
    const f = fixture((path, _abort, body) => {
      if (path === '/api/v1/library' && !body && ++reads === 2) return stale.promise;
    });
    await settle();
    await f.state.save(progress());
    const read = f.state.library.refetch();
    await settle();
    await f.state.transitionOwner(async () => snapshot('123'));
    await f.state.save(progress('123'));
    await f.state.transitionOwner(async () => snapshot());
    stale.resolve({
      owner_id: '',
      favorites: [],
      entries: [{ drama: { series_id: '999', title: 'stale' } }],
    });
    await read;
    expect(f.state.library()).toEqual(snapshot());
    await f.state.save(progress());
    expect(f.sessions()).toBe(3);
  });

  test('transition resolves accepted failed progress before executing the owner command', async () => {
    let writes = 0;
    const f = fixture((path) => {
      if (path.startsWith('/api/v1/library/operation?') && ++writes === 1) {
        return Promise.reject(new Error('synthetic lost receipt'));
      }
    });
    await settle();
    await f.state.save(progress());
    let commandWrites = 0;
    await f.state.transitionOwner(async () => {
      commandWrites = writes;
      return snapshot('123');
    });
    expect(commandWrites).toBe(2);
    expect(f.state.warning()).toBe('');
    expect(f.state.library()!.owner_id).toBe('123');
  });

  test('a malformed owner snapshot leaves the barrier sealed and concurrent transitions cannot race', async () => {
    const gate = deferred<Library>();
    const f = fixture();
    await settle();
    const transition = f.state.transitionOwner(() => gate.promise);
    await expect(f.state.transitionOwner(async () => snapshot('456'))).rejects.toThrow();
    gate.resolve(snapshot('invalid'));
    await expect(transition).rejects.toThrow();
    expect(f.state.ownerBlocked()).toBe(true);
    expect(f.state.library()!.owner_id).toBe('');
    await f.state.transitionOwner(async () => snapshot('123'));
    expect(f.state.library()!.owner_id).toBe('123');
  });

  test('a rejected stale-owner checkpoint cannot poison the new owner retry queue', async () => {
    const f = fixture();
    await settle();
    await f.state.transitionOwner(async () => snapshot('123'));
    await f.state.save(progress(''));
    await f.state.transitionOwner(async () => snapshot('456'));
    expect(f.state.library()!.owner_id).toBe('456');
    expect(f.sessions()).toBe(0);
  });

  test('a read invalidated while waiting on accepted writes never dispatches or schedules a redundant replacement', async () => {
    const first = deferred<unknown>();
    const second = deferred<unknown>();
    const paths: string[] = [];
    const f = fixture((path) => {
      if (path.includes('/operation?')) {
        paths.push(path);
        return paths.length === 1 ? first.promise : second.promise;
      }
    });
    await settle();
    const savingFirst = f.state.save(progress('', 20));
    await settle();
    const waitingRead = f.state.library.refetch();
    const savingSecond = f.state.save(progress('', 40));
    await settle();
    first.resolve(committed(paths[0], snapshot()));
    await savingFirst;
    await settle();
    expect(paths.length).toBe(2);
    expect(f.calls.filter(({ path }) => path === '/api/v1/library').length).toBe(1);
    second.resolve(committed(paths[1], snapshot()));
    await savingSecond;
    await waitingRead;
    await settle();
    expect(f.calls.filter(({ path }) => path === '/api/v1/library').length).toBe(1);
    expect(f.state.library.loading()).toBe(false);
  });

  test('shutdown aborts an unknown-owner initial read without dispatching a checkpoint or removal', async () => {
    const read = deferred<unknown>();
    let signal: AbortSignal | undefined;
    const f = fixture((path, abort) => {
      if (path === '/api/v1/library') {
        signal = abort;
        return read.promise;
      }
    });
    await settle();
    await f.state.save(progress());
    expect(() => f.state.management.remove(['123'])).toThrow();
    const finish = f.state.beginShutdown(() => {});
    await f.state.drain();
    finish();
    expect(signal!.aborted).toBe(true);
    expect(f.calls.map(({ path }) => path)).toEqual(['/api/v1/library']);
    expect(f.state.library()).toBeUndefined();
    expect(f.state.management.operation()).toBeUndefined();
    read.resolve(snapshot());
    await settle();
    expect(f.state.library()).toBeUndefined();
  });

  test('favorites and checkpoints use one ordered session, exact season IDs and immutable desired membership', async () => {
    const gate = deferred<unknown>();
    let firstPath: string | undefined;
    const f = fixture((path, _abort, body) => {
      if (path.startsWith('/api/v1/library/operation?') && body.action === 'progress') {
        firstPath = path;
        return gate.promise;
      }
      if (path.startsWith('/api/v1/library/operation?')) {
        return committed(path, favoriteSnapshot([body.drama.series_id]));
      }
    });
    await settle();
    const saving = f.state.save(progress());
    const input = favorite('124');
    const adding = f.state.favorite(input);
    input.drama.series_id = '999';
    input.value = false;
    await settle();
    expect(f.state.favoriteOperation()!.status).toBe('pending');
    expect(f.state.library()!.favorites).toEqual([]);
    expect(f.calls.filter(({ path }) => path.includes('/operation?')).length).toBe(1);
    gate.resolve(committed(firstPath!, snapshot()));
    await Promise.all([saving, adding]);
    const operations = f.calls.filter(({ path }) => path.includes('/operation?'));
    expect(f.sessions()).toBe(1);
    expect(new URL(operations[1].path, 'http://synthetic').searchParams.get('operation_id')).toBe(
      '2',
    );
    expect(operations[1].body).toEqual(favorite('124'));
    expect(f.state.library()!.entries).toEqual([]);
    expect(f.state.library()!.favorites[0].drama.series_id).toBe('124');
    expect(f.state.favoriteOperation()!.status).toBe('complete');
  });

  test('lost favorite receipts prohibit toggles and GET until same-ID recovery then refresh newer sync data', async () => {
    let attempts = 0;
    let reads = 0;
    const paths: { path: string; body: unknown }[] = [];
    const f = fixture((path, _abort, body) => {
      if (path === '/api/v1/library') {
        return ++reads === 1 ? snapshot() : favoriteSnapshot(['123', '124']);
      }
      if (path.includes('/operation?')) {
        paths.push({ path, body });
        if (++attempts === 1) throw new Error('Synthetic committed receipt lost');
        return committed(path, favoriteSnapshot(['123']));
      }
    });
    await settle();
    await f.state.favorite(favorite());
    expect(f.state.favoriteOperation()!.status).toBe('unresolved');
    expect(f.state.library()!.favorites).toEqual([]);
    expect(() => f.state.favorite(favorite('123', false))).toThrow();
    await f.state.library.refetch();
    expect(reads).toBe(1);
    expect(f.state.library.state()).toBe('ready');
    await f.state.retryFavorite(f.state.favoriteOperation()!.id);
    await settle();
    expect(paths[0]).toEqual(paths[1]);
    expect(reads).toBe(2);
    expect(f.state.library()!.favorites.map(({ drama }) => drama.series_id)).toEqual([
      '123',
      '124',
    ]);
    expect(f.state.favoriteOperation()!.status).toBe('complete');
  });

  test('a known favorite failure retries the same boolean with a new operation identity', async () => {
    const paths: { path: string; body: unknown }[] = [];
    const f = fixture((path, _abort, body) => {
      if (!path.includes('/operation?')) return;
      paths.push({ path, body });
      if (paths.length === 1) {
        const receipt = committed(path, snapshot());
        return {
          ...receipt,
          outcome: { status: 'failed', code: 'LIBRARY_IO', error: 'Synthetic failure' },
        };
      }
      return committed(path, favoriteSnapshot(['123']));
    });
    await settle();
    await f.state.favorite(favorite());
    expect(f.state.favoriteOperation()!.status).toBe('failed');
    expect(() => f.state.assertSaved()).toThrow();
    await f.state.retryFavorite(f.state.favoriteOperation()!.id);
    expect(f.state.favoriteOperation()!.status).toBe('complete');
    expect(new URL(paths[1].path, 'http://synthetic').searchParams.get('operation_id')).toBe('2');
    expect(paths[0].body).toEqual(paths[1].body);
  });

  test('favorite cancellation and device-local clear preserve history and distinct category recovery', async () => {
    const history = { drama: card(), episode: 1, position: 2, last_played_at: 1 };
    let library: Record<string, unknown> = {
      ...favoriteSnapshot(['123', '124']),
      entries: [history],
    };
    const f = fixture((path, _abort, body) => {
      if (path === '/api/v1/library') return library;
      if (path.includes('/operation?')) {
        expect(body.kind).toBe('favorites');
        library = {
          ...library,
          favorites: body.action === 'clear'
            ? []
            : (library.favorites as { drama: { series_id: string } }[]).filter(
              ({ drama }) => drama.series_id !== body.series_id,
            ),
        };
        return committed(path, library);
      }
    });
    await settle();
    await f.state.favoritesManagement.remove(['123']);
    expect(f.state.management.operation()).toBeUndefined();
    expect(f.state.library()!.favorites.map(({ drama }) => drama.series_id)).toEqual(['124']);
    expect(f.state.library()!.entries).toEqual([history]);
    await f.state.favoritesManagement.clear();
    expect(f.state.library()!.favorites).toEqual([]);
    expect(f.state.library()!.entries).toEqual([history]);
    expect(f.state.favoritesManagement.operation()!.status).toBe('complete');
  });

  test('backgrounding ignores stale sync reads but still drains accepted favorites and refreshes on return', async () => {
    const stale = deferred<unknown>();
    const write = deferred<unknown>();
    let writePath: string | undefined;
    let reads = 0;
    const f = fixture((path) => {
      if (path === '/api/v1/library') {
        return ++reads === 2 ? stale.promise : favoriteSnapshot(reads > 2 ? ['123', '124'] : []);
      }
      if (path.includes('/operation?')) {
        writePath = path;
        return write.promise;
      }
    });
    await settle();
    const reading = f.state.library.refetch();
    await settle();
    const saving = f.state.favorite(favorite());
    f.state.setActive(false);
    await settle();
    write.resolve(committed(writePath!, favoriteSnapshot(['123'])));
    await saving;
    stale.resolve(favoriteSnapshot(['999']));
    await reading;
    expect(f.state.library()!.favorites.map(({ drama }) => drama.series_id)).toEqual(['123']);
    expect(reads).toBe(2);
    f.state.setActive(true);
    await settle();
    expect(f.state.library()!.favorites.map(({ drama }) => drama.series_id)).toEqual([
      '123',
      '124',
    ]);
    expect(reads).toBe(3);
  });

  test('A to B to A invalidates old refreshes and clears favorite UI jobs with fresh writer sessions', async () => {
    let scope: Scope = { owner_id: '', owner_epoch: 'a'.repeat(32) };
    const stale = deferred<unknown>();
    let reads = 0;
    const f = fixture(
      (path, _abort, body) => {
        if (path === '/api/v1/library') return ++reads === 2 ? stale.promise : snapshot();
        if (path.includes('/operation?')) {
          return committed(path, favoriteSnapshot([body.drama.series_id], body.owner_id));
        }
      },
      () => scope,
    );
    await settle();
    await f.state.favorite(favorite());
    const read = f.state.library.refetch();
    await settle();
    await f.state.transitionOwner(
      async () => snapshot('123'),
      () => {
        scope = { owner_id: '123', owner_epoch: 'b'.repeat(32) };
      },
    );
    await f.state.favorite(favorite('124', true, '123'));
    await f.state.transitionOwner(
      async () => snapshot(),
      () => {
        scope = { owner_id: '', owner_epoch: 'c'.repeat(32) };
      },
    );
    stale.resolve(favoriteSnapshot(['999']));
    await read;
    expect(f.state.favoriteOperation()).toBeUndefined();
    expect(f.state.library()).toEqual(snapshot());
    await f.state.favorite(favorite('125'));
    expect(f.sessions()).toBe(3);
    expect(f.state.library()!.favorites[0].drama.series_id).toBe('125');
  });

  test('late receipts with a changed core owner epoch cannot publish favorite membership', async () => {
    let scope: Scope = { owner_id: '', owner_epoch: 'a'.repeat(32) };
    const gate = deferred<unknown>();
    let path: string | undefined;
    const f = fixture(
      (next) => {
        if (next.includes('/operation?')) {
          path = next;
          return gate.promise;
        }
      },
      () => scope,
    );
    await settle();
    const pending = f.state.favorite(favorite());
    await settle();
    expect(f.state.favoriteOperation()!.ownerEpoch).toBe('a'.repeat(32));
    scope = { ...scope, owner_epoch: 'b'.repeat(32) };
    gate.resolve(committed(path!, favoriteSnapshot(['123'])));
    await pending;
    expect(f.state.library()).toEqual(snapshot());
    expect(f.state.favoriteOperation()!.status).toBe('failed');
    expect(f.state.favoriteOperation()!.ownerEpoch).toBe('a'.repeat(32));
    expect(() => f.state.retryFavorite(f.state.favoriteOperation()!.id)).toThrow();
  });

  test('owner switches resolve a lost favorite before changing scope, keeping original desired state', async () => {
    let attempts = 0;
    let callsAtSwitch = 0;
    const f = fixture((path) => {
      if (!path.includes('/operation?')) return;
      if (++attempts === 1) throw new Error('Synthetic favorite response lost');
      return committed(path, favoriteSnapshot(['123']));
    });
    await settle();
    await f.state.favorite(favorite());
    await f.state.transitionOwner(async () => {
      callsAtSwitch = attempts;
      return snapshot('123');
    });
    expect(callsAtSwitch).toBe(2);
    expect(f.state.favoriteOperation()).toBeUndefined();
    expect(f.state.library()!.owner_id).toBe('123');
  });

  test('shutdown seals favorite admission while draining the accepted write and final checkpoint', async () => {
    const gate = deferred<unknown>();
    let firstPath: string | undefined;
    const f = fixture((path, _abort, body) => {
      if (!path.includes('/operation?')) return;
      if (body.action === 'favorite') {
        firstPath = path;
        return gate.promise;
      }
      return committed(path, favoriteSnapshot(['123']));
    });
    await settle();
    const saving = f.state.favorite(favorite());
    const finish = f.state.beginShutdown(() => {
      void f.state.save(progress());
    });
    let drained = false;
    const draining = f.state.drain().then(() => {
      drained = true;
    });
    await settle();
    expect(drained).toBe(false);
    expect(() => f.state.favorite(favorite('124'))).toThrow();
    gate.resolve(committed(firstPath!, favoriteSnapshot(['123'])));
    await Promise.all([saving, draining]);
    f.state.assertSaved();
    finish();
    expect(f.calls.filter(({ path }) => path.includes('/operation?')).length).toBe(2);
    expect(f.state.library()!.entries).toEqual([]);
  });

  test('epoch changes during lazy session creation fence the old favorite before operation dispatch', async () => {
    let scope: Scope = { owner_id: '', owner_epoch: 'a'.repeat(32) };
    const session = deferred<unknown>();
    const f = fixture(
      (path) => (path.endsWith('/session') ? session.promise : undefined),
      () => scope,
    );
    await settle();
    const pending = f.state.favorite(favorite());
    await settle();
    scope = { ...scope, owner_epoch: 'b'.repeat(32) };
    session.resolve({ session_id: 'a'.repeat(32) });
    await pending;
    expect(f.calls.filter(({ path }) => path.includes('/operation?')).length).toBe(0);
    expect(f.state.library()).toEqual(snapshot());
    expect(f.state.favoriteOperation()!.status).toBe('unresolved');
  });

  test('explicit favorite false affects only the exact season and retains viewing history', async () => {
    const history = { drama: card('123'), episode: 1, position: 2, last_played_at: 1 };
    let library: Record<string, unknown> = {
      ...favoriteSnapshot(['123', '124']),
      entries: [history],
    };
    const changes: unknown[] = [];
    const f = fixture((path, _abort, body) => {
      if (path === '/api/v1/library') return library;
      if (!path.includes('/operation?')) return;
      changes.push(body);
      library = {
        ...library,
        favorites: (library.favorites as { drama: { series_id: string } }[]).filter(
          ({ drama }) => drama.series_id !== body.drama.series_id,
        ),
      };
      return committed(path, library);
    });
    await settle();
    await f.state.favorite(favorite('124', false));
    expect(changes).toEqual([favorite('124', false)]);
    expect(f.state.library()!.favorites.map(({ drama }) => drama.series_id)).toEqual(['123']);
    expect(f.state.library()!.entries).toEqual([history]);
  });

  test('history partial removal still replays the exact receipt and history clear preserves favorites', async () => {
    let library: Record<string, unknown> = {
      ...favoriteSnapshot(['123']),
      entries: ['123', '124'].map((id) => ({
        drama: card(id),
        episode: 1,
        last_played_at: 1,
      })),
    };
    const receipts = new Map<string, unknown>();
    let lost = false;
    const paths: string[] = [];
    const f = fixture((path, _abort, body) => {
      if (path === '/api/v1/library') return library;
      if (!path.includes('/operation?')) return;
      paths.push(path);
      if (receipts.has(path)) return receipts.get(path);
      expect(body.kind).toBe('history');
      library = {
        ...library,
        entries: body.action === 'clear'
          ? []
          : (library.entries as { drama: { series_id: string } }[]).filter(
            ({ drama }) => drama.series_id !== body.series_id,
          ),
      };
      const receipt = committed(path, library);
      receipts.set(path, receipt);
      if (body.series_id === '124' && !lost) {
        lost = true;
        throw new Error('Synthetic removal receipt lost');
      }
      return receipt;
    });
    await settle();
    await f.state.management.remove(['123', '124']);
    const job = f.state.management.operation()!;
    expect(job.status).toBe('unresolved');
    expect(job.completedIds).toEqual(['123']);
    expect(job.remainingIds).toEqual(['124']);
    await f.state.management.retry(job.id);
    expect(paths[1]).toBe(paths[2]);
    expect(f.state.management.operation()!.status).toBe('complete');
    await f.state.management.clear();
    expect(f.state.library()!.entries).toEqual([]);
    expect(f.state.library()!.favorites.map(({ drama }) => drama.series_id)).toEqual(['123']);
  });

  test('shutdown cancels an outstanding sync observation and never publishes or restarts it', async () => {
    const stale = deferred<unknown>();
    let reads = 0;
    const f = fixture((path) =>
      path === '/api/v1/library' && ++reads === 2 ? stale.promise : undefined
    );
    await settle();
    const reading = f.state.library.refetch();
    await settle();
    const finish = f.state.beginShutdown(() => {});
    stale.resolve(favoriteSnapshot(['999']));
    await reading;
    await f.state.library.refetch();
    await f.state.drain();
    finish();
    expect(f.state.library()).toEqual(snapshot());
    expect(reads).toBe(2);
  });

  test('management recovery publishes the terminal failed state of an earlier lost favorite receipt', async () => {
    let attempts = 0;
    const f = fixture((path) => {
      if (!path.includes('/operation?')) return;
      if (++attempts === 1) throw new Error('Synthetic favorite failed receipt lost');
      const url = new URL(path, 'http://synthetic');
      return {
        session_id: url.searchParams.get('session_id'),
        operation_id: url.searchParams.get('operation_id'),
        outcome: {
          status: 'failed',
          code: 'LIBRARY_STORAGE_UNAVAILABLE',
          error: 'Synthetic terminal favorite failure',
        },
      };
    });
    await settle();
    await f.state.favorite(favorite());
    expect(f.state.favoriteOperation()!.status).toBe('unresolved');
    await f.state.management.clear();
    const job = f.state.management.operation()!;
    expect(job.status).toBe('unresolved');
    await f.state.management.retry(job.id);
    expect(f.state.favoriteOperation()!.status).toBe('failed');
    expect(f.state.management.operation()!.status).toBe('partial');
    expect(attempts).toBe(2);
  });
}
