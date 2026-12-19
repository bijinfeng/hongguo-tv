import { expect, test } from 'nsh/test';
import type { Account, AccountCommand } from '../../../core-client/src/index';
import { accountCountries, createAccountState } from '../../src/account-state';
import { resolveText } from '../../src/i18n';
import { deferred, settle, withLocale } from './support';

export function registerAccountStateTests() {
  function fixture(
    handler: (
      command: AccountCommand,
      abort: AbortSignal | undefined,
      account: Account,
    ) => Promise<Account>,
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
    const flow = createAccountState({
      account: () => account,
      now: () => time,
      schedule: (work, delay) => {
        const id = ++serial;
        timers.set(id, { work, at: time + delay });
        return id;
      },
      clear: (id) => timers.delete(id as number),
      onChange: () => {},
      command: async (command, abort) => {
        calls.push({ command, abort });
        const result = await handler(command, abort, account);
        if (!abort?.aborted) account = result;
        return result;
      },
    });
    return {
      flow,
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

  test('refresh, method changes, background and dispose fence late responses and cancel known attempts separately', async () => {
    for (const stop of ['method', 'background', 'dispose']) {
      const result = deferred<Account>();
      const f = fixture(async (command, _abort, account) => {
        if (command.action === 'qr_poll') return result.promise;
        return { ...account, login: command.action === 'cancel' ? undefined : qr() };
      });
      await f.flow.startQr();
      await f.advance(1800);
      const old = f.calls[1].abort;
      if (stop === 'method') f.flow.setMethod('phone');
      else if (stop === 'background') f.flow.setActive(false);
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
