import { expect, test } from 'nsh/test';
import { CoreError } from '../../../core-client/src/index';
import { errorMessage } from '../../src/error-messages';
import { historyProgress, playbackTime } from '../../src/format';
import { resolveText } from '../../src/i18n';
import { playbackForeground } from '../../src/playback';
import { withLocale } from './support';

export function registerApplicationPureTests() {
  test('playback time preserves minute/hour boundaries and distinguishes unknown from zero', () =>
    withLocale('zh', () => {
      expect([0, 59, 60, 756.9, 3599, 3600, 3661].map(playbackTime)).toEqual([
        '00:00',
        '00:59',
        '01:00',
        '12:36',
        '59:59',
        '1:00:00',
        '1:01:01',
      ]);
      expect([undefined, NaN, Infinity, -1].map(playbackTime)).toEqual([
        '--:--',
        '--:--',
        '--:--',
        '--:--',
      ]);
      expect(historyProgress({ episode: 0, position: 12 })).toBe('看到 00:12');
      expect(historyProgress({ episode: 2, position: 12 })).toBe('第 2 集 · 看到 00:12');
    }));

  test('fullscreen lifecycle keeps playback while its window has focus', () => {
    expect(playbackForeground('active', true, true)).toBe(true);
    expect(playbackForeground('inactive', true, true)).toBe(true);
    expect(playbackForeground('inactive', true, false)).toBe(false);
    expect(playbackForeground('inactive', true, undefined)).toBe(false);
    expect(playbackForeground('inactive', true, false, true)).toBe(true);
    expect(playbackForeground('background', true, true)).toBe(false);
    expect(playbackForeground('background', true, true, true)).toBe(true);
    expect(playbackForeground('active', false, true)).toBe(false);
  });

  test('request copy uses error categories, keeps raw details for diagnostics and ignores cancellation', () =>
    withLocale('zh', () => {
      const timeout = new CoreError('raw transport details', 'UPSTREAM_TIMEOUT', 504);
      expect(resolveText(errorMessage(timeout, 'errors.operation.search'))).toBe(
        '搜索失败：内容服务连接超时，请重试',
      );
      expect(timeout.message).toBe('raw transport details');
      expect(
        resolveText(
          errorMessage(new CoreError('raw', 'UNKNOWN', 401), 'errors.operation.accountAction'),
        ),
      ).toBe('账号操作未完成：登录状态已失效，请重新登录');
      expect(
        resolveText(errorMessage(new CoreError('raw', 'UNKNOWN', 429), 'errors.operation.search')),
      ).toBe('搜索失败：请求过于频繁，请稍后再试');
      expect(
        resolveText(
          errorMessage(new CoreError('raw', 'UNKNOWN', 503), 'errors.operation.detailLoad'),
        ),
      ).toBe('详情加载失败：服务暂时不可用，请稍后重试');
      expect(
        resolveText(
          errorMessage(new Error('raw stack or server message'), 'errors.operation.recordLoad'),
        ),
      ).toBe('记录加载失败，请重试');
      expect(resolveText(errorMessage({ name: 'AbortError' }, 'errors.operation.search'))).toBe(
        '',
      );
    }));
}
