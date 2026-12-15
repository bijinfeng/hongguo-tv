import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import {
  failureCategory,
  formatBytes,
  formatHistoryInterval,
  getHistoryBucketIndex,
  getHistoryBucketLabel,
  getHistoryBucketRange,
  getNextHistoryBucketIndex,
  getStatusHeadline,
  stepMetadata,
  stepOutcome,
} from '../status.js';

const historyWindow = {
  generatedAt: 10_000,
  windowMs: 6_000,
  bucketMs: 1_000,
};

test('history buckets map to exact intervals in the rolling window', () => {
  assert.deepEqual(getHistoryBucketRange(historyWindow, 0), {
    startMs: 4_000,
    endMs: 5_000,
  });
  assert.deepEqual(getHistoryBucketRange(historyWindow, 5), {
    startMs: 9_000,
    endMs: 10_000,
  });
  assert.equal(getHistoryBucketRange(historyWindow, -1), null);
  assert.equal(getHistoryBucketRange(historyWindow, 6), null);
});

test('history interval labels include local dates and an explicit UTC offset', () => {
  assert.equal(
    formatHistoryInterval(Date.UTC(2026, 11, 8, 7), Date.UTC(2026, 11, 8, 10), 'Asia/Shanghai'),
    '12/08 15:00–18:00 (UTC+08:00)',
  );
  assert.equal(
    formatHistoryInterval(Date.UTC(2026, 11, 8, 15), Date.UTC(2026, 11, 8, 18), 'Asia/Shanghai'),
    '12/08 23:00–12/09 02:00 (UTC+08:00)',
  );
});

test('history distinguishes empty buckets from recorded no-data results', () => {
  assert.deepEqual(getHistoryBucketLabel(null), {
    status: 'no_data',
    label: '暂无历史记录',
  });
  assert.deepEqual(getHistoryBucketLabel('no_data'), {
    status: 'no_data',
    label: '暂无可用结果',
  });
  assert.deepEqual(getHistoryBucketLabel('outage'), {
    status: 'outage',
    label: '中断',
  });
});

test('pointer positions select and clamp history buckets', () => {
  const track = { left: 100, width: 560 };
  assert.equal(getHistoryBucketIndex(100, track, 56), 0);
  assert.equal(getHistoryBucketIndex(305, track, 56), 20);
  assert.equal(getHistoryBucketIndex(660, track, 56), 55);
  assert.equal(getHistoryBucketIndex(200, { left: 0, width: 0 }, 56), null);
});

test('history keyboard navigation does not wrap', () => {
  assert.equal(getNextHistoryBucketIndex(20, 'ArrowLeft', 56), 19);
  assert.equal(getNextHistoryBucketIndex(20, 'ArrowRight', 56), 21);
  assert.equal(getNextHistoryBucketIndex(0, 'ArrowLeft', 56), 0);
  assert.equal(getNextHistoryBucketIndex(55, 'ArrowRight', 56), 55);
  assert.equal(getNextHistoryBucketIndex(20, 'Home', 56), 0);
  assert.equal(getNextHistoryBucketIndex(20, 'End', 56), 55);
  assert.equal(getNextHistoryBucketIndex(20, 'Escape', 56), null);
});

test('headlines are honest for loading, unreachable and stale data', () => {
  assert.equal(getStatusHeadline(null, false, 'connecting').title, '正在读取服务状态');
  assert.equal(getStatusHeadline(null, false, 'unreachable').title, '服务状态不可达');
  assert.equal(getStatusHeadline({ overall: 'operational' }, true, 'ok').title, '数据已过期');
});

test('operational, degraded, outage, maintenance and no-data remain explicit', () => {
  assert.equal(getStatusHeadline({ overall: 'operational' }, false, 'ok').state, 'operational');
  assert.equal(getStatusHeadline({ overall: 'degraded' }, false, 'ok').title, '部分服务异常');
  assert.equal(getStatusHeadline({ overall: 'outage' }, false, 'ok').title, '核心服务中断');
  assert.equal(getStatusHeadline({ overall: 'maintenance' }, false, 'ok').state, 'maintenance');
  assert.equal(getStatusHeadline({ overall: 'no_data' }, false, 'ok').state, 'no_data');
});

test('failure categories keep upstream details out of the page vocabulary', () => {
  assert.equal(failureCategory('MEDIA_TIMEOUT'), '超时');
  assert.equal(failureCategory('HTTP_STATUS'), 'HTTP 状态错误');
  assert.equal(failureCategory('GITHUB_MANIFEST_INVALID'), '清单格式错误');
  assert.equal(failureCategory('SOMETHING_TRANSPORT'), '传输错误');
  assert.equal(failureCategory('SOMETHING_EMPTY'), '空响应');
  assert.equal(failureCategory('SOMETHING_INVALID_TYPE'), '类型不符');
  assert.equal(failureCategory('SOMETHING_UNSUPPORTED_MEDIA'), '媒体不支持');
  assert.equal(failureCategory(null), null);
});

test('media bytes and metadata stay bounded and readable', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(64 * 1024), '64 KB');
  assert.equal(formatBytes(2.5 * 1024 * 1024), '2.5 MB');
  assert.equal(formatBytes(Number.NaN), '0 B');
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
});

test('step outcomes preserve skipped and failed states', () => {
  assert.equal(stepOutcome({ outcome: 'ok' }), 'operational');
  assert.equal(stepOutcome({ outcome: 'degraded' }), 'degraded');
  assert.equal(stepOutcome({ outcome: 'failed' }), 'outage');
  assert.equal(stepOutcome({ outcome: 'skipped' }), 'no_data');
});

test('the embedded page loads only same-origin assets and displays no secret', async () => {
  const html = await readFile(new URL('../../templates/status.html', import.meta.url), 'utf8');
  assert.match(html, /href="\/assets\/status\.css"/);
  assert.match(html, /src="\/assets\/status\.js"/);
  assert.doesNotMatch(html, /Bearer\s+[A-Za-z0-9]/);
  assert.doesNotMatch(html, /MCP_TOKEN/);
  assert.doesNotMatch(html, /https?:\/\/[^"]+\/mcp/);
  assert.match(html, /name="robots" content="noindex, nofollow, noarchive"/);
  assert.doesNotMatch(html, /<h1>|class="page-head"|上游依赖与运行证据/);
  assert.doesNotMatch(html, /bijinfeng\.github\.io/);
});

test('the login page is a same-origin Rust template without browser Basic auth', async () => {
  const html = await readFile(new URL('../../templates/login.html', import.meta.url), 'utf8');
  const script = await readFile(new URL('../login.js', import.meta.url), 'utf8');
  assert.match(html, /action="\/login"/);
  assert.match(html, /href="\/assets\/status\.css"/);
  assert.match(html, /href="\/assets\/login\.css"/);
  assert.match(html, /src="\/assets\/login\.js"/);
  assert.match(html, /name="username"/);
  assert.match(html, /name="credential"/);
  assert.match(html, /minlength="12"/);
  assert.match(html, /type="pass&#119;ord"/);
  assert.match(script, /const passwordType = 'pass' \+ 'word'/);
  assert.doesNotMatch(html, /\{\{PASSWORD/);
  assert.doesNotMatch(script, /\{\{PASSWORD/);
  assert.doesNotMatch(html, /www-authenticate|Authorization:\s*Basic|MCP_TOKEN/);
});
