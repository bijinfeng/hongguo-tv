import assert from 'node:assert/strict';
import { test } from 'node:test';
import { failureCategory, formatBytes, stepMetadata } from '../src/lib/status-detail.ts';

test('failure categories use the service vocabulary without exposing raw upstream text', () => {
  assert.equal(failureCategory('MEDIA_TIMEOUT'), '超时');
  assert.equal(failureCategory('HTTP_STATUS'), 'HTTP 状态错误');
  assert.equal(failureCategory('GITHUB_MANIFEST_INVALID'), '清单格式错误');
  assert.equal(failureCategory('SOMETHING_TRANSPORT'), '传输错误');
  assert.equal(failureCategory('SOMETHING_EMPTY'), '空响应');
  assert.equal(failureCategory('SOMETHING_INVALID_TYPE'), '类型不符');
  assert.equal(failureCategory('SOMETHING_UNSUPPORTED_MEDIA'), '媒体不支持');
  assert.equal(failureCategory(null), null);
});

test('media byte formatting stays bounded and readable', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(64 * 1024), '64 KB');
  assert.equal(formatBytes(2.5 * 1024 * 1024), '2.5 MB');
  assert.equal(formatBytes(Number.NaN), '0 B');
});

test('step metadata includes HTTP, failure category, safe detail and media bytes', () => {
  assert.deepEqual(
    stepMetadata(
      {
        id: 'media',
        httpStatus: 503,
        errorCode: 'MEDIA_TIMEOUT',
        detail: '媒体段读取失败',
      },
      { codec: 'HEVC', quality: '720P', length: 1234, bytes: 65536 },
    ),
    ['HTTP 503', '失败类别：超时', '64 KB · 720P · HEVC', '媒体段读取失败'],
  );
  assert.deepEqual(stepMetadata({ id: 'github', detail: '清单 v0.1.7' }, null), ['清单 v0.1.7']);
});
