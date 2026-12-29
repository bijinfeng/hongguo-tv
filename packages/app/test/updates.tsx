import { expect, test } from 'nsh/test';
import { open } from './open';
import { controlMetrics, space } from '../../ui/src/foundation';
import { SETTINGS_STORAGE_KEY } from '../src/settings';

export function registerUpdateTests(entry = './Preview.tsx') {
  const startCheck = async (app: Awaited<ReturnType<typeof open>>) => {
    await app.waitFor('text:phase:idle');
    await app.press('id:navigation-primary-update');
    await app.waitFor('text:phase:checking');
  };
  test('update preparation retries failed history writes but never overwrites a newer episode with an older failed checkpoint', async () => {
    const failed = await open(entry, {
      host: { params: { preview: 'updates', saving: true } },
      clock: {},
    });
    await failed.press('保存第一集');
    await failed.waitUntil(() => failed.texts().some((value) => value.includes('观看进度未保存')));
    await failed.press('准备更新');
    await failed.waitFor('text:save:failed');
    await failed.press('恢复写入');
    await failed.press('准备更新');
    await failed.waitFor('text:save:prepared');
    expect(failed.shows('text:episode-1,episode-1,episode-1')).toBe(true);
    const later = await open(entry, {
      host: { params: { preview: 'updates', saving: true } },
      clock: {},
    });
    await later.press('保存第一集');
    await later.waitUntil(() => later.texts().some((value) => value.includes('观看进度未保存')));
    await later.press('恢复写入');
    await later.press('保存第二集');
    await later.waitFor('text:episode-1,episode-2');
    await later.press('准备更新');
    await later.waitFor('text:save:prepared');
    expect(later.shows('text:episode-1,episode-2')).toBe(true);
  });
  test('updates reopen after initialization failure and never label development hosts as current', async () => {
    const failed = await open(entry, {
      host: { params: { preview: 'updates', initializeFailure: true } },
      clock: {},
    });
    await failed.waitFor('text:phase:checkError');
    await failed.press('id:navigation-primary-update');
    await failed.waitFor('text:phase:checking');
    await failed.press('完成检查');
    await failed.waitFor('text:phase:available');
    const dev = await open(entry, {
      host: { params: { preview: 'updates', unsupported: true } },
      clock: {},
    });
    await dev.waitFor('text:phase:manual');
    expect(dev.texts().some((value) => value.includes('check-1'))).toBe(false);
    expect(dev.shows('已是最新版本')).toBe(false);
    const staged = await open(entry, {
      host: { params: { preview: 'updates', ready: true, installed: true } },
      clock: {},
    });
    await staged.waitFor('text:phase:ready');
    expect(staged.shows('应用已更新')).toBe(false);
  });
  test('updates serialize host operations, retain download across pages and require saved progress and actual installation', async () => {
    const app = await open(entry, { host: { params: { preview: 'updates' } }, clock: {} });
    await startCheck(app);
    await app.press('重复检查');
    expect(app.texts().some((value) => value.includes('check-2'))).toBe(false);
    await app.press('完成检查');
    await app.waitFor('text:phase:available');
    await app.press('id:navigation-primary-update');
    await app.waitFor('text:phase:downloading');
    await app.press('重复检查');
    await app.press('切换页面');
    await app.press('下载进度');
    await app.press('完成下载');
    await app.waitFor('text:phase:ready');
    await app.press('迟到进度');
    expect(app.shows('text:bytes:512')).toBe(true);
    await app.press('切换页面');
    await app.press('重复检查');
    expect(app.texts().some((value) => value.includes('check-2'))).toBe(false);
    await app.press('id:navigation-primary-update');
    await app.waitFor('text:phase:saveError');
    expect(app.texts().some((value) => value.includes(',install'))).toBe(false);
    await app.press('允许保存');
    await app.press('id:navigation-primary-update');
    await app.waitFor('text:phase:permission');
    await app.press('id:navigation-primary-update');
    await app.press('授权完成');
    await app.wait(800);
    await app.waitFor('text:phase:ready');
    await app.press('id:navigation-primary-update');
    await app.waitFor('text:phase:installing');
    expect(app.shows('应用已更新')).toBe(false);
    await app.press('实际版本匹配');
    await app.wait(800);
    await app.waitFor('text:phase:success');
    await app.press('id:navigation-primary-update');
    await app.waitFor('text:phase:checking');
    expect(app.texts().some((value) => value.includes('check-2'))).toBe(true);
  });
  test('desktop installs and restarts a checked update in one press without a downloaded status', async () => {
    const app = await open(entry, {
      host: { params: { preview: 'updates', desktop: true } },
      clock: {},
    });
    await startCheck(app);
    await app.press('完成检查');
    await app.waitFor('text:phase:available');
    await app.press('id:navigation-primary-update');
    await app.waitFor('text:phase:downloading');
    await app.press('完成下载');
    await app.waitFor('text:phase:ready');
    // No "downloaded" status: the primary action itself is "install and restart".
    expect(app.shows('下载完成')).toBe(false);
    expect(app.shows('更新已下载，可以安装')).toBe(false);
    expect(app.shows('id:update-inline-status')).toBe(false);
    expect(app.shows('label:安装并重启')).toBe(true);
    await app.press('id:navigation-primary-update');
    await app.waitFor('text:phase:saveError');
    await app.press('允许保存');
    await app.press('id:navigation-primary-update');
    // One press stages the verified package and requests the restart in the same operation.
    await app.waitFor('text:phase:installing');
    expect(app.texts().some((value) => value.includes(',install,restart'))).toBe(true);
    expect(app.texts().some((value) => value.includes('staged'))).toBe(false);
    // An installing update is already promised: no second check, no second install.
    await app.press('重复检查');
    expect(app.texts().some((value) => value.includes('check-2'))).toBe(false);
    await app.press('实际版本匹配');
    await app.wait(800);
    await app.waitFor('text:phase:success');
    expect(app.texts().some((value) => value.includes('应用已更新'))).toBe(true);
  });
  test('a failed immediate restart keeps the staged update and reports it honestly', async () => {
    const app = await open(entry, {
      host: { params: { preview: 'updates', desktop: true, ready: true, restartFailure: true } },
      clock: {},
    });
    await app.waitFor('text:phase:ready');
    await app.press('允许保存');
    await app.press('id:navigation-primary-update');
    // The one press still stages; only the immediate restart fails, so the update remains
    // promised for the next quit and the row says so.
    await app.waitUntil(() =>
      app.texts().some((value) => value.includes('更新仍会在退出应用后完成'))
    );
    expect(app.shows('text:phase:staged')).toBe(true);
    expect(app.texts().some((value) => value.includes(',install,restart'))).toBe(true);
    expect(app.shows('label:立即重启更新')).toBe(true);
  });
  test('an update that never took effect is shown once instead of the latest state', async () => {
    const app = await open(entry, {
      host: { params: { preview: 'updates', interrupted: true } },
      clock: {},
    });
    await app.waitFor('text:phase:interrupted');
    expect(app.shows('之前准备的更新未能安装，当前仍是原版本。')).toBe(true);
    // The receipt is consumed: checking again is an ordinary check, not another warning.
    await app.press('id:navigation-primary-update');
    await app.waitFor('text:phase:checking');
    await app.press('完成检查');
    await app.waitFor('text:phase:available');
  });
  test('the TV dialog carries the whole flow; closing it never cancels a running download', async () => {
    const app = await open(entry, {
      host: { params: { preview: 'updates', tv: true } },
      clock: {},
    });
    await startCheck(app);
    await app.waitFor('正在检查更新'); // The busy phase keeps the primary in place, disabled.
    await app.keyboard.press('escape'); // Closing during an operation is always safe.
    await app.waitFor('id:update-dialog', { state: 'gone' });
    await app.press('完成检查');
    await app.waitFor('text:phase:available');
    await app.press('切换页面');
    await app.waitFor('发现新版本');
    await app.waitFor('新版本 1.1.0 · 0.0 MB');
    await app.waitFor('修复播放体验'); // The candidate notes live in the dialog body.
    await app.press('稍后');
    await app.waitFor('id:update-dialog', { state: 'gone' });
    expect(app.shows('text:phase:available')).toBe(true); // Dismissing decides nothing.
    await app.press('切换页面');
    await app.waitFor('发现新版本');
    await app.press('id:navigation-primary-update'); // 下载更新
    await app.waitFor('正在下载更新');
    await app.waitFor('取消下载');
    await app.keyboard.press('escape'); // The download outlives the dialog.
    await app.waitFor('id:update-dialog', { state: 'gone' });
    await app.press('完成下载');
    await app.waitFor('text:phase:ready');
    await app.press('切换页面');
    await app.waitFor('更新已准备好');
    await app.press('id:navigation-primary-update'); // 安装更新…
    await app.waitFor('观看进度未能保存');
    await app.keyboard.press('escape');
    await app.waitFor('id:update-dialog', { state: 'gone' });
    await app.waitFor('text:phase:saveError');
    await app.press('允许保存');
    await app.press('切换页面');
    await app.waitFor('观看进度未能保存'); // The failed install stays explicit in the dialog.
    await app.press('id:navigation-primary-update');
    await app.waitFor('需要允许安装应用');
    await app.keyboard.press('escape');
    await app.waitFor('id:update-dialog', { state: 'gone' });
    await app.press('授权完成');
    await app.press('切换页面');
    await app.waitFor('更新已准备好'); // Installation polling resumes with the dialog reopened.
    await app.keyboard.press('escape');
    await app.waitFor('id:update-dialog', { state: 'gone' });
    await app.press('切换页面');
    await app.waitFor('更新已准备好');
    await app.press('id:navigation-primary-update');
    await app.waitFor('等待更新完成');
    await app.keyboard.press('escape');
    await app.waitFor('id:update-dialog', { state: 'gone' });
    await app.press('实际版本匹配');
    await app.waitFor('text:phase:success');
  });
  test('updates retry failed checks, cancel partial downloads and offer manual release download', async () => {
    const app = await open(entry, { host: { params: { preview: 'updates' } }, clock: {} });
    await startCheck(app);
    await app.press('检查失败');
    await app.waitFor('text:phase:checkError');
    await app.press('id:navigation-primary-update');
    await app.waitFor('text:phase:checking');
    await app.press('完成检查');
    await app.waitFor('text:phase:available');
    await app.press('id:navigation-primary-update');
    await app.waitFor('text:phase:downloading');
    await app.press('取消下载');
    await app.waitFor('text:phase:available');
    await app.press('迟到进度');
    expect(app.shows('text:bytes:0')).toBe(true);
    await app.press('重复检查');
    await app.waitFor('text:phase:checking');
    await app.press('手动更新');
    await app.waitFor('text:phase:manual');
    await app.press('id:navigation-primary-update');
    await app.waitUntil(() => app.texts().some((value) => value.includes('release')));
    const corrupt = await open(entry, {
      host: { params: { preview: 'updates', ready: true, installFailure: true } },
      clock: {},
    });
    await corrupt.waitFor('text:phase:ready');
    await corrupt.press('允许保存');
    await corrupt.press('id:navigation-primary-update');
    await corrupt.waitFor('text:phase:installError');
    await corrupt.scroll('id:updates-settings-scroll', 320);
    await corrupt.waitFor('id:update-redownload');
    await corrupt.press('重新下载');
    await corrupt.waitFor('text:phase:downloading');
    await corrupt.press('完成下载');
    await corrupt.waitFor('text:phase:ready');
  });
  test('desktop About hosts updates; download progress and release-note timing stay inline', async () => {
    const app = await open(entry, { host: { params: { preview: 'updates' } }, clock: {} });
    await startCheck(app);
    await app.waitFor('id:settings-about');
    await app.press('完成检查');
    await app.waitFor('text:phase:available');
    // The default "after" timing reserves the notes for the completed announcement.
    expect(app.shows('id:release-notes')).toBe(false);
    expect(app.shows('id:navigation-primary-update')).toBe(true);
    await app.press('id:navigation-primary-update');
    await app.waitFor('text:phase:downloading');
    await app.waitFor('id:update-inline-status');
    await app.waitFor('id:update-inline-facts');
    const autoUpdate = app.layout('id:settings-auto-updates-row')!;
    const timingRow = app.layout('id:settings-update-content-timing-row')!;
    const facts = app.layout('id:update-inline-facts')!;
    const updatesDivider = app.layout('id:settings-about-updates-divider')!;
    const website = app.layout('id:settings-about-website-row')!;
    expect(timingRow.y + timingRow.height).toBeLessThanOrEqual(autoUpdate.y);
    expect(autoUpdate.y + autoUpdate.height).toBeLessThanOrEqual(facts.y);
    expect(facts.y + facts.height).toBeLessThanOrEqual(updatesDivider.y);
    expect(updatesDivider.y + updatesDivider.height).toBeLessThanOrEqual(website.y);
    // Switching to "before update" shows the notes inside the facts with horizontal padding.
    await app.press('id:settings-update-content-timing');
    await app.press('更新前');
    await app.waitFor('id:release-notes');
    const notes = app.layout('id:release-notes')!;
    expect(notes.x).toBe(facts.x + space('md'));
    expect(facts.x + facts.width - (notes.x + notes.width)).toBeGreaterThanOrEqual(space('md'));
    expect(app.spanStyle('id:release-notes >> text:修复播放体验').fontSize).toBe(14);
    expect(app.texts().includes('本版更新')).toBe(false);
    expect(app.texts().some((value) => value.includes('正在下载'))).toBe(true);
    expect(app.shows('id:update-cancel-download')).toBe(true);
    expect(app.shows('id:navigation-primary-update')).toBe(false);
    expect(app.shows('label:更新下载进度')).toBe(false);
    // "Off" removes the notes from the inline facts.
    await app.press('id:settings-update-content-timing');
    await app.press('关闭');
    await app.waitFor('id:release-notes', { state: 'gone' });
  });
  test('desktop About places the auto-update preference between the version and website rows', async () => {
    const app = await open(entry, {
      host: { params: { preview: 'updates', desktop: true } },
      clock: {},
    });
    await app.waitFor('id:settings-update-content-timing-row');
    await app.waitFor('id:settings-auto-updates-row');
    await app.waitFor('id:settings-about-updates-divider');
    expect(app.shows('id:update-inline-facts')).toBe(false);
    const rows = [
      'settings-about-version-row',
      'settings-update-content-timing-row',
      'settings-auto-updates-row',
      'settings-about-website-row',
    ].map((id) => app.layout(`id:${id}`)!);
    const dividers = [
      'settings-about-version-divider',
      'settings-update-content-timing-divider',
      'settings-about-updates-divider',
    ]
      .map((id) => app.layout(`id:${id}`)!);
    expect(rows.every(Boolean)).toBe(true);
    expect(dividers.every(Boolean)).toBe(true);
    for (const [index, divider] of dividers.entries()) {
      expect(divider.y).toBeGreaterThanOrEqual(rows[index]!.y + rows[index]!.height);
      expect(divider.y + divider.height).toBeLessThanOrEqual(rows[index + 1]!.y);
    }
    const style = app.viewStyle('id:settings-about-updates-divider');
    expect(style?.cornerRadii ?? null).toBeNull();
    expect(style?.borderWidths ?? null).toBeNull();
    expect(style?.backgroundColor).toBeTruthy();
  });
  test('auto update downloads and stages on its own; restarting stays explicit', async () => {
    const app = await open(entry, {
      host: { params: { preview: 'updates', appRoot: true } },
      clock: {},
    });
    await app.waitFor('text:phase:checking');
    await app.waitFor('id:settings-auto-updates');
    expect(app.texts().includes('自动更新')).toBe(true);
    expect(app.texts().includes('新版本会自动下载并安装，需要重启时由你确认。')).toBe(true);
    await app.press('完成检查');
    await app.waitFor('text:phase:downloading');
    await app.press('完成下载');
    await app.waitFor('text:phase:staged');
    const events = app.texts().find((value) => value.startsWith('check-1')) ?? '';
    expect(events).toContain('check-1,download,save,install');
    expect(events).not.toContain('restart');
    expect(app.shows('退出应用后完成更新')).toBe(false);
    expect(app.shows('更新已校验；退出应用时安装，下次打开即为新版本。')).toBe(false);
    await app.press('id:navigation-primary-update');
    await app.waitFor('text:phase:installing');
    expect(app.texts().some((value) => value.includes('restart'))).toBe(true);
  });
  test('a saved legacy off choice stays off until auto update is enabled', async () => {
    const legacy = {
      theme: 'system',
      autoplayNext: true,
      rememberPosition: true,
      defaultRate: '1',
      quietWatching: false,
      autoCheckUpdates: false,
      diagnosticsReporting: false,
    };
    const app = await open(entry, {
      storage: { [SETTINGS_STORAGE_KEY]: JSON.stringify(legacy) },
      host: { params: { preview: 'updates', appRoot: true } },
      clock: {},
    });
    await app.waitFor('text:auto:false');
    await app.waitFor('text:phase:idle');
    await app.wait(100);
    expect(app.texts().some((value) => value.includes('check-1'))).toBe(false);
    await app.press('id:settings-auto-updates');
    await app.waitFor('text:auto:true');
    await app.waitFor('text:phase:checking');
    await app.press('完成检查');
    await app.waitFor('text:phase:downloading');
    await app.press('完成下载');
    await app.waitFor('text:phase:staged');
    const events = app.texts().find((value) => value.startsWith('check-1')) ?? '';
    expect(events).toContain('download');
    expect(events).toContain('save');
    expect(events).toContain('install');
    expect(events).not.toContain('restart');
    await app.waitUntil(() => {
      const raw = app.storage()[SETTINGS_STORAGE_KEY];
      return !!raw && JSON.parse(raw).autoUpdate === true;
    });
    const saved = JSON.parse(app.storage()[SETTINGS_STORAGE_KEY]!) as Record<string, unknown>;
    expect(saved.autoCheckUpdates).toBeUndefined();
  });
  test('enabling auto update retries a failed update service before starting the update', async () => {
    const legacy = {
      theme: 'system',
      autoplayNext: true,
      rememberPosition: true,
      defaultRate: '1',
      quietWatching: false,
      autoCheckUpdates: false,
      diagnosticsReporting: false,
    };
    const app = await open(entry, {
      storage: { [SETTINGS_STORAGE_KEY]: JSON.stringify(legacy) },
      host: { params: { preview: 'updates', appRoot: true, initializeFailure: true } },
      clock: {},
    });
    await app.waitFor('text:auto:false');
    await app.waitFor('text:phase:checkError');
    await app.press('id:settings-auto-updates');
    await app.waitFor('text:auto:true');
    await app.waitFor('text:phase:checking');
    await app.press('完成检查');
    await app.waitFor('text:phase:downloading');
    await app.press('完成下载');
    await app.waitFor('text:phase:staged');
  });
  test('cancelling an automatic download does not immediately start another one', async () => {
    const app = await open(entry, {
      host: { params: { preview: 'updates', appRoot: true } },
      clock: {},
    });
    await app.waitFor('text:phase:checking');
    await app.press('完成检查');
    await app.waitFor('text:phase:downloading');
    await app.press('id:update-cancel-download');
    await app.waitFor('text:phase:available');
    await app.wait(100);
    const events = app.texts().find((value) => value.startsWith('check-1')) ?? '';
    expect(events.split(',').filter((value) => value === 'download')).toHaveLength(1);
    expect(events).not.toContain('save');
    expect(events).not.toContain('install');
    await app.press('id:navigation-primary-update');
    await app.waitFor('text:phase:downloading');
    await app.press('完成下载');
    await app.waitFor('text:phase:staged');
    expect(app.texts().some((value) => value.includes('install'))).toBe(true);
  });
  test('cancelling an automatic download stays cancelled when the host later resolves it', async () => {
    const app = await open(entry, {
      host: { params: { preview: 'updates', appRoot: true, cancelResolves: true } },
      clock: {},
    });
    await app.waitFor('text:phase:checking');
    await app.press('完成检查');
    await app.waitFor('text:phase:downloading');
    await app.press('id:update-cancel-download');
    await app.waitFor('text:phase:cancelling');
    await app.press('完成下载');
    await app.waitFor('text:phase:available');
    await app.wait(100);
    const events = app.texts().find((value) => value.startsWith('check-1')) ?? '';
    expect(events.split(',').filter((value) => value === 'download')).toHaveLength(1);
    expect(events).not.toContain('save');
    expect(events).not.toContain('install');
  });
  test('turning auto update off during a download stops before installation', async () => {
    const app = await open(entry, {
      host: { params: { preview: 'updates', appRoot: true } },
      clock: {},
    });
    await app.waitFor('text:phase:checking');
    await app.press('完成检查');
    await app.waitFor('text:phase:downloading');
    await app.press('id:settings-auto-updates');
    await app.waitFor('text:auto:false');
    await app.press('完成下载');
    await app.waitFor('text:phase:ready');
    await app.wait(100);
    const before = app.texts().find((value) => value.startsWith('check-1')) ?? '';
    expect(before).toContain('download');
    expect(before).not.toContain('save');
    expect(before).not.toContain('install');
    await app.press('id:settings-auto-updates');
    await app.waitFor('text:auto:true');
    await app.waitFor('text:phase:staged');
    const after = app.texts().find((value) => value.startsWith('check-1')) ?? '';
    expect(after).toContain('save');
    expect(after).toContain('install');
    expect(after).not.toContain('restart');
  });
  test('TV resumes automatic installation after the system permission is granted', async () => {
    const app = await open(entry, {
      host: { params: { preview: 'updates', appRoot: true, tv: true, timedHostEvents: true } },
      clock: {},
    });
    await app.waitFor('text:phase:checking');
    expect(app.texts().includes('自动更新')).toBe(true);
    await app.press('完成检查');
    await app.waitFor('text:phase:downloading');
    expect(app.shows('id:update-dialog')).toBe(true);
    // Download completion is a host event, not a press on controls behind the real dialog.
    await app.wait(500);
    await app.waitFor('text:phase:permission');
    expect(app.shows('id:update-dialog')).toBe(true);
    const awaitingPermission = app.texts().find((value) => value.startsWith('check-1')) ?? '';
    expect(awaitingPermission.split(',')).not.toContain('permission');
    expect(awaitingPermission).not.toContain('host-permission-granted');
    // Only the real modal action opens system permission; the mock host responds afterwards.
    await app.press('id:navigation-primary-update');
    await app.wait(800);
    await app.waitFor('text:phase:installing');
    expect(app.shows('id:update-dialog')).toBe(true);
    await app.wait(2000);
    await app.waitFor('text:phase:success');
    const events = app.texts().find((value) => value.startsWith('check-1')) ?? '';
    const observed = events.split(',');
    expect(observed.filter((value) => value === 'install')).toHaveLength(2);
    expect(observed.filter((value) => value === 'permission')).toHaveLength(1);
    expect(observed.filter((value) => value === 'host-download-complete')).toHaveLength(1);
    expect(observed.filter((value) => value === 'host-permission-granted')).toHaveLength(1);
    expect(observed.filter((value) => value === 'host-version-matched')).toHaveLength(1);
    expect(observed.indexOf('host-permission-granted')).toBeGreaterThan(
      observed.indexOf('permission'),
    );
    expect(observed.lastIndexOf('install')).toBeGreaterThan(
      observed.indexOf('host-permission-granted'),
    );
    expect(observed.indexOf('host-version-matched')).toBeGreaterThan(
      observed.lastIndexOf('install'),
    );
    expect(events).not.toContain('restart');
  });
  test('updates render generated release notes as sections instead of raw Markdown', async () => {
    const app = await open(entry, {
      width: 1440,
      height: 1080,
      host: {
        params: {
          preview: 'updates',
          presentation: true,
          desktop: true,
          contentTiming: 'before',
        },
      },
      clock: {},
    });
    await app.waitFor('播放体验');
    expect(app.spanStyle('id:release-notes >> text:修复播放恢复与选集体验。').fontSize).toBe(14);
    expect(app.texts().includes('本版更新')).toBe(false);
    expect(app.shows('修复播放恢复与选集体验。')).toBe(true);
    expect(app.shows('安装与更新')).toBe(true);
    expect(app.shows('提升下载稳定性。')).toBe(true);
    expect(app.texts().some((value) => value.includes('###'))).toBe(false);
  });
  test('desktop updates show a completed announcement once and leave no entry in the sidebar', async () => {
    const app = await open(entry, {
      host: {
        params: {
          preview: 'updates',
          appRoot: true,
          sidebar: true,
          announcement: true,
        },
      },
      clock: {},
    });
    await app.waitFor('id:desktop-update-announcement');
    await app.waitFor('播放体验');
    expect(app.shows('修复播放恢复与选集体验。')).toBe(true);
    expect(app.texts().includes('本版更新')).toBe(false);
    expect(app.texts().includes('新版本已经安装完成。以下是这次更新值得注意的变化。')).toBe(false);
    // The installed release is announced once; no check-mark entry is left in the rail.
    expect(app.shows('id:desktop-update-entry')).toBe(false);
    await app.press('稍后再看');
    await app.waitFor('id:desktop-update-announcement', { state: 'gone' });
    await app.waitUntil(() => app.texts().some((value) => value.includes('review-1.1.0')));
    expect(app.shows('id:desktop-update-entry')).toBe(false);
  });
  test('desktop updates bound long release notes so the dialog does not fill the window', async () => {
    const app = await open(entry, {
      width: 1180,
      height: 780,
      host: {
        params: {
          preview: 'updates',
          appRoot: true,
          sidebar: true,
          announcement: true,
          longNotes: true,
        },
      },
      clock: {},
    });
    await app.waitFor('id:desktop-update-announcement');
    await app.waitFor('播放体验');
    const header = app.layout('id:desktop-update-announcement');
    const body = app.layout('id:desktop-update-announcement-body');
    const notes = app.layout('id:release-notes');
    const start = app.layout('text:开始使用');
    expect(header).not.toBeNull();
    expect(body).not.toBeNull();
    expect(notes).not.toBeNull();
    expect(start).not.toBeNull();
    // A long changelog scrolls inside a bounded body, so the dialog stays compact instead of
    // growing to the window's full height; the footer actions remain visible below it.
    expect(body!.height).toBe(400);
    expect(body!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
    expect(start!.y).toBeGreaterThanOrEqual(body!.y + body!.height);
    expect(start!.clipped).toBe(false);
    expect(notes!.clipped).toBe(true);
    await app.scroll('id:desktop-update-announcement-body', 240);
    await app.wait(200);
    expect(app.layout('id:release-notes')!.y).toBeLessThan(notes!.y);
    // A short window still wins: the body shrinks below its cap and the dialog stays on screen.
    await app.setViewport(1180, 520);
    await app.wait(300);
    const shortBody = app.layout('id:desktop-update-announcement-body');
    const shortHeader = app.layout('id:desktop-update-announcement');
    const shortStart = app.layout('text:开始使用');
    expect(shortBody!.height).toBeLessThan(400);
    expect(shortHeader!.y).toBeGreaterThan(0);
    expect(shortStart!.clipped).toBe(false);
    expect(shortStart!.y + shortStart!.height).toBeLessThan(520);
  });
  test('desktop sidebar opens Settings About for a checked update', async () => {
    const app = await open(entry, {
      host: {
        params: { preview: 'updates', appRoot: true, sidebar: true, desktop: true },
      },
      storage: {
        [SETTINGS_STORAGE_KEY]: JSON.stringify({
          updateContentTiming: 'before',
        }),
      },
      clock: {},
    });
    await app.waitFor('text:phase:checking');
    await app.press('完成检查');
    await app.waitFor('text:phase:downloading');
    await app.waitFor('id:desktop-update-entry');
    expect(app.shows('id:desktop-update-dialog')).toBe(false);
    await app.press('id:desktop-update-entry');
    // The status row lands on the About panel of Settings instead of opening an update dialog.
    await app.waitFor('text:settings:about');
    expect(app.shows('id:desktop-update-dialog')).toBe(false);
    // The sidebar entry lands on About with the checked release notes shown before updating.
    await app.waitFor('id:release-notes');
    expect(app.shows('id:desktop-update-dialog')).toBe(false);
  });
  test('completed announcements follow the saved update-content timing', async () => {
    const announced = (timing: string) =>
      open(entry, {
        host: {
          params: {
            preview: 'updates',
            appRoot: true,
            sidebar: true,
            updated: true,
            announcement: true,
          },
        },
        storage: {
          [SETTINGS_STORAGE_KEY]: JSON.stringify({
            autoUpdate: false,
            updateContentTiming: timing,
          }),
        },
        clock: {},
      });
    const after = await announced('after');
    await after.waitFor('id:desktop-update-announcement');
    await after.waitFor('播放体验');
    expect(after.texts().includes('本版更新')).toBe(false);
    await after.press('稍后再看');
    await after.waitFor('id:desktop-update-announcement', { state: 'gone' });
    after.dispose();

    for (const timing of ['off', 'before']) {
      const app = await announced(timing);
      await app.waitFor('text:phase:success');
      await app.wait(200);
      expect(app.shows('id:desktop-update-announcement')).toBe(false);
      app.dispose();
    }
  });
  test('desktop sidebar keeps the update row above the account anchor inside the rail', async () => {
    const app = await open(entry, {
      platform: 'macos',
      host: {
        params: {
          preview: 'updates',
          appRoot: true,
          sidebar: true,
          ready: true,
        },
      },
      storage: { [SETTINGS_STORAGE_KEY]: JSON.stringify({ autoUpdate: false }) },
      clock: {},
    });
    try {
      await app.waitFor('id:desktop-update-entry');
      const sidebar = app.layout('id:desktop-sidebar');
      const navigation = app.layout('id:nav-home');
      const account = app.layout('id:nav-account');
      const update = app.layout('id:desktop-update-entry');
      expect(sidebar).not.toBeNull();
      expect(navigation).not.toBeNull();
      expect(account).not.toBeNull();
      expect(update).not.toBeNull();
      const footerRow = controlMetrics('lg', 'pointer').height;
      const updateRow = controlMetrics('md', 'pointer').height;
      const rowWidth = sidebar!.width - space('xs') * 2;
      expect(update!.x).toBe(sidebar!.x + space('xs'));
      expect(update!.width).toBe(rowWidth);
      expect(update!.height).toBe(updateRow);
      expect(account!.x).toBe(sidebar!.x + space('xs'));
      expect(account!.height).toBe(footerRow);
      expect(account!.width).toBe(rowWidth);
      expect(update!.y + update!.height + space('xs')).toBe(account!.y);
      expect(account!.y + account!.height).toBe(sidebar!.y + sidebar!.height - space('xs'));
      const badgeSide = controlMetrics('md', 'pointer').iconSize;
      const updateBadge = app.layout('id:desktop-update-badge')!;
      expect(updateBadge.width).toBe(badgeSide);
      expect(updateBadge.height).toBe(badgeSide);
      expect(updateBadge.x).toBe(navigation!.x + space('xs'));
      expect(updateBadge.y + updateBadge.height / 2).toBe(update!.y + update!.height / 2);
      const updateLabel = app.layout('id:desktop-update-entry >> text:安装并重启')!;
      expect(updateLabel.x).toBe(updateBadge.x + updateBadge.width + space('xs'));
      const navLabel = app.layout('id:nav-home >> text:发现')!;
      const navGlyphSide = navLabel.x - navigation!.x - space('xs') - space('xs');
      // The desktop theme gives rail glyphs and the update badge one box, so the rows also share
      // the label axis; a theme that scales the md badge apart keeps only the badge assertions.
      if (badgeSide === navGlyphSide) expect(updateLabel.x).toBe(navLabel.x);
      const avatar = app.layout('id:nav-account-avatar')!;
      expect(avatar.x).toBe(updateBadge.x);
      expect(avatar.y + avatar.height / 2).toBe(account!.y + account!.height / 2);
      const accountLabel = app.layout('id:nav-account >> text:账号')!;
      expect(accountLabel.x).toBe(avatar.x + avatar.width + space('xs'));
      expect(app.shows('id:nav-settings')).toBe(false);
      expect(app.shows('id:nav-theme')).toBe(false);
      expect(app.shows('id:nav-language')).toBe(false);
      expect(app.shows('id:nav-logout')).toBe(false);
    } finally {
      app.dispose();
    }
  });
}
