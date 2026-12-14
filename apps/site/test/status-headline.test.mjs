import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getStatusHeadline } from '../src/lib/status-headline.ts';

const operational = { overall: 'operational' };

test('an unreachable API without a snapshot produces an honest unavailable headline', () => {
  assert.deepEqual(getStatusHeadline(null, false, 'unreachable'), {
    state: 'unknown',
    title: '服务状态不可达',
    summary: '状态 API 暂时无法连接。下载与页面内容不受影响。',
  });
});

test('a live snapshot replaces the initial loading headline with its current state', () => {
  assert.deepEqual(getStatusHeadline(operational, false, 'ok'), {
    state: 'operational',
    title: '所有服务运行正常',
    summary:
      '内容、目录、播放与分发接口在 VPS 监控点均可访问；媒体段可获取，解码与实际播放未验证。',
  });
});

test('an old snapshot remains unknown rather than showing a healthy headline', () => {
  assert.deepEqual(getStatusHeadline(operational, true, 'ok'), {
    state: 'unknown',
    title: '数据已过期',
    summary: '最近一次检查超过 2.5 个周期没有更新，不把缓存结果当作正常。',
  });
});

test('maintenance and missing results get explicit headlines instead of unknown', () => {
  assert.deepEqual(getStatusHeadline({ overall: 'maintenance' }, false, 'ok'), {
    state: 'maintenance',
    title: '服务维护中',
    summary: '当前处于维护窗口：检查仍会记录，但不会发送重复告警。',
  });
  assert.deepEqual(getStatusHeadline({ overall: 'no_data' }, false, 'ok'), {
    state: 'no_data',
    title: '暂无可用检查结果',
    summary: '最近一轮检查没有产生可用步骤结果；下载与页面内容不受影响。',
  });
});
