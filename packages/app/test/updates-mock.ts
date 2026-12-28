import { signal } from 'nsh';
import type { ProductTarget } from '../../ui/src/index';
import type { AppUpdate, InstallState, UpdateAdapter } from '../src/updates';

const RUNNING_VERSION = '0.1.18';
const RELEASE: AppUpdate = {
  version: '0.1.19',
  size: 128 * 1048576,
  canInstall: true,
  notes: [
    '## 本版更新',
    '',
    '### 界面与交互',
    '',
    '- Web 预览切换到 TV 时自动显示可关闭的遥控器浮层',
    '',
    '### 新功能',
    '',
    '- 手机端支持应用内更新，设置子页、空态与筛选等页面改为移动端交互',
    '',
  ].join('\n'),
};

/**
 * Preview-only update host: the real controller drives every phase, while this adapter fakes the
 * release server and installation so the web preview can show the whole flow without an updater.
 */
export function createUpdateMock(target: ProductTarget) {
  const run = signal(0);
  let installedVersion = RUNNING_VERSION;
  let announcementSeen = false;
  let permissionGranted = false;
  let installStarted = false;
  let staged = false;
  let pending: { timer: ReturnType<typeof setTimeout>; reject: (reason: Error) => void }[] = [];
  let downloadStop: ((reason?: Error) => void) | undefined;
  let relaunchTimer: ReturnType<typeof setTimeout> | undefined;

  const wait = (ms: number) =>
    new Promise<void>((resolve, reject) => {
      const entry = {
        timer: setTimeout(() => {
          pending = pending.filter((item) => item.timer !== entry.timer);
          resolve();
        }, ms),
        reject,
      };
      pending.push(entry);
    });

  const clearPending = () => {
    const items = pending;
    pending = [];
    for (const item of items) {
      clearTimeout(item.timer);
      item.reject(new Error('更新模拟已关闭'));
    }
    if (relaunchTimer !== undefined) {
      clearTimeout(relaunchTimer);
      relaunchTimer = undefined;
    }
  };

  const scheduleRelaunch = () => {
    if (relaunchTimer !== undefined) clearTimeout(relaunchTimer);
    relaunchTimer = setTimeout(() => {
      relaunchTimer = undefined;
      run.update((value) => value + 1);
    }, 900);
  };

  const adapter: UpdateAdapter = {
    async initialize() {
      const updated = installedVersion === RELEASE.version;
      return {
        version: installedVersion,
        supported: true,
        installed: updated,
        announcement: updated
          ? { version: RELEASE.version, notes: RELEASE.notes, seen: announcementSeen }
          : undefined,
      };
    },
    async check() {
      await wait(800);
      if (installedVersion === RELEASE.version) return null;
      return { ...RELEASE };
    },
    download(progress) {
      return new Promise<void>((resolve, reject) => {
        const total = RELEASE.size ?? 0;
        let received = 0;
        const step = Math.max(1, Math.ceil(total / 24));
        const timer = setInterval(() => {
          received = Math.min(total, received + step);
          progress(received, total);
          if (received < total) return;
          clearInterval(timer);
          downloadStop = undefined;
          resolve();
        }, 125);
        downloadStop = (reason) => {
          clearInterval(timer);
          downloadStop = undefined;
          reject(reason ?? new Error('下载已取消'));
        };
      });
    },
    cancel() {
      downloadStop?.(new Error('下载已取消'));
    },
    async install(): Promise<InstallState> {
      await wait(target === 'desktop' ? 1000 : 800);
      if (target === 'desktop') {
        staged = true;
        return 'staged';
      }
      if (!permissionGranted) return 'permission';
      installStarted = true;
      installedVersion = RELEASE.version;
      scheduleRelaunch();
      return 'installing';
    },
    ...(target === 'desktop'
      ? {
        async restart(): Promise<InstallState> {
          await wait(600);
          if (!staged) throw new Error('更新尚未准备好');
          staged = false;
          installedVersion = RELEASE.version;
          scheduleRelaunch();
          return 'installing';
        },
      }
      : {}),
    async installationState(): Promise<InstallState> {
      if (target === 'desktop') return 'installing';
      if (!permissionGranted) return 'permission';
      return installStarted ? 'installing' : 'ready';
    },
    async openPermission() {
      permissionGranted = true;
    },
    async openRelease() {},
    async markAnnouncementSeen(version) {
      if (version === RELEASE.version) announcementSeen = true;
    },
    dispose() {
      clearPending();
      downloadStop?.(new Error('更新模拟已关闭'));
      downloadStop = undefined;
    },
  };

  return {
    adapter,
    run,
  };
}
