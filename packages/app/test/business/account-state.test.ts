import { signal } from 'nsh';
import { expect, test } from 'nsh/test';
import type {
  Account,
  AccountCommand,
  GuestHistoryImportResult,
} from '../../../core-client/src/index';
import { accountCountries, createAccountState } from '../../src/account-state';
import { createAccountLibrary } from '../../src/AccountLibrary';
import type { Store } from '../../src/store';
import { resolveText } from '../../src/i18n';
import { deferred, settle, withLocale } from './support';

export function registerAccountStateTests() {
  function fixture(
    handler: (
      command: AccountCommand,
      abort: AbortSignal | undefined,
      account: Account,
    ) => Promise<Account>,
    active?: () => boolean,
  ) {
    let time = 100_000;
    let serial = 0;
    let account = {
      logged_in: false,
      sync: { state: 'local', pending: 0 },
      owner_id: '',
      qr_login_available: true,
      phone_login_available: true,
    } as Account;
    const calls: { command: AccountCommand; abort?: AbortSignal }[] = [];
    const timers = new Map<number, { work: () => void; at: number }>();
    const command = async (input: AccountCommand, abort?: AbortSignal) => {
      calls.push({ command: input, abort });
      const result = await handler(input, abort, account);
      if (!abort?.aborted) account = result;
      return result;
    };
    const flow = createAccountState({
      account: () => account,
      active,
      now: () => time,
      schedule: (work, delay) => {
        const id = ++serial;
        timers.set(id, { work, at: time + delay });
        return id;
      },
      clear: (id) => timers.delete(id as number),
      onChange: () => {},
      command,
    });
    return {
      flow,
      command,
      calls,
      timers,
      account: () => account,
      async advance(ms: number) {
        const until = time + ms;
        for (;;) {
          const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
          if (!next || next[1].at > until) break;
          time = next[1].at;
          timers.delete(next[0]);
          next[1].work();
          await settle();
        }
        time = until;
        await settle();
      },
    };
  }

  const qr = (id = 'qr-1', extra: Record<string, unknown> = {}) => ({
    id,
    method: 'qr' as const,
    state: 'pending' as const,
    expires_at: 180_000,
    image: 'data:image/png;base64,verified',
    ...extra,
  });
  const phone = (extra: Record<string, unknown> = {}) => ({
    id: 'phone-1',
    method: 'phone' as const,
    state: 'code_sent' as const,
    expires_at: 180_000,
    ...extra,
  });

  test('QR polls every 1800 ms, reports core errors, and never auto-generates an attempt', () =>
    withLocale('zh', async () => {
      let polls = 0;
      const f = fixture(async (command, _abort, account) => ({
        ...account,
        login: qr(
          'qr-1',
          command.action === 'qr_poll'
            ? ++polls === 1
              ? { state: 'scanned' }
              : { state: 'failed', error: '扫码验证失败' }
            : {},
        ),
      }));
      expect(f.calls.length).toBe(0);
      await f.flow.startQr();
      await f.advance(1799);
      expect(f.calls.length).toBe(1);
      await f.advance(1);
      expect(f.flow.state().login?.state).toBe('scanned');
      await f.advance(1800);
      expect(resolveText(f.flow.state().error)).toBe('账号操作未完成，请重试。');
      await f.advance(10_000);
      expect(f.calls.length).toBe(3);
      f.flow.dispose();
    }));

  test('refresh, method changes, leaving the flow and dispose fence late responses and cancel known attempts separately', async () => {
    for (const stop of ['method', 'leave', 'dispose']) {
      const result = deferred<Account>();
      const f = fixture(async (command, _abort, account) => {
        if (command.action === 'qr_poll') return result.promise;
        return { ...account, login: command.action === 'cancel' ? undefined : qr() };
      });
      await f.flow.startQr();
      await f.advance(1800);
      const old = f.calls[1].abort;
      if (stop === 'method') f.flow.setMethod('phone');
      else if (stop === 'leave') f.flow.setActive(false);
      else f.flow.dispose();
      expect(old?.aborted).toBe(true);
      await settle();
      expect(f.calls[2].command).toEqual({ action: 'cancel', id: 'qr-1' });
      expect(f.calls[2].abort).toBeUndefined();
      result.resolve({ ...f.account(), logged_in: true, owner_id: '123' });
      await settle();
      expect(f.account().logged_in).toBe(false);
      expect(f.flow.state().login).toBeUndefined();
      expect(f.timers.size).toBe(0);
    }
  });

  test('a stale start response cannot install or poll a new attempt after refresh', async () => {
    const first = deferred<Account>();
    let starts = 0;
    const f = fixture(async (_command, _abort, account) =>
      ++starts === 1 ? first.promise : { ...account, login: qr('new') }
    );
    const pending = f.flow.startQr();
    await settle();
    const cancelled = f.flow.cancel();
    await cancelled;
    await f.flow.startQr();
    first.resolve({ ...f.account(), login: qr('old') });
    await pending;
    expect(f.flow.state().login?.id).toBe('new');
    await f.advance(1800);
    const last = f.calls.at(-1)?.command;
    expect(last && 'id' in last ? last.id : undefined).toBe('new');
    f.flow.dispose();
  });

  test('phone numbers use 14 real region bounds; SMS is sent only by the explicit send action', async () => {
    const f = fixture(async (command, _abort, account) => ({
      ...account,
      login: command.action === 'cancel' ? undefined : phone(),
    }));
    expect(accountCountries.length).toBe(14);
    f.flow.setMethod('phone');
    f.flow.setPhone('123');
    await f.flow.sendCode();
    expect(f.calls.length).toBe(0);
    f.flow.setPhone('13800138000');
    expect(f.calls.length).toBe(0);
    await f.flow.useExistingCode();
    expect(f.calls.at(-1)?.command).toEqual({
      action: 'phone_start',
      country_code: '+86',
      phone: '13800138000',
      send_code: false,
    });
    await f.flow.sendCode();
    expect((f.calls.at(-1)?.command as { send_code?: boolean } | undefined)?.send_code).toBe(
      true,
    );
    f.flow.setCode('12');
    await f.flow.submit();
    expect(f.calls.at(-1)?.command.action).toBe('phone_start');
    f.flow.setCode('123456');
    await f.flow.submit();
    expect(f.calls.at(-1)?.command).toEqual({
      action: 'phone_login',
      id: 'phone-1',
      code: '123456',
    });
    f.flow.dispose();
  });

  test('cooldown keeps elapsed time across method changes and expires_at is Unix milliseconds', async () => {
    const f = fixture(async (command, _abort, account) => ({
      ...account,
      login: command.action === 'cancel'
        ? undefined
        : phone({ retry_after: 3, expires_at: 104_000 }),
    }));
    f.flow.setMethod('phone');
    f.flow.setPhone('13800138000');
    await f.flow.sendCode();
    expect(f.flow.state().retryIn).toBe(3);
    await f.flow.sendCode();
    expect(f.calls.length).toBe(1);
    f.flow.setMethod('qr');
    await f.advance(3000);
    expect(f.flow.state().retryIn).toBe(0);
    f.flow.setMethod('phone');
    await f.flow.useExistingCode();
    await f.advance(1000);
    expect(f.flow.state().expired).toBe(true);
    expect(f.calls.at(-1)?.command.action).toBe('cancel');
    f.flow.dispose();
  });

  test('upstream SMS verification requires an explicit query and failed input remains editable', () =>
    withLocale('zh', async () => {
      const f = fixture(async (command, _abort, account) => {
        if (command.action === 'phone_login') {
          return {
            ...account,
            login: phone({ state: 'mfa', sms_number: '1069', sms_content: 'verify' }),
          };
        }
        if (command.action === 'phone_verify') throw new Error('尚未收到短信');
        return { ...account, login: phone() };
      });
      f.flow.setMethod('phone');
      f.flow.setPhone('13800138000');
      await f.flow.useExistingCode();
      f.flow.setCode('123456');
      await f.flow.submit();
      expect(f.flow.state().login?.state).toBe('mfa');
      await f.advance(5000);
      expect(f.calls.length).toBe(2);
      await f.flow.verify();
      expect(resolveText(f.flow.state().error)).toBe('账号操作未完成，请重试');
      expect(f.flow.state().phone).toBe('13800138000');
      expect(f.flow.state().code).toBe('123456');
      f.flow.dispose();
    }));

  test('a lost cancellation remains a barrier until the exact old attempt is explicitly confirmed', () =>
    withLocale('zh', async () => {
      let cancellations = 0;
      const f = fixture(async (command, _abort, account) => {
        if (command.action === 'cancel') {
          if (++cancellations === 1) throw new Error('取消结果未确认');
          return { ...account, login: undefined };
        }
        return { ...account, login: qr(`qr-${f.calls.length}`) };
      });
      await f.flow.startQr();
      await f.flow.startQr();
      expect(f.calls.length).toBe(2);
      expect(resolveText(f.flow.state().error)).toBe('账号操作未完成，请重试');
      expect(f.flow.state().busy).toBe(false);
      await f.flow.startQr();
      expect(f.calls[2].command).toEqual({ action: 'cancel', id: 'qr-1' });
      expect(f.calls[3].command.action).toBe('qr_start');
      f.flow.dispose();
    }));

  test('an initially inactive account owner cannot start QR, phone or logout commands', async () => {
    let active = false;
    const f = fixture(async (command, _abort, account) => ({
      ...account,
      login: command.action === 'cancel' ? undefined : phone(),
    }), () => active);
    try {
      f.flow.setMethod('phone');
      f.flow.setPhone('13800138000');
      await f.flow.useExistingCode();
      await f.flow.sendCode();
      await f.flow.startQr();
      await f.flow.logout();
      expect(f.calls).toEqual([]);
      expect(f.timers.size).toBe(0);
      expect(f.flow.state().busy).toBe(false);

      active = true;
      f.flow.setActive(true);
      await f.flow.useExistingCode();
      expect(f.calls.map(({ command }) => command.action)).toEqual(['phone_start']);
      expect(f.flow.state().login?.id).toBe('phone-1');
    } finally {
      f.flow.dispose();
      await settle();
    }
  });

  test('the exact owning route fences commands and polling when another account route has the same name', async () => {
    const retained = { name: 'account' };
    const current = { name: 'account' };
    let top = retained;
    const f = fixture(async (command, _abort, account) => ({
      ...account,
      login: command.action === 'cancel' ? undefined : qr(),
    }), () => top === retained);
    try {
      await f.flow.startQr();
      expect(f.flow.state().login?.id).toBe('qr-1');
      top = current;
      expect(top.name).toBe(retained.name);
      // Do not call setActive yet: queued input/poll callbacks must consult the real guard too.
      await f.flow.startQr();
      await f.flow.logout();
      await f.advance(5400);
      expect(f.calls.map(({ command }) => command.action)).toEqual(['qr_start']);
      expect(f.flow.state().busy).toBe(false);

      f.flow.setActive(false);
      await settle();
      expect(f.calls.map(({ command }) => command.action)).toEqual(['qr_start', 'cancel']);
      expect(f.timers.size).toBe(0);
    } finally {
      f.flow.dispose();
      await settle();
    }
  });

  test('an in-flight poll cannot update a retained account view after a different same-name route takes ownership', async () => {
    const retained = { name: 'account' };
    const current = { name: 'account' };
    let top = retained;
    const response = deferred<Account>();
    const f = fixture(async (command, _abort, account) => {
      if (command.action === 'qr_poll') return response.promise;
      return { ...account, login: command.action === 'cancel' ? undefined : qr() };
    }, () => top === retained);
    try {
      await f.flow.startQr();
      await f.advance(1800);
      expect(f.calls.at(-1)?.command.action).toBe('qr_poll');
      top = current;
      response.resolve({ ...f.account(), login: qr('qr-1', { state: 'scanned' }) });
      await settle();
      expect(f.flow.state().login?.state).toBe('pending');
      await f.advance(5400);
      expect(f.calls.map(({ command }) => command.action)).toEqual(['qr_start', 'qr_poll']);
      f.flow.setActive(false);
      await settle();
      expect(f.flow.state().login).toBeUndefined();
      expect(f.timers.size).toBe(0);
      expect(f.calls.at(-1)?.command).toEqual({ action: 'cancel', id: 'qr-1' });
    } finally {
      f.flow.dispose();
      await settle();
    }
  });

  test('disposing a retained inactive owner cannot cancel the newer active route attempt', async () => {
    const retained = { name: 'account' };
    const current = { name: 'account' };
    let top = retained;
    let starts = 0;
    const f = fixture(async (command, _abort, account) => ({
      ...account,
      login: command.action === 'cancel' ? undefined : qr(`attempt-${++starts}`),
    }), () => top === retained);
    let newer: ReturnType<typeof createAccountState> | undefined;
    try {
      await f.flow.startQr();
      top = current;
      f.flow.setActive(false);
      await settle();
      newer = createAccountState({
        account: f.account,
        command: f.command,
        active: () => top === current,
        now: () => 100_000,
        onChange: () => {},
      });
      await newer.startQr();
      expect(f.account().login?.id).toBe('attempt-2');
      const before = f.calls.length;

      f.flow.dispose();
      await settle();
      expect(f.calls.slice(before)).toEqual([]);
      expect(f.account().login?.id).toBe('attempt-2');
      expect(newer.state().login?.id).toBe('attempt-2');
      expect(
        f.calls.filter(({ command }) => command.action === 'cancel').map(({ command }) => command),
      ).toEqual([
        { action: 'cancel', id: 'attempt-1' },
      ]);
    } finally {
      f.flow.dispose();
      newer?.dispose();
      await settle();
    }
  });

  /** Queue ports record admission separately from a model calling the Store. The Store's actual
   * transaction/reconciliation queue has its own tests; these assert the guards this model sends. */
  function libraryModel() {
    const snapshot = signal<Account>({
      logged_in: true,
      owner_id: 'account-1',
      owner_epoch: 'epoch-1',
      sync: { state: 'idle', pending: 0 },
      guest_history: { total: 2, available: 2 },
      qr_login_available: true,
      phone_login_available: true,
    });
    const active = signal(true);
    const reads: { owns: () => boolean; release: () => void }[] = [];
    const imports: {
      abort?: AbortSignal;
      release: () => void;
      receipt: ReturnType<typeof deferred<GuestHistoryImportResult | undefined>>;
    }[] = [];
    const admittedReads: string[] = [];
    const admittedImports: string[] = [];
    const commands: AccountCommand[] = [];
    const store = {
      account: Object.assign(() => snapshot(), { loading: () => false }),
      refreshAccountLibraryState(owns: () => boolean) {
        const gate = deferred();
        const owner = snapshot().owner_epoch;
        reads.push({ owns, release: () => gate.resolve() });
        return gate.promise.then(() => {
          if (owns()) admittedReads.push(owner);
        });
      },
      importGuestHistory(abort?: AbortSignal) {
        const gate = deferred();
        const receipt = deferred<GuestHistoryImportResult | undefined>();
        const owner = snapshot().owner_epoch;
        imports.push({ abort, receipt, release: () => gate.resolve() });
        return gate.promise.then(() => {
          if (abort?.aborted) throw new Error('Queued import was cancelled before admission');
          admittedImports.push(owner);
          return receipt.promise;
        });
      },
      async accountCommand(command: AccountCommand) {
        commands.push(command);
        return snapshot();
      },
    } as unknown as Store;
    const model = createAccountLibrary(store, { active, signedIn: () => snapshot().logged_in });
    return { model, snapshot, active, reads, imports, admittedReads, admittedImports, commands };
  }

  test('AccountLibrary exposes scoped operation data, never confirmation, navigation or source/focus state', async () => {
    const f = libraryModel();
    try {
      expect(typeof f.model.ownerKey()).toBe('string');
      expect(f.model.available()).toBe(2);
      expect(f.model.importing()).toBe(false);
      for (const name of [
        'confirmation',
        'openImport',
        'closeImport',
        'importOpen',
        'returnImportFocus',
        'openLibrary',
        'dialogOpen',
        'returnSource',
      ]) {
        expect(Object.keys(f.model)).not.toContain(name);
      }
      expect(await f.model.importHistory('another-owner')).toBe(false);
      expect(f.imports).toEqual([]);
      f.active.set(false);
      await settle();
      expect(await f.model.importHistory(f.model.ownerKey())).toBe(false);
      f.model.sync();
      f.model.retryFailure();
      expect(f.imports).toEqual([]);
      expect(f.commands).toEqual([]);
      expect(f.reads).toEqual([]);
    } finally {
      f.active.set(false);
      await settle();
    }
  });

  for (const invalidation of ['inactive', 'owner-change'] as const) {
    test(`AccountLibrary queued reads and imports are not admitted after ${invalidation}`, async () => {
      const f = libraryModel();
      try {
        const confirmedOwner = f.model.ownerKey();
        f.model.retryFailure();
        const pending = f.model.importHistory(confirmedOwner);
        const read = f.reads[0];
        const write = f.imports[0];
        expect(read.owns()).toBe(true);
        expect(write.abort?.aborted).toBe(false);
        expect(f.admittedReads).toEqual([]);
        expect(f.admittedImports).toEqual([]);

        if (invalidation === 'inactive') f.active.set(false);
        else f.snapshot.update((account) => ({ ...account, owner_epoch: 'epoch-2' }));
        await settle();
        expect(read.owns()).toBe(false);
        expect(write.abort?.aborted).toBe(true);
        read.release();
        write.release();
        expect(await pending).toBe(false);
        await settle();
        expect(f.admittedReads).toEqual([]);
        expect(f.admittedImports).toEqual([]);
        expect(f.model.resultMessage()).toBe('');
        expect(f.model.reconciled()).toBe(false);
        expect(f.model.failure()).toBe('');
        expect(await f.model.importHistory(confirmedOwner)).toBe(false);
        expect(f.imports.length).toBe(1);
        if (invalidation === 'inactive') {
          f.model.retryFailure();
          expect(f.reads.length).toBe(1);
          expect(f.model.syncDisabled()).toBe(true);
          expect(f.model.importDisabled()).toBe(true);
        } else {
          f.model.retryFailure();
          expect(f.reads.length).toBe(2);
          expect(f.reads[1].owns()).toBe(true);
          f.reads[1].release();
          await settle();
          expect(f.admittedReads).toEqual(['epoch-2']);
        }
      } finally {
        f.active.set(false);
        await settle();
      }
    });
  }

  test('AccountLibrary accepts one confirmed receipt, retains partial counts and never duplicates a pending import', () =>
    withLocale('zh', async () => {
      const f = libraryModel();
      try {
        const owner = f.model.ownerKey();
        const pending = f.model.importHistory(owner);
        expect(f.model.importing()).toBe(true);
        expect(await f.model.importHistory(owner)).toBe(false);
        expect(f.imports.length).toBe(1);
        f.imports[0].release();
        await settle();
        expect(f.admittedImports).toEqual(['epoch-1']);
        f.snapshot.update((account) => ({ ...account, guest_history: { total: 2, available: 1 } }));
        f.imports[0].receipt.resolve({ imported: 1, remaining: 1 });
        expect(await pending).toBe(true);
        expect(f.model.importing()).toBe(false);
        expect(f.model.resultMessage()).toBe('已合并 1 条记录，还剩 1 条可合并。');
        expect(f.model.available()).toBe(1);
        expect(f.model.reconciled()).toBe(false);
        expect(f.model.failure()).toBe('');
      } finally {
        f.active.set(false);
        await settle();
      }
    }));

  test('AccountLibrary keeps a reconciled missing receipt distinct from invented completion counts', () =>
    withLocale('zh', async () => {
      const f = libraryModel();
      try {
        const pending = f.model.importHistory(f.model.ownerKey());
        f.imports[0].release();
        await settle();
        f.snapshot.update((account) => ({ ...account, guest_history: { total: 2, available: 0 } }));
        f.imports[0].receipt.resolve(undefined);
        expect(await pending).toBe(true);
        expect(f.model.reconciled()).toBe(true);
        expect(f.model.resultMessage()).toBe('');
        expect(f.model.available()).toBe(0);
        expect(f.admittedImports).toEqual(['epoch-1']);
      } finally {
        f.active.set(false);
        await settle();
      }
    }));

  test('AccountLibrary cannot publish a late receipt after leaving or roll back an already admitted core snapshot', async () => {
    const f = libraryModel();
    try {
      const pending = f.model.importHistory(f.model.ownerKey());
      f.imports[0].release();
      await settle();
      expect(f.admittedImports).toEqual(['epoch-1']);
      f.active.set(false);
      await settle();
      expect(f.imports[0].abort?.aborted).toBe(true);
      // The queue's admitted write can still commit/reconcile authoritative state after UI exit.
      f.snapshot.update((account) => ({ ...account, guest_history: { total: 2, available: 0 } }));
      f.imports[0].receipt.resolve({ imported: 2, remaining: 0 });
      expect(await pending).toBe(false);
      expect(f.snapshot().guest_history?.available).toBe(0);
      expect(f.model.resultMessage()).toBe('');
      expect(f.model.reconciled()).toBe(false);
      expect(f.model.failure()).toBe('');
    } finally {
      f.active.set(false);
      await settle();
    }
  });

  test('background cooldown resumes from elapsed wall time and inactive actions cannot leave busy state stuck', async () => {
    const f = fixture(async (command, _abort, account) => ({
      ...account,
      login: command.action === 'cancel' ? undefined : phone({ retry_after: 3 }),
    }));
    f.flow.setMethod('phone');
    f.flow.setPhone('13800138000');
    await f.flow.sendCode();
    f.flow.setActive(false);
    await settle();
    await f.flow.startQr();
    expect(f.flow.state().busy).toBe(false);
    await f.advance(10_000);
    f.flow.setActive(true);
    expect(f.flow.state().retryIn).toBe(0);
    await f.flow.sendCode();
    expect((f.calls.at(-1)?.command as { send_code?: boolean } | undefined)?.send_code).toBe(
      true,
    );
    f.flow.dispose();
  });
}
