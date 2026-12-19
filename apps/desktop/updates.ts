import { openUrl } from 'nsh';
import {
  checkForUpdate,
  downloadUpdate,
  installAndRestart,
  installOnQuit,
  shellInfo,
} from 'nsh/updater';
import { DesktopUpdateReceipt } from 'hongguo-desktop/native';
import {
  type AppUpdate,
  mapShellReceipt,
  parseStoredAnnouncement,
  type UpdateAdapter,
} from '../../packages/app/src/index';

const release = 'https://github.com/bijinfeng/hongguo-tv/releases/latest';
/** NSH retains the last checked target globally; only the root controller may call it. */
export function desktopUpdates(): UpdateAdapter {
  let candidate: AppUpdate | null = null;
  let staged = false;
  let downloadAbort: AbortController | undefined;
  const stopDownload = () => {
    downloadAbort?.abort();
    downloadAbort = undefined;
  };
  return {
    async initialize() {
      const info = shellInfo();
      const version = info.version ?? '开发版本';
      // The receipt produces the one-time outcome and persists the announcement for later review.
      const receipt = mapShellReceipt(
        info.version ? await DesktopUpdateReceipt.confirm(info.version) : 'none',
      );
      return {
        version,
        supported: !!info.version,
        installed: receipt === 'updated',
        interrupted: receipt === 'interrupted',
        announcement: info.version
          ? parseStoredAnnouncement(await DesktopUpdateReceipt.announcement(), version)
          : undefined,
      };
    },
    async check() {
      candidate = await checkForUpdate();
      return candidate;
    },
    async download(progress) {
      const abort = new AbortController();
      downloadAbort = abort;
      try {
        await downloadUpdate((value) => progress(value.received, value.total), {
          signal: abort.signal,
        });
      } finally {
        if (downloadAbort === abort) downloadAbort = undefined;
      }
    },
    async install() {
      if (!candidate) throw new Error('请先检查并下载更新');
      // NSH unpacks and checks the staged app now, so a bad package still fails here;
      // quitting then only swaps it in. The receipt is what confirms that swap happened.
      await DesktopUpdateReceipt.expect(candidate.version, candidate.notes ?? undefined);
      try {
        await installOnQuit();
      } catch (reason) {
        await DesktopUpdateReceipt.clear();
        throw reason;
      }
      staged = true;
      return 'staged';
    },
    async restart() {
      if (!staged) throw new Error('更新尚未准备好，请重新下载');
      // NSH keeps the verified staged update when the immediate install cannot continue; quitting
      // later still installs it, and the shared controller reports that retained state on failure.
      await installAndRestart();
      return 'installing';
    },
    async openRelease() {
      if (!(await openUrl(release)).opened) throw new Error('无法打开下载页面');
    },
    cancel: stopDownload,
    async markAnnouncementSeen(version) {
      await DesktopUpdateReceipt.reviewed(version);
    },
    dispose: stopDownload,
  };
}
