import { expect, test } from 'nsh/test';
import {
  type AndroidUpdateInfo,
  hasUpdateSpace,
  isUpdateCancelledOrClosed,
  mapAndroidInstallation,
  mapShellReceipt,
  parseStoredAnnouncement,
  requiredUpdateBytes,
  snapshotCandidate,
} from '../../src/updates-host';

const info = (overrides: Partial<AndroidUpdateInfo>): AndroidUpdateInfo => ({
  version: '1.2.3',
  build: 4,
  freeBytes: 0,
  permission: false,
  state: 'idle',
  message: '',
  ...overrides,
});

export function registerUpdatesHostTests() {
  test('shell receipts are reduced to the three shared outcomes', () => {
    expect(mapShellReceipt('updated')).toBe('updated');
    expect(mapShellReceipt('interrupted')).toBe('interrupted');
    expect(mapShellReceipt('none')).toBe('none');
    expect(mapShellReceipt('stale')).toBe('none');
    expect(mapShellReceipt(undefined)).toBe('none');
  });

  test('stored announcements are retained only for the installed version', () => {
    const notes = '## 本版更新\n\n- 修复播放恢复。\n';
    expect(
      parseStoredAnnouncement(JSON.stringify({ version: '1.2.0', notes, seen: false }), '1.2.0'),
    ).toEqual({ version: '1.2.0', notes, seen: false });
    expect(
      parseStoredAnnouncement(JSON.stringify({ version: '1.1.0', seen: false }), '1.2.0'),
    ).toBeUndefined();
    expect(
      parseStoredAnnouncement(JSON.stringify({ version: '1.2.0', seen: 'no' }), '1.2.0'),
    ).toBeUndefined();
    expect(
      parseStoredAnnouncement(
        JSON.stringify({ version: '1.2.0', notes: 42, seen: false }),
        '1.2.0',
      ),
    ).toBeUndefined();
    expect(parseStoredAnnouncement('', '1.2.0')).toBeUndefined();
    expect(parseStoredAnnouncement('{', '1.2.0')).toBeUndefined();
  });

  test('Android installation probes preserve permission, install, success and error branches', () => {
    expect(mapAndroidInstallation(info({ permission: false }), true)).toEqual({
      state: 'permission',
      awaitingPermission: true,
    });
    expect(mapAndroidInstallation(info({ permission: true }), true)).toEqual({
      state: 'ready',
      awaitingPermission: false,
    });
    expect(mapAndroidInstallation(info({ permission: true, state: 'success' }), false)).toEqual({
      state: 'success',
      awaitingPermission: false,
    });
    expect(mapAndroidInstallation(info({ permission: true, state: 'installing' }), false)).toEqual({
      state: 'installing',
      awaitingPermission: false,
    });
    expect(
      mapAndroidInstallation(
        info({ permission: false, state: 'installError', message: '包校验失败' }),
        false,
      ),
    ).toEqual({ state: 'installError', awaitingPermission: false, message: '包校验失败' });
    expect(
      mapAndroidInstallation(
        info({ permission: false, state: 'installError', message: '' }),
        false,
      ),
    ).toEqual({ state: 'installError', awaitingPermission: false, message: '' });
  });

  test('Android snapshots become candidates only when their manifest size is safe', () => {
    expect(snapshotCandidate({ ready: false, received: 0 })).toBeUndefined();
    const notes = '## 本版更新\n\n### 播放体验\n\n- 修复播放恢复。\n';
    expect(
      snapshotCandidate({
        ready: true,
        received: 12,
        path: '/private/update.apk',
        manifest: { version: '1.2.3', notes, platforms: { android: { size: 4096 } } },
      }),
    ).toEqual({ version: '1.2.3', size: 4096, canInstall: true, notes });
    expect(
      snapshotCandidate({
        ready: true,
        received: 12,
        manifest: { version: '1.2.3', notes: ' ', platforms: { android: { size: 4096 } } },
      })?.notes,
    ).toBeUndefined();
    expect(
      snapshotCandidate({
        ready: true,
        received: 12,
        manifest: { version: '1.2.3', platforms: { android: { size: 0 } } },
      }),
    ).toBeUndefined();
    expect(
      snapshotCandidate({
        ready: true,
        received: 12,
        manifest: { version: '', platforms: { android: { size: 4096 } } },
      }),
    ).toBeUndefined();
  });

  test('space validation accounts for the APK, temporary copy and reserve', () => {
    const size = 4096;
    const required = requiredUpdateBytes(size);
    expect(hasUpdateSpace(required, size)).toBe(true);
    expect(hasUpdateSpace(required - 1, size)).toBe(false);
    expect(hasUpdateSpace(required, 0)).toBe(false);
    expect(hasUpdateSpace(required, -1)).toBe(false);
    expect(hasUpdateSpace(Number.NaN, size)).toBe(false);
    expect(hasUpdateSpace(required, Number.POSITIVE_INFINITY)).toBe(false);
  });

  test('closed and cancelled flags share one stop decision', () => {
    expect(isUpdateCancelledOrClosed(false, false)).toBe(false);
    expect(isUpdateCancelledOrClosed(false, true)).toBe(true);
    expect(isUpdateCancelledOrClosed(true, false)).toBe(true);
    expect(isUpdateCancelledOrClosed(true, true)).toBe(true);
  });
}
