import { expect, test } from 'nsh/test';
import {
  type Account,
  configureTransport,
  CoreError,
  type Library,
} from '../../../core-client/src/index';
import { createDesktopStore } from '../../src/desktop/navigation';
import { deferred, rejection, settle } from './support';

const flush = () => settle(30);
const card = { series_id: '123', title: 'Synthetic', cover: '', intro: '' };

function snapshot() {
  return {
    account: {
      logged_in: true,
      owner_id: '123',
      owner_epoch: 'a'.repeat(32),
      sync: { state: 'local', pending: 0 },
      guest_history: { available: 2, total: 3 },
      qr_login_available: false,
      phone_login_available: false,
    } as Account & { guest_history: { available: number; total: number } },
    library: { owner_id: '123', entries: [], favorites: [] } as Library,
  };
}

type Snapshot = ReturnType<typeof snapshot>;
type Handler = (
  path: string,
  abort?: AbortSignal,
  body?: any,
  current?: Snapshot,
) => unknown;

function fixture(handler?: Handler) {
  let current = snapshot();
  const calls: { path: string; abort?: AbortSignal; body?: any }[] = [];
  configureTransport({
    mediaOrigin: 'http://127.0.0.1:1',
    request: async (path, abort, body) => {
      calls.push({ path, abort, body });
      const result = await handler?.(path, abort, body as any, current);
      if (result !== undefined) return result;
      if (path === '/api/v1/account') return current.account;
      if (path === '/api/v1/library') return current.library;
      if (path === '/api/v1/account/state') return current;
      if (path === '/api/v1/library/session') return { session_id: 'b'.repeat(32) };
      if (path === '/api/v1/providers') {
        return {
          providers: [
            {
              provider_id: 'hongguo',
              display_name: '红果',
              protocol_version: 1,
              enabled: true,
              trust: 'builtin',
              publisher: 'host',
              version: '1.0.0',
              capabilities: {
                detail: true,
                episodes: true,
                playback_resolve: true,
                search: true,
                browse: true,
                suggestions: true,
                seasons: true,
                rankings: true,
                calendar: true,
                account: true,
                share_resolve: false,
              },
              routes: [{ route_id: 'hongguo.app', kind: 'app', priority: 1, enabled: true }],
            },
          ],
        };
      }
      if (path.startsWith('/api/v1/category?')) {
        return {
          items: [],
          filters: [],
          has_more: false,
          session_id: 'c'.repeat(32),
          next_offset: 0,
        };
      }
      if (path.includes('/operation?')) {
        const payload = body as any;
        current = {
          ...current,
          library: {
            ...current.library,
            favorites: [{ drama: payload.drama, favorite_at: 1 }],
          } as Library,
        };
        const url = new URL(path, 'http://synthetic');
        return {
          session_id: url.searchParams.get('session_id'),
          operation_id: url.searchParams.get('operation_id'),
          outcome: { status: 'committed', library: current.library },
        };
      }
      throw new Error(`Unexpected synthetic request: ${path}`);
    },
  });
  return { store: createDesktopStore(), calls };
}

const codeOf = (error: unknown) => (error as { code?: string }).code;

export function registerAccountLibraryStoreTests() {
  test('playback lifecycle pause precedes update drains and account transitions without input dispatch', async () => {
    const f = fixture((path, _abort, _body, current) => {
      if (path === '/api/v1/account/command') {
        return { ...current, import_history: { imported: 0, remaining: 0 } };
      }
    });
    await flush();
    const events: string[] = [];
    const stale = f.store.registerPlayerPause(() => events.push('stale'));
    const unregister = f.store.registerPlayerPause(() => events.push('pause'));
    f.store.registerPlayerCheckpoint(() => events.push('checkpoint'));
    f.store.registerPlayerCommand(() => events.push('input'));
    stale();
    await f.store.prepareUpdate();
    expect(events).toEqual(['pause', 'checkpoint']);
    await f.store.importGuestHistory();
    expect(events).toEqual(['pause', 'checkpoint', 'pause', 'checkpoint']);
    unregister();
    await f.store.prepareUpdate();
    expect(events).toEqual(['pause', 'checkpoint', 'pause', 'checkpoint', 'checkpoint']);
  });

  test('guest import drains the existing writer and preserves the original import receipt', async () => {
    const write = deferred<unknown>();
    const receipt = { imported: 2, remaining: 0 };
    let operationPath: string | undefined;
    const f = fixture((path, _abort, body, current) => {
      if (path.includes('/operation?')) {
        operationPath = path;
        return write.promise;
      }
      if (path === '/api/v1/account/command') {
        expect(body).toEqual({
          owner_id: '123',
          owner_epoch: 'a'.repeat(32),
          command: { action: 'import_guest_history' },
        });
        return { ...current, import_history: receipt };
      }
    });
    await flush();
    const saving = f.store.setFavorite(card, true);
    await flush();
    const importing = f.store.importGuestHistory();
    await flush();
    expect(f.calls.some(({ path }) => path === '/api/v1/account/command')).toBe(false);
    write.resolve({
      session_id: 'b'.repeat(32),
      operation_id: new URL(operationPath!, 'http://synthetic').searchParams.get('operation_id'),
      outcome: { status: 'committed', library: snapshot().library },
    });
    await saving;
    expect(await importing).toEqual(receipt);
  });

  test('an aborted or queued guest import never dispatches an unaccepted command', async () => {
    for (const queued of [false, true]) {
      const sync = deferred<unknown>();
      const f = fixture((path, _abort, body) => {
        if (path === '/api/v1/account/command' && body.command.action === 'sync') {
          return sync.promise;
        }
      });
      await flush();
      const account = f.store.account();
      const library = f.store.library();
      const syncing = queued ? f.store.accountCommand({ action: 'sync' }) : undefined;
      if (syncing) await flush();
      const controller = new AbortController();
      if (!queued) controller.abort();
      const cancelled = rejection(f.store.importGuestHistory(controller.signal));
      controller.abort();
      await flush();
      expect(
        f.calls.filter(({ path, body }) =>
          path === '/api/v1/account/command' && body.command.action === 'import_guest_history'
        ).length,
      ).toBe(0);
      if (syncing) {
        sync.resolve({ account, library });
        await syncing;
      }
      expect(codeOf(await cancelled)).toBe('CORE_CANCELLED');
      expect(f.calls.filter(({ path }) => path === '/api/v1/account/state').length).toBe(0);
      expect(f.store.account()).toBe(account);
      expect(f.store.library()).toBe(library);
    }
  });

  test('aborting import while the accepted writer drains preserves its receipt and reconciles without import dispatch', async () => {
    const write = deferred<unknown>();
    const committed = {
      ...snapshot().library,
      favorites: [{ drama: card, favorite_at: 1 }],
    } as Library;
    let operationPath: string | undefined;
    const f = fixture((path, _abort, _body, current) => {
      if (path.includes('/operation?')) {
        operationPath = path;
        return write.promise;
      }
      if (path === '/api/v1/account/state') return { ...current, library: committed };
    });
    await flush();
    const saving = f.store.setFavorite(card, true);
    await flush();
    const controller = new AbortController();
    const importing = f.store.importGuestHistory(controller.signal);
    await flush();
    controller.abort();
    expect(f.calls.filter(({ path }) => path === '/api/v1/account/command').length).toBe(0);
    expect(f.calls.filter(({ path }) => path === '/api/v1/account/state').length).toBe(0);
    write.resolve({
      session_id: 'b'.repeat(32),
      operation_id: new URL(operationPath!, 'http://synthetic').searchParams.get('operation_id'),
      outcome: { status: 'committed', library: committed },
    });
    await saving;
    expect(await importing).toBeUndefined();
    expect(f.calls.filter(({ path }) => path.includes('/operation?')).length).toBe(1);
    expect(f.calls.filter(({ path }) => path === '/api/v1/account/command').length).toBe(0);
    expect(f.calls.filter(({ path }) => path === '/api/v1/account/state').length).toBe(1);
    expect(f.store.library()).toBe(committed);
    expect(f.store.isFavorite(card)).toBe(true);
    expect(f.store.library.state()).toBe('ready');
  });

  test('an accepted import aborted during delivery reconciles authoritative state without rollback or invented receipt counts', async () => {
    const command = deferred<unknown>();
    const authoritative = snapshot();
    authoritative.account.guest_history = { available: 0, total: 3 };
    let admittedAbort: AbortSignal | undefined;
    const f = fixture((path, abort) => {
      if (path === '/api/v1/account/command') {
        admittedAbort = abort;
        return command.promise;
      }
      if (path === '/api/v1/account/state') {
        expect(abort).toBeUndefined();
        return { ...authoritative, import_history: { imported: 999, remaining: 0 } };
      }
    });
    await flush();
    const controller = new AbortController();
    const importing = f.store.importGuestHistory(controller.signal);
    await flush();
    expect(admittedAbort).toBe(controller.signal);
    expect(admittedAbort!.aborted).toBe(false);
    controller.abort();
    expect(admittedAbort!.aborted).toBe(true);
    command.reject(
      new CoreError('Synthetic accepted request lost its receipt', 'CORE_CANCELLED', 499),
    );
    expect(await importing).toBeUndefined();
    expect(f.calls.filter(({ path }) => path === '/api/v1/account/command').length).toBe(1);
    expect(f.calls.filter(({ path }) => path === '/api/v1/account/state').length).toBe(1);
    expect(f.store.account()).toBe(authoritative.account);
    expect(f.store.library()).toBe(authoritative.library);
    expect(f.store.account()!.guest_history).toEqual({ available: 0, total: 3 });
    await f.store.setFavorite(card, true);
    expect(f.store.favoriteOperation()!.status).toBe('complete');
  });

  test('lost import receipt publishes authoritative state without inventing original counts', async () => {
    const f = fixture((path, _abort, _body, current) => {
      if (path === '/api/v1/account/command') throw new Error('Synthetic lost import receipt');
      if (path === '/api/v1/account/state') {
        return {
          ...current,
          account: { ...current!.account, guest_history: { available: 0, total: 3 } },
          import_history: { imported: 999, remaining: 0 },
        };
      }
    });
    await flush();
    expect(await f.store.importGuestHistory()).toBeUndefined();
    expect(f.store.account()!.guest_history).toEqual({ available: 0, total: 3 });
    expect(f.calls.filter(({ path }) => path === '/api/v1/account/command').length).toBe(1);
    await expect(f.store.accountCommand({ action: 'import_guest_history' })).rejects.toThrow();
  });

  test('explicit import rejections survive successful state reconciliation without fabricated counts', async () => {
    for (
      const [code, status] of [
        ['LIBRARY_SYNC_QUEUE_FULL', 409],
        ['ACCOUNT_OWNER_CHANGED', 409],
        ['LIBRARY_STORAGE_UNAVAILABLE', 500],
      ] as const
    ) {
      const rejected = new CoreError('Synthetic explicit import rejection', code, status);
      const f = fixture((path, _abort, _body, current) => {
        if (path === '/api/v1/account/command') throw rejected;
        if (path === '/api/v1/account/state') {
          return {
            ...current,
            account: { ...current!.account, guest_history: { available: 1, total: 3 } },
            import_history: { imported: 999, remaining: 0 },
          };
        }
      });
      await flush();
      const error = await rejection(f.store.importGuestHistory());
      expect(error).toBe(rejected);
      expect(f.store.account()!.guest_history).toEqual({ available: 1, total: 3 });
      expect(f.calls.filter(({ path }) => path === '/api/v1/account/command').length).toBe(1);
      expect(f.calls.filter(({ path }) => path === '/api/v1/account/state').length).toBe(1);
    }
  });

  test('uncertain core delivery reconciles current state without reconstructing import counts', async () => {
    for (const code of ['CORE_CANCELLED', 'CORE_RESPONSE_INVALID']) {
      const f = fixture((path, _abort, _body, current) => {
        if (path === '/api/v1/account/command') {
          throw new CoreError('Synthetic uncertain delivery', code, 499);
        }
        if (path === '/api/v1/account/state') {
          return { ...current, import_history: { imported: 999, remaining: 0 } };
        }
      });
      await flush();
      expect(await f.store.importGuestHistory()).toBeUndefined();
      expect(f.calls.filter(({ path }) => path === '/api/v1/account/command').length).toBe(1);
    }
  });

  test('failed authoritative import recovery remains rejected and cannot permit a favorite write', async () => {
    const f = fixture((path) => {
      if (path === '/api/v1/account/command' || path === '/api/v1/account/state') {
        throw new Error('Synthetic unavailable account state');
      }
    });
    await flush();
    await expect(f.store.importGuestHistory()).rejects.toThrow();
    expect(() => f.store.setFavorite(card, true)).toThrow();
    expect(f.calls.some(({ path }) => path.includes('/operation?'))).toBe(false);
  });

  test('authoritative refresh publishes account sync, guest statistics and library from one read', async () => {
    const next = snapshot();
    next.account.sync = { state: 'synced', pending: 0 } as never;
    next.account.guest_history = { available: 0, total: 3 };
    next.library = { ...next.library, favorites: [{ drama: card, favorite_at: 1 }] as never };
    const f = fixture((path) => (path === '/api/v1/account/state' ? next : undefined));
    await flush();
    f.calls.length = 0;
    await f.store.refreshAccountLibraryState();
    expect(f.store.account()).toBe(next.account);
    expect(f.store.library()).toBe(next.library);
    expect(f.calls.map(({ path }) => path)).toEqual(['/api/v1/account/state']);
    expect(f.store.libraryKind()).toBe('history');
    f.store.openLibrary('favorites');
    expect(f.store.libraryKind()).toBe('favorites');
    expect(f.store.section()).toBe('history');
  });

  test('queued refresh rechecks its active guard before any state read or owner transition', async () => {
    const command = deferred<unknown>();
    let active = true;
    let guardCalls = 0;
    const f = fixture((path) => {
      if (path === '/api/v1/account/command') return command.promise;
    });
    await flush();
    const syncing = f.store.accountCommand({ action: 'sync' });
    await flush();
    const refreshing = f.store.refreshAccountLibraryState(() => {
      guardCalls++;
      return active;
    });
    await flush();
    expect(guardCalls).toBe(0);
    active = false;
    command.resolve(snapshot());
    await syncing;
    await refreshing;
    expect(guardCalls).toBe(1);
    expect(f.calls.filter(({ path }) => path === '/api/v1/account/state').length).toBe(0);

    // A skipped observation must not reset an existing operation or seal new writes.
    await f.store.setFavorite(card, true);
    const operation = f.store.favoriteOperation();
    const library = f.store.library();
    expect(operation!.status).toBe('complete');
    await f.store.refreshAccountLibraryState(() => false);
    expect(f.store.favoriteOperation()).toBe(operation);
    expect(f.store.library()).toBe(library);
    expect(f.calls.filter(({ path }) => path === '/api/v1/account/state').length).toBe(0);
    await f.store.setFavorite(card, false);
  });

  test('a transient account observation failure preserves committed data and leaves writes and reloads usable', async () => {
    const f = fixture((path) => {
      if (path === '/api/v1/account/state') throw new Error('Synthetic transient read failure');
    });
    await flush();
    const account = f.store.account();
    const library = f.store.library();
    await expect(f.store.refreshAccountLibraryState()).rejects.toThrow();
    expect(f.store.account()).toBe(account);
    expect(f.store.library()).toBe(library);
    await f.store.setFavorite(card, true);
    expect(f.store.favoriteOperation()!.status).toBe('complete');
    const reads = f.calls.filter(({ path }) => path === '/api/v1/library').length;
    await f.store.library.refetch();
    expect(f.calls.filter(({ path }) => path === '/api/v1/library').length).toBe(reads + 1);
  });

  test('same-scope observations preserve partial history and favorite management jobs and writer identities', async () => {
    for (const kind of ['history', 'favorites'] as const) {
      let failed = false;
      let library: Library = {
        ...snapshot().library,
        entries: [
          {
            drama: card as never,
            episode: 1,
            video_id: '456',
            last_played_at: 1000,
          } as never,
        ],
        favorites: [{ drama: card, favorite_at: 1000 } as never],
      };
      const f = fixture((path, _abort, _body, current) => {
        if (path === '/api/v1/library') return library;
        if (path === '/api/v1/account/state') return { ...current, library };
        if (path.includes('/operation?')) {
          const url = new URL(path, 'http://synthetic');
          const identity = {
            session_id: url.searchParams.get('session_id'),
            operation_id: url.searchParams.get('operation_id'),
          };
          if (!failed) {
            failed = true;
            return {
              ...identity,
              outcome: {
                status: 'failed',
                code: 'LIBRARY_STORAGE_UNAVAILABLE',
                error: 'Synthetic disk failure',
              },
            };
          }
          library = { ...library, [kind === 'history' ? 'entries' : 'favorites']: [] };
          return { ...identity, outcome: { status: 'committed', library } };
        }
      });
      await flush();
      const management = kind === 'history'
        ? f.store.historyManagement
        : f.store.favoritesManagement;
      await management.remove(['123']);
      const job = management.operation();
      expect(job!.status).toBe('partial');
      expect(job!.remainingIds).toEqual(['123']);
      await f.store.refreshAccountLibraryState();
      expect(management.operation()).toBe(job);
      await management.retry(job!.id);
      expect(management.operation()!.status).toBe('complete');
      expect(f.calls.filter(({ path }) => path === '/api/v1/library/session').length).toBe(1);
      expect(
        f.calls
          .filter(({ path }) => path.includes('/operation?'))
          .map(({ path }) => new URL(path, 'http://synthetic').searchParams.get('operation_id')),
      ).toEqual(['1', '2']);
    }
  });

  test('an observation guard is rechecked after draining an accepted write and before state dispatch', async () => {
    const write = deferred<unknown>();
    let active = true;
    let operationPath: string | undefined;
    const f = fixture((path) => {
      if (path.includes('/operation?')) {
        operationPath = path;
        return write.promise;
      }
    });
    await flush();
    const saving = f.store.setFavorite(card, true);
    await flush();
    const refreshing = f.store.refreshAccountLibraryState(() => active);
    await flush();
    active = false;
    write.resolve({
      session_id: 'b'.repeat(32),
      operation_id: new URL(operationPath!, 'http://synthetic').searchParams.get('operation_id'),
      outcome: { status: 'committed', library: snapshot().library },
    });
    await saving;
    await refreshing;
    expect(f.calls.filter(({ path }) => path === '/api/v1/account/state').length).toBe(0);
    expect(f.store.favoriteOperation()!.status).toBe('complete');
    expect(f.store.library.state()).toBe('ready');
  });

  test('a late observation cannot publish after navigation or overwrite a newer admitted favorite', async () => {
    for (const change of ['navigation', 'favorite'] as const) {
      const state = deferred<unknown>();
      let active = true;
      let stateAbort: AbortSignal | undefined;
      const f = fixture((path, abort) => {
        if (path === '/api/v1/account/state') {
          stateAbort = abort;
          return state.promise;
        }
      });
      await flush();
      const account = f.store.account();
      const refreshing = f.store.refreshAccountLibraryState(() => active);
      await flush();
      if (change === 'navigation') active = false;
      else {
        await f.store.setFavorite(card, true);
        expect(stateAbort!.aborted).toBe(true);
      }
      const library = f.store.library();
      const stale = snapshot();
      stale.account.sync = { state: 'synced', pending: 0 } as never;
      state.resolve(stale);
      await refreshing;
      expect(f.store.account()).toBe(account);
      expect(f.store.library()).toBe(library);
      expect(f.store.library.state()).toBe('ready');
    }
  });

  test('an unsolicited owner epoch change is not published by a same-scope observation', async () => {
    const next = snapshot();
    next.account.owner_epoch = 'c'.repeat(32);
    const f = fixture((path) => (path === '/api/v1/account/state' ? next : undefined));
    await flush();
    const account = f.store.account()!;
    const error = await rejection(f.store.refreshAccountLibraryState());
    expect(codeOf(error)).toBe('ACCOUNT_OWNER_CHANGED');
    expect(f.store.account()).toBe(account);
    await f.store.setFavorite(card, true);
    expect(f.store.favoriteOperation()!.ownerEpoch).toBe(account.owner_epoch);
  });

  test('an observation cannot replace a lost favorite receipt or retry its desired state implicitly', async () => {
    let attempts = 0;
    const f = fixture((path) => {
      if (path.includes('/operation?') && ++attempts === 1) {
        throw new Error('Synthetic lost receipt');
      }
    });
    await flush();
    await f.store.setFavorite(card, true);
    const job = f.store.favoriteOperation()!;
    expect(job.status).toBe('unresolved');
    await f.store.refreshAccountLibraryState();
    expect(attempts).toBe(1);
    expect(f.store.favoriteOperation()).toBe(job);
    expect(f.calls.filter(({ path }) => path === '/api/v1/account/state').length).toBe(0);
    await f.store.retryFavorite(job.id);
    expect(f.store.favoriteOperation()!.status).toBe('complete');
    expect(attempts).toBe(2);
    expect(
      new Set(
        f.calls.filter(({ path }) => path.includes('/operation?')).map(({ path }) => path),
      ).size,
    ).toBe(1);
    await f.store.refreshAccountLibraryState();
    expect(f.calls.filter(({ path }) => path === '/api/v1/account/state').length).toBe(1);
  });

  test('authoritative recovery after an uncertain account command still releases its owner barrier', async () => {
    let unavailable = true;
    const f = fixture((path) => {
      if (path === '/api/v1/account/command' || (path === '/api/v1/account/state' && unavailable)) {
        throw new Error('Synthetic unavailable owner response');
      }
    });
    await flush();
    await expect(f.store.importGuestHistory()).rejects.toThrow();
    let thrown: unknown;
    try {
      f.store.setFavorite(card, true);
    } catch (error) {
      thrown = error;
    }
    expect(codeOf(thrown)).toBe('LIBRARY_OWNER_TRANSITION');
    unavailable = false;
    await f.store.refreshAccountLibraryState();
    await f.store.setFavorite(card, true);
    expect(f.store.favoriteOperation()!.status).toBe('complete');
  });

  test('remote history without a playable identity remains readable through observations and favorite receipts', async () => {
    const next = snapshot();
    next.library = {
      ...next.library,
      entries: [
        {
          drama: card as never,
          episode: 0,
          position: 0,
          duration: 30,
          completed: false,
          last_played_at: 1000,
        } as never,
      ],
    };
    const f = fixture((path) => {
      if (path === '/api/v1/library') return next.library;
      if (path === '/api/v1/account/state') return next;
      if (path.includes('/operation?')) {
        const url = new URL(path, 'http://synthetic');
        next.library = {
          ...next.library,
          favorites: [{ drama: card, favorite_at: 1000 } as never],
        };
        return {
          session_id: url.searchParams.get('session_id'),
          operation_id: url.searchParams.get('operation_id'),
          outcome: { status: 'committed', library: next.library },
        };
      }
    });
    await flush();
    expect(f.store.library.state()).toBe('ready');
    await f.store.refreshAccountLibraryState();
    await f.store.setFavorite(card, true);
    expect(f.store.favoriteOperation()!.status).toBe('complete');
    expect(f.store.library()!.entries[0].episode).toBe(0);
    expect(f.store.library()!.entries[0].video_id).toBeUndefined();
    expect(f.store.isFavorite(card as never)).toBe(true);
  });
}
