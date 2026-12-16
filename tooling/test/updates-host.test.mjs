import assert from 'node:assert/strict';
import test from 'node:test';

const {
  hasUpdateSpace,
  isUpdateCancelledOrClosed,
  mapAndroidInstallation,
  mapShellReceipt,
  parseStoredAnnouncement,
  requiredUpdateBytes,
  snapshotCandidate,
} = await import('../../packages/app/src/updates-host.ts');

test('shell receipts are reduced to the three shared outcomes', () => {
  assert.equal(mapShellReceipt('updated'), 'updated');
  assert.equal(mapShellReceipt('interrupted'), 'interrupted');
  assert.equal(mapShellReceipt('none'), 'none');
  assert.equal(mapShellReceipt('stale'), 'none');
  assert.equal(mapShellReceipt(undefined), 'none');
});

test('stored announcements are retained only for the installed version', () => {
  const notes = '## 本版更新\n\n- 修复播放恢复。\n';
  assert.deepEqual(
    parseStoredAnnouncement(JSON.stringify({ version: '1.2.0', notes, seen: false }), '1.2.0'),
    { version: '1.2.0', notes, seen: false },
  );
  assert.equal(
    parseStoredAnnouncement(JSON.stringify({ version: '1.1.0', seen: false }), '1.2.0'),
    undefined,
  );
  assert.equal(
    parseStoredAnnouncement(JSON.stringify({ version: '1.2.0', seen: 'no' }), '1.2.0'),
    undefined,
  );
  assert.equal(
    parseStoredAnnouncement(JSON.stringify({ version: '1.2.0', notes: 42, seen: false }), '1.2.0'),
    undefined,
  );
  assert.equal(parseStoredAnnouncement('', '1.2.0'), undefined);
  assert.equal(parseStoredAnnouncement('{', '1.2.0'), undefined);
});

test('Android installation probes preserve permission, install, success and error branches', () => {
  assert.deepEqual(
    mapAndroidInstallation({ permission: false, state: 'idle', message: '' }, true),
    {
      state: 'permission',
      awaitingPermission: true,
    },
  );
  assert.deepEqual(mapAndroidInstallation({ permission: true, state: 'idle', message: '' }, true), {
    state: 'ready',
    awaitingPermission: false,
  });
  assert.deepEqual(
    mapAndroidInstallation({ permission: true, state: 'success', message: '' }, false),
    {
      state: 'success',
      awaitingPermission: false,
    },
  );
  assert.deepEqual(
    mapAndroidInstallation({ permission: true, state: 'installing', message: '' }, false),
    { state: 'installing', awaitingPermission: false },
  );
  assert.deepEqual(
    mapAndroidInstallation(
      { permission: false, state: 'installError', message: '包校验失败' },
      false,
    ),
    { state: 'installError', awaitingPermission: false, message: '包校验失败' },
  );
  assert.deepEqual(
    mapAndroidInstallation({ permission: false, state: 'installError', message: '' }, false),
    { state: 'installError', awaitingPermission: false, message: '安装未完成，请重试' },
  );
});

test('Android snapshots become candidates only when their manifest size is safe', () => {
  assert.equal(snapshotCandidate({ ready: false, received: 0 }), undefined);
  const notes = '## 本版更新\n\n### 播放体验\n\n- 修复播放恢复。\n';
  assert.deepEqual(
    snapshotCandidate({
      ready: true,
      received: 12,
      path: '/private/update.apk',
      manifest: { version: '1.2.3', notes, platforms: { android: { size: 4096 } } },
    }),
    { version: '1.2.3', size: 4096, canInstall: true, notes },
  );
  assert.equal(
    snapshotCandidate({
      ready: true,
      received: 12,
      manifest: { version: '1.2.3', notes: ' ', platforms: { android: { size: 4096 } } },
    }).notes,
    undefined,
  );
  assert.equal(
    snapshotCandidate({
      ready: true,
      received: 12,
      manifest: { version: '1.2.3', platforms: { android: { size: 0 } } },
    }),
    undefined,
  );
  assert.equal(
    snapshotCandidate({
      ready: true,
      received: 12,
      manifest: { version: '', platforms: { android: { size: 4096 } } },
    }),
    undefined,
  );
});

test('space validation accounts for the APK, temporary copy and reserve', () => {
  const size = 4096;
  const required = requiredUpdateBytes(size);
  assert.equal(hasUpdateSpace(required, size), true);
  assert.equal(hasUpdateSpace(required - 1, size), false);
  assert.equal(hasUpdateSpace(required, 0), false);
  assert.equal(hasUpdateSpace(required, -1), false);
  assert.equal(hasUpdateSpace(Number.NaN, size), false);
  assert.equal(hasUpdateSpace(required, Number.POSITIVE_INFINITY), false);
});

test('closed and cancelled flags share one stop decision', () => {
  assert.equal(isUpdateCancelledOrClosed(false, false), false);
  assert.equal(isUpdateCancelledOrClosed(false, true), true);
  assert.equal(isUpdateCancelledOrClosed(true, false), true);
  assert.equal(isUpdateCancelledOrClosed(true, true), true);
});
