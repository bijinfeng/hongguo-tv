import { expect, test } from 'nsh/test';
import { t, type TranslationKey } from 'nsh/i18n';
import { updatePrimaryAction as desktopUpdateAction } from '../../src/desktop/update-actions';
import { updatePrimaryAction as mobileUpdateAction } from '../../src/mobile/update-actions';
import { updatePrimaryAction as tvUpdateAction } from '../../src/tv/update-actions';
import {
  type UpdateActionCommands,
  type UpdateActionKind,
  updatePrimaryAction,
} from '../../src/updates-flow';
import type { UpdatePhase } from '../../src/updates';
import { CoreError } from '../../../core-client/src/index';
import { errorMessage } from '../../src/error-messages';
import { historyProgress, playbackTime } from '../../src/format';
import { resolveText } from '../../src/i18n';
import { playbackForeground } from '../../src/playback';
import { reallyBackground, windowFocused, windowVisible } from '../../src/window-visibility';
import { withLocale } from './support';

const updateCases: [
  UpdatePhase,
  UpdateActionKind,
  'primary' | 'quiet',
  keyof UpdateActionCommands,
  TranslationKey,
][] = [
  ['idle', 'check', 'quiet', 'check', 'updates.action.checkForUpdates'],
  ['latest', 'checkAgain', 'quiet', 'check', 'updates.action.checkAgain'],
  ['available', 'download', 'primary', 'download', 'updates.action.downloadUpdate'],
  ['manual', 'release', 'primary', 'openRelease', 'updates.action.openRelease'],
  ['ready', 'install', 'primary', 'install', 'updates.action.prepareInstall'],
  ['staged', 'restart', 'primary', 'restart', 'updates.action.restartUpdate'],
  ['interrupted', 'checkAgain', 'quiet', 'check', 'updates.action.checkAgain'],
  ['permission', 'permission', 'primary', 'permission', 'updates.action.openSettings'],
  ['success', 'checkAgain', 'quiet', 'check', 'updates.action.checkAgain'],
  ['checkError', 'retry', 'primary', 'check', 'updates.action.retry'],
  ['downloadError', 'downloadAgain', 'primary', 'download', 'updates.action.downloadAgain'],
  ['saveError', 'installAgain', 'primary', 'install', 'updates.action.retryInstall'],
  ['installError', 'installAgain', 'primary', 'install', 'updates.action.retryInstall'],
];

export function registerApplicationPureTests() {
  test('update command metadata contains only semantic kind, treatment and the admitted command', () => {
    const calls: (keyof UpdateActionCommands)[] = [];
    const commands: UpdateActionCommands = {
      download: async () => {
        calls.push('download');
      },
      install: async () => {
        calls.push('install');
      },
      restart: async () => {
        calls.push('restart');
      },
      permission: async () => {
        calls.push('permission');
      },
      openRelease: async () => {
        calls.push('openRelease');
      },
      check: async () => {
        calls.push('check');
      },
    };
    for (const [phase, kind, variant, command] of updateCases) {
      const action = updatePrimaryAction(phase)!;
      expect(Object.keys(action).sort()).toEqual(['kind', 'run', 'variant']);
      expect(action.kind).toBe(kind);
      expect(action.variant).toBe(variant);
      const before = calls.length;
      action.run(commands);
      expect(calls.slice(before)).toEqual([command]);
    }
    const busy: UpdatePhase[] = [
      'initializing',
      'checking',
      'downloading',
      'cancelling',
      'saving',
      'staging',
      'installing',
    ];
    for (const phase of busy) {
      expect(updatePrimaryAction(phase)).toBeUndefined();
      expect(desktopUpdateAction(phase)).toBeUndefined();
      expect(mobileUpdateAction(phase)).toBeUndefined();
      expect(tvUpdateAction(phase)).toBeUndefined();
    }
  });

  test('target update labels preserve desktop and phone preparation copy versus TV installer copy', () =>
    withLocale('zh', () => {
      for (const [phase, kind, variant, , desktopLabel] of updateCases) {
        const desktop = desktopUpdateAction(phase)!;
        const phone = mobileUpdateAction(phase)!;
        const tv = tvUpdateAction(phase)!;
        const tvLabel = kind === 'install'
          ? 'updates.action.installUpdate'
          : kind === 'installAgain'
          ? 'updates.action.installAgain'
          : desktopLabel;
        expect(desktop.label).toBe(t(desktopLabel));
        expect(phone.label).toBe(t(desktopLabel));
        expect(tv.label).toBe(t(tvLabel));
        expect(desktop.kind).toBe(kind);
        expect(phone.kind).toBe(kind);
        expect(tv.kind).toBe(kind);
        expect(desktop.variant).toBe(variant);
        expect(phone.variant).toBe(variant);
        expect(tv.variant).toBe(variant);
        const restartable = desktopUpdateAction(phase, true)!;
        const restartableLabel = kind === 'install' || kind === 'installAgain'
          ? 'updates.action.installAndRestart'
          : desktopLabel;
        expect(restartable.label).toBe(t(restartableLabel));
        expect(restartable.kind).toBe(kind);
        expect(restartable.variant).toBe(variant);
      }
    }));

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

  test('lifecycle separates visible inactive from real background and fullscreen transitions', () => {
    expect(windowVisible('active')).toBe(true);
    expect(windowVisible('inactive')).toBe(true);
    expect(windowVisible('background')).toBe(false);
    expect(windowFocused('active')).toBe(true);
    expect(windowFocused('inactive')).toBe(false);
    expect(windowFocused('background')).toBe(false);
    expect(windowFocused('active', null)).toBe(true);
    expect(windowFocused('active', { focused: true, visible: true, minimized: false })).toBe(true);
    expect(windowFocused('active', { focused: false })).toBe(false);
    expect(windowFocused('active', { visible: false })).toBe(false);
    expect(windowFocused('active', { minimized: true })).toBe(false);
    expect(windowFocused('inactive', { focused: true, visible: true })).toBe(false);
    expect(reallyBackground('active')).toBe(false);
    expect(reallyBackground('inactive')).toBe(false);
    expect(reallyBackground('inactive', { minimized: true })).toBe(true);
    expect(reallyBackground('inactive', { visible: false })).toBe(true);
    expect(reallyBackground('background')).toBe(true);
    expect(
      reallyBackground('background', { focused: true, placement: { mode: 'fullScreen' } }),
    ).toBe(false);
    expect(playbackForeground('active', true)).toBe(true);
    expect(playbackForeground('inactive', true)).toBe(true);
    expect(playbackForeground('inactive', true, { minimized: true })).toBe(false);
    expect(playbackForeground('background', true)).toBe(false);
    expect(
      playbackForeground(
        'background',
        true,
        { focused: true, placement: { mode: 'fullScreen' } },
      ),
    ).toBe(true);
    expect(
      playbackForeground(
        'background',
        true,
        { focused: false, placement: { mode: 'fullScreen' } },
      ),
    ).toBe(false);
    expect(playbackForeground('active', false)).toBe(false);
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
