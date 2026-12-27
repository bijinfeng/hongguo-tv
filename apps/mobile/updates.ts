import { host, openUrl } from 'nsh';
import { type MobileUpdater, MobileUpdates } from 'hongguo-mobile/native';
import {
  type AndroidUpdateInfo,
  type AndroidUpdateSnapshot,
  type AppUpdate,
  hasUpdateSpace,
  type InstallState,
  isUpdateCancelledOrClosed,
  mapAndroidInstallation,
  requiredUpdateBytes,
  snapshotCandidate,
  type UpdateAdapter,
} from '../../packages/app/src/index';
export function mobileUpdates(): UpdateAdapter {
  let native: MobileUpdater | undefined;
  let closed = false;
  let awaitingPermission = false;
  let downloadCancelled = false;
  const snapshot = () => JSON.parse(native!.snapshot()) as AndroidUpdateSnapshot;
  const candidate = (): AppUpdate | undefined => snapshotCandidate(snapshot());
  const info = () => host.call<AndroidUpdateInfo>('update.info');
  return {
    async initialize() {
      if (!host.available()) return { version: '开发版本', supported: false };
      const installed = await info();
      const owner = await MobileUpdates.open(installed.build);
      if (closed) {
        owner.dispose();
        return { version: installed.version, supported: false };
      }
      native?.dispose();
      native = owner;
      return {
        version: installed.version,
        supported: true,
        update: candidate(),
        ready: snapshot().ready,
        installed: installed.state === 'success',
        installing: installed.state === 'installing',
      };
    },
    async check() {
      if (!native) throw new Error('更新服务尚未就绪，请重新打开应用');
      await native.check();
      return candidate() ?? null;
    },
    async download(progress) {
      downloadCancelled = false;
      const size = candidate()?.size;
      if (size === undefined || !hasUpdateSpace((await info()).freeBytes, size)) {
        throw new Error('空间不足，请清理空间后重试');
      }
      if (isUpdateCancelledOrClosed(closed, downloadCancelled)) throw new Error('下载已取消');
      await host.call('update.allocate', requiredUpdateBytes(size));
      if (isUpdateCancelledOrClosed(closed, downloadCancelled)) throw new Error('下载已取消');
      const timer = setInterval(() => {
        if (closed) return;
        if (downloadCancelled) {
          native?.cancel();
          return;
        }
        const value = snapshot();
        progress(value.received, size);
      }, 250);
      try {
        await native!.download();
        progress(size, size);
      } finally {
        clearInterval(timer);
      }
    },
    cancel() {
      downloadCancelled = true;
      native?.cancel();
    },
    async install() {
      const value = snapshot();
      if (!value.ready || !value.path) throw new Error('更新包尚未准备好，请重新下载');
      const state = await host.call<InstallState>('update.install', JSON.stringify(value), {
        timeout: 0,
      });
      awaitingPermission = state === 'permission';
      return state;
    },
    async openPermission() {
      await host.call('update.permission');
    },
    async installationState() {
      const result = mapAndroidInstallation(await info(), awaitingPermission);
      awaitingPermission = result.awaitingPermission;
      if (result.state === 'installError') throw new Error(result.message);
      return result.state;
    },
    async openRelease() {
      if (!(await openUrl('https://github.com/bijinfeng/hongguo-tv/releases/latest')).opened) {
        throw new Error('无法打开下载页面');
      }
    },
    dispose() {
      closed = true;
      native?.cancel();
      native?.dispose();
      native = undefined;
    },
  };
}
