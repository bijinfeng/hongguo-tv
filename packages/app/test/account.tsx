import { openAccount, openHistory } from './navigation';
import { expect, type StubRequest, type StubResponse } from 'nsh/test';
import { open } from './open';
import { hostTests, type TestMode } from './host-tests';

import type {
  Account,
  AccountCommandRequest,
  AccountCommandResult,
  AccountLogin,
  Library,
} from '../../core-client/src/index';

// Synthetic service responses exercise the production App/store only; never functional acceptance.
const guestEpoch = 'a'.repeat(32);
const accountEpoch = 'b'.repeat(32);
const accountId = '9007199254740993';
const ok = (data: unknown): StubResponse => ({ body: { ok: true, data } });
export const guest = (owner_epoch = guestEpoch): Account => ({
  logged_in: false,
  sync: { state: 'local', pending: 0 },
  owner_id: '',
  owner_epoch,
  qr_login_available: true,
  phone_login_available: true,
});
export const library = (owner_id = ''): Library => ({
  owner_id,
  favorites: [],
  entries: [
    {
      drama: {
        series_id: owner_id ? '202' : '101',
        title: owner_id ? '账号记录' : '游客记录',
        cover: '',
        intro: '合成账号隔离回归',
        episode_count: 1,
      },
      episode: 1,
      video_id: owner_id ? '402' : '401',
      position: 12,
      duration: 100,
      last_played_at: 1,
    },
  ],
});
const qr = (): AccountLogin => ({
  id: 'synthetic-qr',
  method: 'qr',
  state: 'pending',
  expires_at: Number.MAX_SAFE_INTEGER,
});
const phone = (): AccountLogin => ({
  id: 'synthetic-phone',
  method: 'phone',
  state: 'pending',
  expires_at: Number.MAX_SAFE_INTEGER,
  phone: '+86 138****8000',
});
export function accountFixture(
  command: (
    input: AccountCommandRequest,
    state: {
      account: Account;
      library: Library;
    },
  ) => StubResponse,
) {
  const state = { account: guest(), library: library() };
  const commands: AccountCommandRequest[] = [];
  let recoveries = 0;
  const network = (request: StubRequest): StubResponse => {
    const path = new URL(request.url).pathname;
    if (path === '/api/v1/account') return ok(state.account);
    if (path === '/api/v1/library') return ok(state.library);
    if (path === '/api/v1/account/state') {
      recoveries++;
      return ok(state satisfies AccountCommandResult);
    }
    if (path === '/api/v1/account/command') {
      const input = JSON.parse(request.body || '{}') as AccountCommandRequest;
      commands.push(input);
      expect(input.owner_id).toBe(state.account.owner_id);
      expect(input.owner_epoch).toBe(state.account.owner_epoch);
      return command(input, state);
    }
    if (path === '/api/v1/search/history' || path === '/api/v1/search/suggestions') {
      return ok({ items: [] });
    }
    if (path === '/api/v1/search/discovery') return ok({ guesses: [], boards: [] });
    if (path === '/api/v1/search') {
      return ok({
        provider_id: 'hongguo',
        items: [],
        has_more: false,
        next_offset: 0,
        source: 'app',
      });
    }
    if (path === '/api/v1/category') {
      return ok({
        items: [],
        filters: [],
        has_more: false,
        session_id: 'account-fixture',
        next_offset: 0,
      });
    }
    return { status: 404, body: { ok: false, error: 'Unexpected synthetic account request' } };
  };
  return { state, commands, network, recoveries: () => recoveries };
}
export const signedIn = (): Account => ({
  logged_in: true,
  sync: { state: 'local', pending: 0 },
  owner_id: accountId,
  owner_epoch: accountEpoch,
  profile: { uid: accountId, name: '集成账号' },
  qr_login_available: true,
  phone_login_available: true,
});

export function registerAccountTests(
  target: 'desktop' | 'tv' = 'desktop',
  entry = './App.tsx',
  options: { artifacts?: string; mode?: TestMode } = {},
) {
  const { shared: test } = hostTests(options.mode);
  const dimensions = {
    width: target === 'tv' ? 1920 : 1440,
    height: target === 'tv' ? 1080 : 1000,
  };

  if (target === 'tv') {
    test('TV account return restores its own entry after visiting the library', async () => {
      const fixture = accountFixture(() => ({ error: 'unexpected account mutation' }));
      fixture.state.account = signedIn();
      const app = await open(entry, {
        ...dimensions,
        platform: 'macos',
        clock: {},
        reducedMotion: true,
        network: { '*': fixture.network, 'POST *': fixture.network },
      });
      try {
        await openHistory(app, target);
        await app.waitFor('id:history-page');
        await app.back();
        await app.waitFor('id:mine-account');
        await app.press('id:mine-account');
        await app.waitFor('id:account-logout');
        await app.back();
        await app.waitFor('id:mine-account');
        await app.wait(100);
        await app.keyboard.press('enter');
        await app.waitFor('id:account-logout');
      } finally {
        app.dispose();
      }
    });
  }

  test('guest account library keeps only its local destinations on either target', async () => {
    const fixture = accountFixture(() => ({ error: 'unexpected account mutation' }));
    const app = await open(entry, {
      ...dimensions,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
    });
    try {
      await openAccount(app, target);
      await app.waitFor('id:account-login-open');
      await app.waitFor('id:account-library');
      await app.waitFor('id:account-content');
      expect(app.texts().some((text) => text.includes('登录后可同步观看记录与收藏'))).toBe(true);
      expect(app.shows('id:account-history')).toBe(true);
      expect(app.shows('id:account-favorites')).toBe(true);
      // Nothing is signed in: no sync, no account state and nothing to merge.
      expect(app.shows('id:account-sync')).toBe(false);
      expect(app.shows('id:account-sync-state')).toBe(false);
      expect(app.shows('id:account-import-open')).toBe(false);
      // Both layouts open the shared library on the tab the row names.
      await app.press('id:account-favorites');
      await app.waitFor('id:history-page');
      await app.waitFor('还没有收藏的短剧');
      expect(fixture.commands).toEqual([]);
    } finally {
      app.dispose();
    }
  });

  test('signed-in account library offers the same destinations, sync and import on either target', async () => {
    const fixture = accountFixture(() => ({ error: 'unexpected account mutation' }));
    fixture.state.account = { ...signedIn(), guest_history: { total: 2, available: 2 } };
    fixture.state.library = library(accountId);
    const app = await open(entry, {
      ...dimensions,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
    });
    try {
      await app.waitFor(target === 'tv' ? 'id:nav-mine' : 'id:nav-history');
      await openAccount(app, target, '集成账号');
      await app.waitFor('id:account-history');
      await app.waitFor('id:account-favorites');
      await app.waitFor('id:account-sync');
      await app.waitFor('id:account-import-open');
      // The sync state and the guest count are read from the account snapshot, never guessed.
      await app.waitFor('尚未同步');
      expect(app.texts().some((text) => text.includes('登录前观看记录'))).toBe(true);
      expect(app.texts().some((text) => text.includes('2 条可合并'))).toBe(true);
      expect(app.accessibility('id:account-import-open')?.label).toBe('合并登录前观看记录（2）');
      await app.press('id:account-history');
      await app.waitFor('id:history-202');
      // Opening a library and showing the import entry are reads: no account command is sent.
      expect(fixture.commands).toEqual([]);
    } finally {
      app.dispose();
    }
  });

  test('restored account keeps activity actions reachable at the approved desktop size', async () => {
    const fixture = accountFixture(() => ({ error: 'unexpected account mutation' }));
    fixture.state.account = signedIn();
    const app = await open(entry, {
      width: target === 'tv' ? 1920 : 1180,
      height: target === 'tv' ? 1080 : 780,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
    });
    await app.waitFor(target === 'tv' ? 'id:nav-mine' : 'id:nav-history');
    await openAccount(app, target, '集成账号');
    await app.waitFor('id:account-logout');
    expect(app.shows('id:account-notifications')).toBe(true);
    expect(app.shows('id:account-following')).toBe(true);
    expect(app.shows('id:account-reservations')).toBe(true);
  });

  test('account login keeps target editing activation and field validation without sending a request', async () => {
    const fixture = accountFixture(() => ({ error: 'unexpected account mutation' }));
    const app = await open(entry, {
      ...dimensions,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
    });
    try {
      await openAccount(app, target);
      await app.press('id:account-login-open');
      await app.press('id:account-method-phone');
      await app.waitFor(target === 'tv' ? 'id:account-phone-activate' : 'id:account-phone');
      expect(app.shows('id:account-phone-activate')).toBe(target === 'tv');
      if (target === 'tv') await app.press('id:account-phone-activate');
      await app.type('id:account-phone', '12');
      if (target === 'tv') await app.keyboard.press('escape');
      await app.press('id:account-existing-code');
      await app.waitFor('请输入正确的手机号。');
      expect(app.shows('id:account-login-feedback')).toBe(false);
      expect(fixture.commands).toEqual([]);
      await app.press('role:button[Close]');
      await app.waitFor('id:account-login-dialog', { state: 'gone' });
      await app.press('id:account-login-open');
      await app.waitFor(target === 'tv' ? 'id:account-phone-activate' : 'id:account-phone');
      expect(fixture.commands).toEqual([]);
    } finally {
      app.dispose();
    }
  });

  test('account QR placeholder changes to expired without inventing an image or another attempt', async () => {
    const fixture = accountFixture(({ command }, state) => {
      expect(command.action).toBe('qr_start');
      state.account = { ...guest(), login: { ...qr(), state: 'expired' } };
      return ok(state);
    });
    const app = await open(entry, {
      ...dimensions,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
    });
    try {
      await openAccount(app, target);
      await app.press('id:account-login-open');
      await app.waitFor('text:等待二维码');
      await app.press('id:account-qr-start');
      await app.waitFor('text:已过期');
      await app.waitFor('登录已过期，请重新开始');
      expect(app.shows('红果 App 登录二维码')).toBe(false);
      await app.wait(4000);
      expect(fixture.commands.map(({ command }) => command.action)).toEqual(['qr_start']);
    } finally {
      app.dispose();
    }
  });

  test('synthetic account App QR buttons poll real shared state and show failures without starting another attempt', async () => {
    let polls = 0;
    const fixture = accountFixture(({ command }, state) => {
      if (command.action === 'qr_start') state.account = { ...guest(), login: qr() };
      else if (command.action === 'qr_poll') {
        if (++polls === 2) {
          return {
            status: 503,
            body: { ok: false, code: 'UPSTREAM_UNAVAILABLE', error: '合成扫码轮询失败' },
          };
        }
        state.account = { ...guest(), login: { ...qr(), state: 'scanned' } };
      } else if (command.action === 'cancel') state.account = guest();
      else return { status: 400, body: { ok: false, error: 'Unexpected account action' } };
      return ok(state);
    });
    const app = await open(entry, {
      ...dimensions,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
    });
    await app.waitFor(target === 'tv' ? 'id:nav-mine' : 'id:nav-history');
    await openAccount(app, target);
    await app.waitFor('id:account-login-open');
    await app.press('id:account-login-open');
    await app.waitFor('id:account-login-dialog');
    await app.waitFor('id:account-qr-start');
    await app.wait(80);
    expect(fixture.commands).toEqual([]);
    await app.press('id:account-qr-start');
    await app.waitFor('请用红果短剧 App 扫码');
    await app.wait(1800);
    await app.waitFor('已扫码，请在手机上确认');
    await app.wait(1800);
    await app.waitFor('账号操作未完成：内容服务连接失败，请稍后重试');
    await app.wait(4000);
    expect(fixture.commands.map(({ command }) => command.action)).toEqual([
      'qr_start',
      'qr_poll',
      'qr_poll',
    ]);
    expect(fixture.recoveries()).toBe(1);
    await app.press('role:button[Close]');
    await app.waitUntil(() => !app.shows('id:account-login-dialog'));
    await app.waitUntil(() => app.enabled('id:account-login-open'));
    await app.wait(80);
    await app.keyboard.press('enter');
    await app.waitFor('id:account-login-dialog');
    await app.keyboard.press('escape');
    await app.waitUntil(() => !app.shows('id:account-login-dialog'));
    await openHistory(app, target);
    await app.waitFor('id:history-101');
    expect(app.shows('id:history-202')).toBe(false);
  });

  const presenterEntry = target === 'desktop'
    ? './AccountPresentationDesktop.tsx'
    : './AccountPresentationTv.tsx';
  const openPresenter = () => open(presenterEntry, {
    ...dimensions,
    platform: 'macos',
    clock: {},
    reducedMotion: true,
  });

  test('authenticated source login completes its exact admitted origin even when no dialog ever opens', async () => {
    const app = await openPresenter();
    try {
      await app.press('id:presenter-admit-source');
      expect(app.texts('id:presenter-current')).toEqual(['destination']);
      expect(app.texts('id:presenter-depth')).toEqual(['3']);
      await app.press('id:presenter-init-source');
      await app.waitFor('id:presenter-mounted');
      await app.waitUntil(() => app.texts('id:presenter-current')[0] === 'origin');
      expect(app.texts('id:presenter-depth')).toEqual(['2']);
      expect(app.texts('id:presenter-openings')).toEqual(['0']);
      expect(app.texts('id:presenter-dialog-open')).toEqual(['false']);
      expect(app.texts('id:presenter-commands')).toEqual(['[]']);
      expect(app.shows('role:dialog')).toBe(false);
      // The duplicate-name origin survives, not just a similarly named replacement page.
      await app.press('id:presenter-back');
      expect(app.texts('id:presenter-depth')).toEqual(['1']);
      expect(app.texts('id:presenter-current')).toEqual(['other']);
    } finally {
      app.dispose();
    }
  });

  test('authenticated presenter cannot complete a newer same-name route while its admitted destination is covered', async () => {
    const app = await openPresenter();
    try {
      await app.press('id:presenter-admit-source');
      expect(app.texts('id:presenter-current')).toEqual(['destination']);
      expect(app.texts('id:presenter-signed-in')).toEqual(['true']);
      expect(app.texts('id:presenter-account-owner')).toEqual(['9007199254740993']);
      await app.press('id:presenter-cover-route');
      await app.press('id:presenter-init-source');
      await app.waitFor('id:presenter-mounted');
      await app.wait(100);
      expect(app.texts('id:presenter-current')).toEqual(['other']);
      expect(app.texts('id:presenter-depth')).toEqual(['4']);
      expect(app.texts('id:presenter-openings')).toEqual(['0']);
      await app.press('id:presenter-back');
      await app.waitUntil(() => app.texts('id:presenter-current')[0] === 'origin');
      expect(app.texts('id:presenter-depth')).toEqual(['2']);
      expect(app.texts('id:presenter-openings')).toEqual(['0']);
      expect(app.texts('id:presenter-commands')).toEqual(['[]']);
    } finally {
      app.dispose();
    }
  });

  for (const outcome of ['cancel', 'dismiss', 'success'] as const) {
    test(`target auth ${outcome} captures return intent before delayed native close and cannot steal newer focus`, async () => {
      const app = await openPresenter();
      try {
        await app.press('id:presenter-mount-inline');
        await app.waitFor('id:presenter-mounted');
        await app.press('id:presenter-open');
        expect(app.texts('id:presenter-dialog-open')).toEqual(['true']);
        await app.press(`id:presenter-${outcome}`);
        await app.waitUntil(() => app.texts('id:presenter-dialog-open')[0] === 'false');
        await app.press('id:presenter-new-intent');
        await app.press('id:presenter-closed');
        await app.wait(100);
        expect(app.texts('id:presenter-focus')).toEqual(['[]']);
        expect(app.texts('id:presenter-current')).toEqual(['origin']);
        expect(app.texts('id:presenter-commands')).toEqual(['[]']);
      } finally {
        app.dispose();
      }
    });
  }

  test('visible inactive auth close defers focus once and expires that plan if newer input arrives before foreground', async () => {
    for (const newerInput of [false, true]) {
      const app = await openPresenter();
      try {
        await app.press('id:presenter-mount-inline');
        await app.waitFor('id:presenter-mounted');
        await app.press('id:presenter-open');
        await app.setLifecycle('inactive');
        await app.press('id:presenter-success');
        await app.waitUntil(() => app.texts('id:presenter-dialog-open')[0] === 'false');
        await app.press('id:presenter-closed');
        await app.wait(100);
        expect(app.texts('id:presenter-focus')).toEqual(['[]']);
        if (newerInput) await app.press('id:presenter-new-intent');
        await app.setLifecycle('active');
        await app.wait(100);
        expect(app.texts('id:presenter-focus')).toEqual([newerInput ? '[]' : '["logout"]']);
        await app.press('id:presenter-closed');
        await app.wait(100);
        expect(app.texts('id:presenter-focus')).toEqual([newerInput ? '[]' : '["logout"]']);
      } finally {
        app.dispose();
      }
    }
  });

  test('a QR poll may succeed in background but neither native close nor foreground can revive its hidden return plan', async () => {
    const app = await openPresenter();
    try {
      await app.press('id:presenter-mount-inline');
      await app.waitFor('id:presenter-mounted');
      await app.press('id:presenter-open');
      await app.press('id:presenter-start-qr');
      await app.waitUntil(() => app.texts('id:presenter-commands')[0] === '["qr_start"]');
      await app.setLifecycle('background');
      await app.wait(1900);
      // A received poll is not a committed login: require the real Store's owner transition too.
      await app.waitUntil(() => app.texts('id:presenter-signed-in')[0] === 'true');
      expect(app.texts('id:presenter-account-owner')).toEqual(['9007199254740993']);
      expect(app.texts('id:presenter-library-owner')).toEqual(['9007199254740993']);
      expect(app.texts('id:presenter-failure').join('')).toBe('');
      await app.waitUntil(() => app.texts('id:presenter-dialog-open')[0] === 'false');
      expect(app.texts('id:presenter-commands')).toEqual(['["qr_start","qr_poll"]']);
      await app.press('id:presenter-closed');
      await app.wait(100);
      expect(app.texts('id:presenter-focus')).toEqual(['[]']);
      await app.setLifecycle('active');
      await app.wait(100);
      expect(app.texts('id:presenter-focus')).toEqual(['[]']);
      expect(app.texts('id:presenter-current')).toEqual(['origin']);
      expect(app.texts('id:presenter-commands')).toEqual(['["qr_start","qr_poll"]']);
    } finally {
      app.dispose();
    }
  });

  test('target login cancellation and native dismissal cancel each attempt once and return to the login source', async () => {
    let starts = 0;
    const fixture = accountFixture(({ command }, state) => {
      if (command.action === 'qr_start') {
        state.account = { ...guest(), login: { ...qr(), id: `dialog-attempt-${++starts}` } };
      } else if (command.action === 'cancel') {
        expect(command.id).toBe(state.account.login?.id);
        state.account = guest();
      } else {
        return { error: 'A dismissed target login must not poll or start another command' };
      }
      return ok(state);
    });
    const app = await open(entry, {
      ...dimensions,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
    });
    try {
      await openAccount(app, target);
      await app.press('id:account-login-open');
      for (const dismissal of ['cancel-action', 'escape', 'close-button'] as const) {
        await app.waitFor('id:account-login-dialog');
        await app.press('id:account-qr-start');
        await app.waitFor('请用红果短剧 App 扫码');
        if (dismissal === 'cancel-action') await app.press('role:button[取消登录]');
        else if (dismissal === 'escape') await app.keyboard.press('escape');
        else await app.press('role:button[Close]');
        await app.waitFor('id:account-login-dialog', { state: 'gone' });
        await app.waitUntil(() => app.enabled('id:account-login-open'));
        await app.wait(2200);
        expect(fixture.commands.filter(({ command }) => command.action === 'cancel').length).toBe(
          starts,
        );
        expect(fixture.commands.some(({ command }) => command.action === 'qr_poll')).toBe(false);
        expect(app.shows('id:account-summary')).toBe(true);
        // The modal's original trigger survives: Enter reopens it, without a pointer press.
        await app.keyboard.press('enter');
        await app.waitFor('id:account-login-dialog');
        expect(fixture.commands.filter(({ command }) => command.action === 'qr_start').length).toBe(
          starts,
        );
      }
      await app.keyboard.press('escape');
      await app.waitFor('id:account-login-dialog', { state: 'gone' });
      expect(
        fixture.commands.filter(({ command }) => command.action === 'cancel').map(({ command }) =>
          command
        ),
      ).toEqual([
        { action: 'cancel', id: 'dialog-attempt-1' },
        { action: 'cancel', id: 'dialog-attempt-2' },
        { action: 'cancel', id: 'dialog-attempt-3' },
      ]);
    } finally {
      app.dispose();
    }
  });

  test('target login success does not cancel and restores focus to logout after the guest trigger is replaced', async () => {
    const fixture = accountFixture(({ command }, state) => {
      if (command.action === 'qr_start') state.account = { ...guest(), login: qr() };
      else if (command.action === 'qr_poll') {
        state.account = signedIn();
        state.library = library(accountId);
      } else if (command.action === 'logout') {
        state.account = guest('c'.repeat(32));
        state.library = library();
      } else {
        return { error: 'Successful login must not be turned into cancellation' };
      }
      return ok(state);
    });
    const app = await open(entry, {
      ...dimensions,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
    });
    try {
      await openAccount(app, target);
      await app.press('id:account-login-open');
      await app.press('id:account-qr-start');
      await app.waitFor('请用红果短剧 App 扫码');
      await app.wait(1800);
      await app.waitFor('id:account-login-dialog', { state: 'gone' });
      await app.waitUntil(() => app.enabled('id:account-logout'));
      expect(app.shows('id:account-login-open')).toBe(false);
      expect(fixture.commands.map(({ command }) => command.action)).toEqual([
        'qr_start',
        'qr_poll',
      ]);
      await app.wait(80);
      // Enter must hit the surviving identity action, not Back or a removed login ref.
      await app.keyboard.press('enter');
      await app.waitFor('id:account-login-open');
      expect(app.shows('id:account-summary')).toBe(true);
      expect(app.shows('id:account-history')).toBe(true);
      expect(fixture.commands.map(({ command }) => command.action)).toEqual([
        'qr_start',
        'qr_poll',
        'logout',
      ]);
    } finally {
      app.dispose();
    }
  });

  test('expired phone login keeps its explanation and can restart with visible failure feedback', async () => {
    let starts = 0;
    const fixture = accountFixture(({ command }, state) => {
      if (command.action === 'phone_start') {
        state.account = {
          ...guest(),
          login: { ...phone(), state: ++starts === 1 ? 'expired' : 'pending' },
        };
      } else if (command.action === 'phone_login') {
        state.account = { ...guest(), login: { ...phone(), error: '合成登录未完成' } };
      } else if (command.action === 'cancel') state.account = guest();
      else return { error: 'unexpected synthetic account command' };
      return ok(state);
    });
    const app = await open(entry, {
      ...dimensions,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
    });
    await openAccount(app, target);
    await app.press('id:account-login-open');
    await app.press('id:account-method-phone');
    await app.waitFor(target === 'tv' ? 'id:account-phone-activate' : 'id:account-phone');
    if (target === 'tv') await app.press('id:account-phone-activate');
    await app.type('id:account-phone', '13800138000');
    await app.wait(80);
    if (target === 'tv') await app.keyboard.press('escape');
    if (target === 'desktop') expect(app.value('id:account-phone')).toBe('13800138000');
    await app.press('id:account-existing-code');
    if (options.artifacts) await app.screenshot(`${options.artifacts}/phone-start-requested.png`);
    await app.waitFor('登录已过期，请重新开始');
    expect(app.enabled('id:account-phone-login')).toBe(false);
    if (options.artifacts) await app.screenshot(`${options.artifacts}/phone-expired.png`);
    await app.press('id:account-existing-code');
    await app.waitFor('输入验证码后登录');
    expect(app.shows('登录已过期，请重新开始')).toBe(false);
    if (target === 'tv') await app.press('id:account-code-activate');
    await app.type('id:account-code', '1');
    if (target === 'tv') await app.keyboard.press('escape');
    await app.press('id:account-phone-login');
    await app.waitFor('请输入正确的验证码。');
    if (target === 'tv') await app.press('id:account-code-activate');
    await app.clear('id:account-code');
    await app.type('id:account-code', '123456');
    await app.wait(80);
    if (target === 'tv') await app.keyboard.press('escape');
    await app.press('id:account-phone-login');
    await app.waitFor('id:account-login-feedback >> text:账号操作未完成，请重试。');
    expect(app.enabled('id:account-phone-login')).toBe(true);
    if (options.artifacts) {
      await app.screenshot(`${options.artifacts}/phone-failure-light.png`);
      await app.setColorScheme('dark');
      await app.screenshot(`${options.artifacts}/phone-failure-dark.png`);
    }
  });

  test('inactive and background login keeps polling and never cancels the owned attempt', async () => {
    let polls = 0;
    const fixture = accountFixture(({ command }, state) => {
      if (command.action === 'qr_start') state.account = { ...guest(), login: qr() };
      else if (command.action === 'qr_poll') {
        if (++polls === 1) {
          state.account = { ...guest(), login: { ...qr(), state: 'scanned' } };
        }
      } else {
        return { status: 400, body: { ok: false, error: 'Unexpected account action' } };
      }
      return ok(state);
    });
    const app = await open(entry, {
      ...dimensions,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
    });
    await app.waitFor(target === 'tv' ? 'id:nav-mine' : 'id:nav-history');
    await openAccount(app, target);
    await app.waitFor('id:account-login-open');
    await app.press('id:account-login-open');
    await app.waitFor('id:account-login-dialog');
    await app.waitFor('id:account-qr-start');
    await app.press('id:account-qr-start');
    await app.waitFor('请用红果短剧 App 扫码');
    await app.setLifecycle('inactive');
    await app.wait(1900);
    await app.waitFor('已扫码，请在手机上确认');
    await app.setLifecycle('background');
    await app.wait(1900);
    await app.setLifecycle('active');
    await app.wait(80);
    expect(app.shows('id:account-login-dialog')).toBe(true);
    expect(fixture.commands.map(({ command }) => command.action)).not.toContain('cancel');
    expect(polls).toBe(2);
    await app.press('role:button[Close]');
  });

  test('synthetic account App existing-code login requires explicit MFA and restores separate guest history after logout', async () => {
    const fixture = accountFixture(({ command }, state) => {
      if (command.action === 'phone_start') {
        expect(command.send_code).toBe(false);
        expect(command.country_code).toBe('+86');
        expect(command.phone).toBe('13800138000');
        state.account = { ...guest(), login: phone() };
      } else if (command.action === 'phone_login') {
        expect(command.code).toBe('123456');
        state.account = {
          ...guest(),
          login: { ...phone(), state: 'mfa', sms_number: '1069', sms_content: 'HG 123456' },
        };
      } else if (command.action === 'phone_verify') {
        state.account = signedIn();
        state.library = library(accountId);
      } else if (command.action === 'logout') {
        state.account = guest('c'.repeat(32));
        state.library = library();
      } else if (command.action === 'cancel') state.account = guest();
      else return { status: 400, body: { ok: false, error: 'Unexpected account action' } };
      return ok(state);
    });
    const app = await open(entry, {
      ...dimensions,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      colorScheme: 'dark',
      network: { '*': fixture.network, 'POST *': fixture.network },
    });
    await openAccount(app, target);
    await app.waitFor('id:account-login-open');
    await app.press('id:account-login-open');
    await app.waitFor('id:account-login-dialog');
    await app.waitFor('id:account-method-phone');
    await app.wait(80);
    await app.press('id:account-method-phone');
    if (target === 'tv') {
      await app.press('id:account-phone-activate');
      await app.wait(80);
    }
    await app.type('id:account-phone', '13800138000');
    if (target === 'tv') await app.keyboard.press('escape');
    expect(fixture.commands).toEqual([]);
    await app.press('id:account-existing-code');
    await app.waitFor('输入验证码后登录');
    if (target === 'tv') {
      await app.press('id:account-code-activate');
      await app.wait(80);
    }
    await app.type('id:account-code', '123456');
    if (target === 'tv') await app.keyboard.press('escape');
    await app.press('id:account-phone-login');
    await app.waitFor('HG 123456');
    await app.wait(4000);
    expect(fixture.commands.map(({ command }) => command.action)).toEqual([
      'phone_start',
      'phone_login',
    ]);
    await app.press('id:account-phone-verify');
    await app.waitFor('id:account-logout');
    await app.waitUntil(() => !app.shows('id:account-login-dialog'));
    await openHistory(app, target);
    await app.waitFor('id:history-202');
    expect(app.shows('id:history-101')).toBe(false);
    await openAccount(app, target, '集成账号');
    await app.waitFor('id:account-logout');
    expect(app.shows('id:account-notifications')).toBe(true);
    expect(app.shows('id:account-following')).toBe(true);
    expect(app.shows('id:account-reservations')).toBe(true);
    await app.press('id:account-logout');
    await app.waitFor('id:account-login-open');
    await openHistory(app, target);
    await app.waitFor('id:history-101');
    expect(app.shows('id:history-202')).toBe(false);
    const logout = fixture.commands.find(({ command }) => command.action === 'logout');
    expect(logout?.owner_id).toBe(accountId);
    expect(logout?.owner_epoch).toBe(accountEpoch);
    expect(
      fixture.commands.some(({ command }) => command.action === 'phone_start' && command.send_code),
    ).toBe(false);
  });

  test('synthetic account App reconciles a lost login response from authoritative account/library state', async () => {
    const fixture = accountFixture(({ command }, state) => {
      if (command.action === 'qr_start') state.account = { ...guest(), login: qr() };
      else if (command.action === 'qr_poll') {
        state.account = signedIn();
        state.library = library(accountId);
        return { error: 'synthetic committed response lost' };
      } else if (command.action === 'cancel') state.account = guest();
      else return { status: 400, body: { ok: false, error: 'Unexpected account action' } };
      return ok(state);
    });
    const app = await open(entry, {
      ...dimensions,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
    });
    await openAccount(app, target);
    await app.waitFor('id:account-login-open');
    await app.press('id:account-login-open');
    await app.waitFor('id:account-login-dialog');
    await app.waitFor('id:account-qr-start');
    await app.wait(80);
    await app.press('id:account-qr-start');
    await app.waitFor('请用红果短剧 App 扫码');
    await app.wait(1800);
    await app.waitFor('id:account-logout');
    await app.waitUntil(() => !app.shows('id:account-login-dialog'));
    expect(fixture.recoveries()).toBe(1);
    await openHistory(app, target);
    await app.waitFor('id:history-202');
    expect(app.shows('id:history-101')).toBe(false);
    expect(fixture.commands.map(({ command }) => command.action)).toEqual(['qr_start', 'qr_poll']);
  });
  test('synthetic account library sync keeps readable records after failure and retries explicitly', async () => {
    let attempts = 0;
    const fixture = accountFixture(({ command }, state) => {
      expect(command.action).toBe('sync');
      if (++attempts === 1) {
        state.account = {
          ...state.account,
          sync: { state: 'error', pending: 1, error: '合成同步失败' },
        };
        return {
          status: 502,
          body: { ok: false, error: '合成同步失败', code: 'ACCOUNT_UPSTREAM' },
        };
      }
      state.account = { ...state.account, sync: { state: 'idle', pending: 0, last_sync: 1 } };
      return ok(state);
    });
    fixture.state.account = { ...signedIn(), sync: { state: 'pending', pending: 1 } };
    fixture.state.library = library(accountId);
    const app = await open(entry, {
      ...dimensions,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
    });
    await openAccount(app, target, '集成账号');
    await app.waitFor('id:account-sync');
    expect(fixture.commands.length).toBe(0);
    await app.press('id:account-sync');
    await app.waitFor('同步未完成');
    expect(app.shows('id:account-history')).toBe(true);
    expect(fixture.commands.length).toBe(1);
    await app.waitUntil(() => app.enabled('id:account-sync'));
    await app.press('id:account-sync');
    await app.waitFor('已同步');
    expect(fixture.commands.length).toBe(2);
    await app.press('id:account-history');
    await app.waitFor('id:history-202');
    app.dispose();
  });

  test('synthetic account import defaults to cancel and shows partial original counts without merging favorites', async () => {
    const fixture = accountFixture(({ command }, state) => {
      expect(command.action).toBe('import_guest_history');
      state.account = {
        ...state.account,
        guest_history: { total: 2, available: 1 },
        sync: { state: 'pending', pending: 1 },
      };
      state.library = {
        ...state.library,
        entries: [...state.library.entries, ...library().entries],
      };
      return ok({ ...state, import_history: { imported: 1, remaining: 1 } });
    });
    fixture.state.account = { ...signedIn(), guest_history: { total: 2, available: 2 } };
    fixture.state.library = library(accountId);
    const app = await open(entry, {
      ...dimensions,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
    });
    await openAccount(app, target, '集成账号');
    await app.press('id:account-import-open');
    await app.waitFor('id:account-import-cancel');
    await app.wait(80);
    await app.keyboard.press('enter');
    await app.waitUntil(() => !app.shows('id:account-import'));
    expect(fixture.commands.length).toBe(0);
    await app.wait(80);
    await app.keyboard.press('enter');
    await app.waitFor('id:account-import');
    await app.keyboard.press('escape');
    await app.waitUntil(() => !app.shows('id:account-import'));
    await app.press('id:account-import-open');
    await app.waitFor('id:account-import-confirm');
    await app.press('id:account-import-confirm');
    await app.waitFor('已合并 1 条记录，还剩 1 条可合并。');
    expect(fixture.commands.length).toBe(1);
    expect(fixture.state.library.favorites).toEqual([]);
    expect(app.shows('合并登录前观看记录（1）')).toBe(true);
    await app.press('id:account-history');
    await app.waitFor('id:history-101');
    app.dispose();
  });

  test('import that removes its entry returns focus to history', async () => {
    const fixture = accountFixture(({ command }, state) => {
      expect(command.action).toBe('import_guest_history');
      state.account = { ...state.account, guest_history: { total: 1, available: 0 } };
      state.library = {
        ...state.library,
        entries: [...state.library.entries, ...library().entries],
      };
      return ok({ ...state, import_history: { imported: 1, remaining: 0 } });
    });
    fixture.state.account = { ...signedIn(), guest_history: { total: 1, available: 1 } };
    fixture.state.library = library(accountId);
    const app = await open(entry, {
      ...dimensions,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
    });
    try {
      await openAccount(app, target, '集成账号');
      await app.waitUntil(() => app.enabled('id:account-import-open'));
      await app.press('id:account-import-open');
      await app.press('id:account-import-confirm');
      await app.waitFor('已合并 1 条记录。');
      await app.waitFor('id:account-import', { state: 'gone' });
      expect(app.shows('id:account-import-open')).toBe(false);
      await app.wait(80);
      await app.keyboard.press('enter');
      await app.waitFor('id:history-101');
      expect(fixture.commands.map(({ command }) => command.action)).toEqual([
        'import_guest_history',
      ]);
    } finally {
      app.dispose();
    }
  });

  test('synthetic account import lost response reconciles state without inventing completion counts', async () => {
    const fixture = accountFixture(({ command }, state) => {
      expect(command.action).toBe('import_guest_history');
      state.account = { ...state.account, guest_history: { total: 1, available: 0 } };
      state.library = {
        ...state.library,
        entries: [...state.library.entries, ...library().entries],
      };
      return { error: 'synthetic import response lost' };
    });
    fixture.state.account = { ...signedIn(), guest_history: { total: 1, available: 1 } };
    fixture.state.library = library(accountId);
    const app = await open(entry, {
      ...dimensions,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
    });
    await openAccount(app, target, '集成账号');
    await app.press('id:account-import-open');
    await app.waitFor('id:account-import-confirm');
    await app.press('id:account-import-confirm');
    await app.waitFor('合并结果未确认，已重新读取片库。');
    expect(app.shows('已合并 1 条记录。')).toBe(false);
    expect(app.shows('id:account-import-open')).toBe(false);
    expect(fixture.commands.length).toBe(1);
    await app.press('id:account-history');
    await app.waitFor('id:history-101');
    app.dispose();
  });

  test('synthetic account owner change during import closes old confirmation without focusing the new library entry', async () => {
    const fixture = accountFixture(({ command }, state) => {
      expect(command.action).toBe('import_guest_history');
      state.account = {
        ...state.account,
        owner_epoch: 'c'.repeat(32),
        guest_history: { total: 1, available: 0 },
      };
      return {
        status: 409,
        body: { ok: false, code: 'ACCOUNT_OWNER_CHANGED', error: '合成账号会话已变化' },
      };
    });
    fixture.state.account = { ...signedIn(), guest_history: { total: 1, available: 1 } };
    fixture.state.library = library(accountId);
    const app = await open(entry, {
      ...dimensions,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
    });
    await openAccount(app, target, '集成账号');
    await app.press('id:account-import-open');
    await app.waitFor('id:account-import');
    await app.press('id:account-import-confirm');
    await app.waitFor('id:account-import', { state: 'gone' });
    await app.wait(80);
    await app.keyboard.press('enter');
    expect(app.shows('id:account-history')).toBe(true);
    expect(app.shows('id:history-page')).toBe(false);
    expect(fixture.commands.length).toBe(1);
    expect(fixture.recoveries()).toBe(1);
    expect(app.shows('已合并 1 条记录。')).toBe(false);
  });

  test('synthetic import completion after dismissing cannot steal focus from a newer library choice', async () => {
    const fixture = accountFixture(({ command }, state) => {
      expect(command.action).toBe('import_guest_history');
      state.account = { ...state.account, guest_history: { total: 1, available: 0 } };
      state.library = {
        ...state.library,
        entries: [...state.library.entries, ...library().entries],
      };
      return { ...ok({ ...state, import_history: { imported: 1, remaining: 0 } }), delay: 500 };
    });
    fixture.state.account = { ...signedIn(), guest_history: { total: 1, available: 1 } };
    fixture.state.library = library(accountId);
    const app = await open(entry, {
      ...dimensions,
      platform: 'macos',
      clock: {},
      reducedMotion: true,
      network: { '*': fixture.network, 'POST *': fixture.network },
    });
    await openAccount(app, target, '集成账号');
    await app.press('id:account-import-open');
    await app.press('id:account-import-confirm');
    await app.waitFor('关闭');
    await app.press('id:account-import-cancel');
    await app.press('id:account-favorites');
    await app.waitFor('还没有收藏的短剧');
    await app.wait(600);
    await app.keyboard.press('enter');
    expect(app.shows('还没有收藏的短剧')).toBe(true);
    expect(app.shows('id:account-import')).toBe(false);
    expect(fixture.commands.length).toBe(1);
  });
}
