import { signal } from 'nsh';
import { expect, test } from 'nsh/test';
import { type Account, type captureRequest, CoreError } from '../../../core-client/src/index';
import { createFollowState } from '../../src/follow-state';
import { deferred, settle, withLocale } from './support';

export function registerFollowStateTests() {
  const account = (owner_id = '123', owner_epoch = 'first') =>
    ({
      logged_in: !!owner_id,
      owner_id,
      owner_epoch,
    }) as Account;
  const snapshot = (ids: string[] = [], scope = account()) => ({
    owner_id: scope.owner_id,
    owner_epoch: scope.owner_epoch,
    items: ids.map((series_id) => ({ series_id })),
  });
  const receipt = (intent: { owner_id: string; owner_epoch: string }, ids: string[]) => ({
    ...intent,
    acknowledged: true,
    confirmed: true,
    snapshot: snapshot(ids, intent as Account),
  });

  function fixture(
    handler?: (
      path: string,
      abort?: AbortSignal,
      body?: { series_id: string; enabled: boolean; owner_id: string; owner_epoch: string },
      account?: Account,
    ) => Promise<unknown> | unknown,
    initial = account(),
    visible = true,
  ) {
    const owner = signal(initial);
    const active = signal(visible);
    const windowVisible = signal(true);
    const calls: {
      path: string;
      abort?: AbortSignal;
      body?: { series_id: string; enabled: boolean; owner_id: string; owner_epoch: string };
    }[] = [];
    let members: string[] = [];
    const request = (async (
      path: string,
      abort?: AbortSignal,
      body?: { series_id: string; enabled: boolean; owner_id: string; owner_epoch: string },
    ) => {
      calls.push({ path, abort, body });
      const result = await handler?.(path, abort, body, owner());
      if (result !== undefined) return result;
      if (!body) return snapshot(members, owner());
      members = body.enabled
        ? [...new Set([...members, body.series_id])]
        : members.filter((id) => id !== body.series_id);
      return receipt(body, members);
    }) as unknown as ReturnType<typeof captureRequest>;
    return {
      state: createFollowState(request, owner, active, windowVisible),
      owner,
      active,
      windowVisible,
      calls,
    };
  }

  test('guest and hidden pages issue no follow requests; entering reads one complete current snapshot', async () => {
    const f = fixture(undefined, account(''), false);
    f.active.set(true);
    await settle();
    expect(f.calls.length).toBe(0);
    f.owner.set(account());
    await settle();
    expect(f.calls.length).toBe(1);
    expect(f.state.membership('456')).toBe(false);
    expect(f.state.snapshot()).toEqual(snapshot());
    f.state.dispose();
  });

  test('failed refresh keeps the previous list stale and cannot infer absence or permit writes', () =>
    withLocale('zh', async () => {
      let fail = false;
      const f = fixture(() => {
        if (fail) {
          throw new CoreError('Synthetic later-page failure', 'ACCOUNT_FOLLOW_INCOMPLETE', 502);
        }
        return snapshot(['456']);
      });
      await settle();
      const before = f.state.snapshot();
      fail = true;
      await f.state.refresh();
      expect(f.state.snapshot()).toBe(before);
      expect(f.state.stale()).toBe(true);
      expect(f.state.membership('456')).toBeUndefined();
      await f.state.set('789', true);
      expect(f.calls.some(({ body }) => body)).toBe(false);
      expect(f.state.error()).toMatch(/未完整读取/);
      f.state.dispose();
    }));

  test('pending mutation neither changes membership optimistically nor admits duplicate or conflicting writes', async () => {
    const response = deferred<unknown>();
    const f = fixture((_path, _abort, body) => (body ? response.promise : undefined));
    await settle();
    const pending = f.state.set('456', true);
    await settle();
    expect(f.state.membership('456')).toBe(false);
    expect(f.state.mutation()?.state).toBe('pending');
    await f.state.set('789', true);
    await f.state.retry();
    await f.state.refresh();
    expect(f.calls.length).toBe(2);
    response.resolve(receipt(f.calls.at(-1)!.body!, ['456']));
    await pending;
    expect(f.state.membership('456')).toBe(true);
    expect(f.state.mutation()).toBeUndefined();
    f.state.dispose();
  });

  test('lost write response reconciles through a GET without reposting the intent', async () => {
    let applied = false;
    const f = fixture((_path, _abort, body) => {
      if (body) {
        applied = true;
        throw new Error('Synthetic lost reply');
      }
      return snapshot(applied ? ['456'] : []);
    });
    await settle();
    await f.state.set('456', true);
    expect(f.state.membership('456')).toBe(true);
    expect(f.state.mutation()).toBeUndefined();
    expect(f.calls.map(({ body }) => (body ? 'POST' : 'GET'))).toEqual(['GET', 'POST', 'GET']);
    f.state.dispose();
  });

  test('failed uncertain reconciliation retains its original intent; explicit retry cannot bypass a failed read', async () => {
    let fail = false;
    const f = fixture(() => {
      if (fail) throw new Error('Synthetic unavailable');
    });
    await settle();
    fail = true;
    await f.state.set('456', true);
    expect(f.state.mutation()).toEqual({ series_id: '456', enabled: true, state: 'unknown' });
    const calls = f.calls.length;
    await f.state.retry();
    expect(f.calls.length).toBe(calls + 1);
    expect(f.calls.at(-1)?.body).toBeUndefined();
    expect(f.state.stale()).toBe(true);
    f.state.dispose();
  });

  test('ACK with mismatching readback stays unconfirmed; explicit retry first reads then resends original absolute target', async () => {
    let attempts = 0;
    const f = fixture((_path, _abort, body) => {
      if (body && ++attempts === 1) return { ...receipt(body, []), confirmed: false };
    });
    await settle();
    await f.state.set('456', true);
    expect(f.state.mutation()?.state).toBe('unconfirmed');
    expect(f.state.membership('456')).toBeUndefined();
    await f.state.set('789', true);
    await f.state.retry();
    expect(f.calls.map(({ body }) => (body ? 'POST' : 'GET'))).toEqual([
      'GET',
      'POST',
      'GET',
      'POST',
    ]);
    expect(f.calls[1].body).toEqual(f.calls[3].body);
    expect(f.state.membership('456')).toBe(true);
    expect(f.state.membership('789')).toBe(false);
    f.state.dispose();
  });

  test('explicit business rejection is not converted to success by automatic reconciliation', () =>
    withLocale('zh', async () => {
      const f = fixture((_path, _abort, body) => {
        if (body) throw new CoreError('Synthetic rejection', 'ACCOUNT_FOLLOW_REJECTED', 502);
      });
      await settle();
      await f.state.set('456', true);
      expect(f.calls.length).toBe(2);
      expect(f.state.mutation()).toBeUndefined();
      expect(f.state.error()).toMatch(/未接受/);
      expect(f.state.stale()).toBe(true);
      f.state.dispose();
    }));

  test('a late aborted read cannot overwrite a newer read or confirmed mutation snapshot', async () => {
    const old = deferred<unknown>();
    let reads = 0;
    const f = fixture((_path, _abort, body) => {
      if (!body && ++reads === 2) return old.promise;
    });
    await settle();
    const reading = f.state.refresh();
    await settle();
    const oldAbort = f.calls.at(-1)?.abort;
    await f.state.refresh();
    await f.state.set('456', true);
    old.resolve(snapshot(['789']));
    await reading;
    expect(oldAbort?.aborted).toBe(true);
    expect(f.state.snapshot()).toEqual(snapshot(['456']));
    f.state.dispose();
  });

  test('leaving during a write retains unknown intent and reentry reads without replay or stale publication', async () => {
    const write = deferred<unknown>();
    let reads = 0;
    const f = fixture((_path, _abort, body) =>
      body ? write.promise : snapshot(++reads > 1 ? ['456'] : [])
    );
    await settle();
    const pending = f.state.set('456', true);
    await settle();
    const abort = f.calls.at(-1)?.abort;
    f.active.set(false);
    expect(abort?.aborted).toBe(true);
    expect(f.state.mutation()?.state).toBe('unknown');
    write.resolve(receipt(f.calls.at(-1)!.body!, ['456']));
    await pending;
    expect(f.state.stale()).toBe(true);
    f.active.set(true);
    await settle();
    expect(f.state.mutation()).toBeUndefined();
    expect(f.state.membership('456')).toBe(true);
    expect(f.calls.filter(({ body }) => body).length).toBe(1);
    f.state.dispose();
  });

  test('leaving a settled page keeps the snapshot current until reentry refresh begins', async () => {
    const f = fixture(() => snapshot(['456']));
    await settle();
    expect(f.state.membership('456')).toBe(true);
    f.active.set(false);
    expect(f.state.stale()).toBe(false);
    f.active.set(true);
    await settle();
    expect(f.state.membership('456')).toBe(true);
    expect(f.state.stale()).toBe(false);
    expect(f.calls.filter(({ body }) => body).length).toBe(0);
    f.state.dispose();
  });

  test('background keeps an accepted write settling and only pauses optional reads', async () => {
    const write = deferred<unknown>();
    let reads = 0;
    const f = fixture((_path, _abort, body) =>
      body ? write.promise : snapshot(++reads > 1 ? ['456'] : [])
    );
    await settle();
    const pending = f.state.set('456', true);
    await settle();
    const abort = f.calls.at(-1)?.abort;
    f.windowVisible.set(false);
    await settle();
    expect(abort?.aborted).toBe(false);
    expect(f.state.mutation()?.state).toBe('pending');
    write.resolve(receipt(f.calls.at(-1)!.body!, ['456']));
    await pending;
    expect(f.state.mutation()).toBeUndefined();
    expect(f.state.stale()).toBe(false);
    expect(f.state.membership('456')).toBe(true);
    await f.state.refresh();
    expect(f.calls.filter(({ body }) => !body).length).toBe(1);
    f.windowVisible.set(true);
    await settle();
    expect(f.calls.filter(({ body }) => !body).length).toBe(2);
    f.state.dispose();
  });

  test('background cancels a pending read and returning reads again without stale publication', async () => {
    const read = deferred<unknown>();
    let reads = 0;
    const f = fixture((_path, _abort, body) =>
      body
        ? undefined
        : ++reads === 1
        ? snapshot([])
        : reads === 2
        ? read.promise
        : snapshot(['456'])
    );
    await settle();
    const pending = f.state.refresh();
    await settle();
    const abort = f.calls.at(-1)?.abort;
    f.windowVisible.set(false);
    await settle();
    expect(abort?.aborted).toBe(true);
    read.resolve(snapshot(['999']));
    await pending;
    expect(f.state.membership('999')).toBeUndefined();
    expect(f.state.snapshot()).toEqual(snapshot([]));
    f.windowVisible.set(true);
    await settle();
    expect(reads).toBe(3);
    expect(f.state.membership('456')).toBe(true);
    f.state.dispose();
  });

  test('A to B to A epoch rotation clears private data and fences late mutation responses', async () => {
    const write = deferred<unknown>();
    const f = fixture((_path, _abort, body) => (body ? write.promise : undefined));
    await settle();
    const pending = f.state.set('456', true);
    await settle();
    const intent = f.calls.at(-1)!.body!;
    f.owner.set(account('789', 'second'));
    expect(f.state.snapshot()).toBeUndefined();
    expect(f.state.mutation()).toBeUndefined();
    await settle();
    f.owner.set(account('123', 'third'));
    await settle();
    write.resolve(receipt(intent, ['456']));
    await pending;
    expect(f.state.snapshot()).toEqual(snapshot([], account('123', 'third')));
    f.owner.set(account(''));
    expect(f.state.snapshot()).toBeUndefined();
    expect(f.state.membership('456')).toBeUndefined();
    f.state.dispose();
  });

  test('dispose aborts transport and fences continuation without awaiting an uncancellable caller', async () => {
    const read = deferred<unknown>();
    const f = fixture(() => read.promise);
    await settle();
    f.state.dispose();
    expect(f.calls[0].abort?.aborted).toBe(true);
    expect(f.state.loading()).toBe(false);
    read.resolve(snapshot(['456']));
    await settle();
    expect(f.state.snapshot()).toBeUndefined();
    f.active.set(false);
    f.active.set(true);
    expect(f.calls.length).toBe(1);
  });
}
