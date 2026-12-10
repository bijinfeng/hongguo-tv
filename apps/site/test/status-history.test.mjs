import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  formatHistoryInterval,
  getHistoryBucketIndex,
  getHistoryBucketLabel,
  getHistoryBucketRange,
  getNextHistoryBucketIndex,
  getHistoryTooltipLeft,
} from '../src/lib/history-timeline.ts';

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

test('history interval tooltip uses local dates and an explicit UTC offset', () => {
  assert.equal(
    formatHistoryInterval(Date.UTC(2026, 11, 8, 7), Date.UTC(2026, 11, 8, 10), 'Asia/Shanghai'),
    '12/08 15:00–18:00 (UTC+08:00)',
  );
});

test('history interval tooltip includes both dates when a bucket crosses midnight', () => {
  assert.equal(
    formatHistoryInterval(Date.UTC(2026, 11, 8, 15), Date.UTC(2026, 11, 8, 18), 'Asia/Shanghai'),
    '12/08 23:00–12/09 02:00 (UTC+08:00)',
  );
});

test('history interval tooltip reports both offsets across a daylight-saving change', () => {
  assert.equal(
    formatHistoryInterval(
      Date.UTC(2026, 2, 8, 6, 30),
      Date.UTC(2026, 2, 8, 8, 30),
      'America/New_York',
    ),
    '03/08 01:30–04:30 (UTC-05:00 → UTC-04:00)',
  );
});

test('history distinguishes an empty bucket from a recorded step with no usable result', () => {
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

test('pointer positions select the matching bucket and clamp at the track edges', () => {
  const track = { left: 100, width: 560 };

  assert.equal(getHistoryBucketIndex(100, track, 56), 0);
  assert.equal(getHistoryBucketIndex(305, track, 56), 20);
  assert.equal(getHistoryBucketIndex(660, track, 56), 55);
  assert.equal(getHistoryBucketIndex(200, { left: 0, width: 0 }, 56), null);
});

test('tooltip alignment stays inside the timeline at either edge', () => {
  const track = { left: 100, width: 300 };

  assert.equal(getHistoryTooltipLeft(101, track, 260), 138);
  assert.equal(getHistoryTooltipLeft(250, track, 260), 150);
  assert.equal(getHistoryTooltipLeft(399, track, 260), 162);
});

test('keyboard navigation moves through history without wrapping', () => {
  assert.equal(getNextHistoryBucketIndex(20, 'ArrowLeft', 56), 19);
  assert.equal(getNextHistoryBucketIndex(20, 'ArrowRight', 56), 21);
  assert.equal(getNextHistoryBucketIndex(0, 'ArrowLeft', 56), 0);
  assert.equal(getNextHistoryBucketIndex(55, 'ArrowRight', 56), 55);
  assert.equal(getNextHistoryBucketIndex(20, 'Home', 56), 0);
  assert.equal(getNextHistoryBucketIndex(20, 'End', 56), 55);
  assert.equal(getNextHistoryBucketIndex(20, 'Escape', 56), null);
});

test('a tooltip wider than the track stays centred instead of leaving it', () => {
  // The narrow viewport cannot fit both gutters; clamping clientX alone produced a
  // negative left position in the audit's edge probe. The tooltip centre must stay at 50.
  assert.equal(getHistoryTooltipLeft(150, { left: 100, width: 100 }, 260), 50);
  assert.equal(getHistoryTooltipLeft(0, { left: 100, width: 100 }, 260), 50);
  assert.equal(getHistoryTooltipLeft(999, { left: 100, width: 100 }, 260), 50);
});
