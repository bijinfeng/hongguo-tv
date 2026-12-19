import { locale, localeSettings } from 'nsh';
import { expect, test } from 'nsh/test';
import { calendarDateLabel } from '../../src/calendar';
import { actorName, dramaTitle } from '../../src/content-labels';
import { chinaTimeLabel, historyProgress, playbackTime, unixStampLabel } from '../../src/format';
import { resolveText, text } from '../../src/i18n';
import { withLocale } from './support';

export function registerLocalizationPureTests() {
  test('locale-aware formatting follows the language while China time stays fixed', async () => {
    const instant = new Date(1794614400 * 1000);
    const zhTime = await withLocale('zh', () => {
      const value = chinaTimeLabel(instant);
      expect(value).toContain('2026年11月14日');
      expect(value).toBe(
        new Intl.DateTimeFormat(locale(), {
          timeZone: 'Asia/Shanghai',
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: localeSettings().hourCycle,
        }).format(instant),
      );
      expect(unixStampLabel(1794614400)).toBe(value);
      expect(historyProgress({ episode: 2, position: 12 })).toBe('第 2 集 · 看到 00:12');
      expect(calendarDateLabel('20261114', '20261114')).toBe('今天 · 11月14日');
      return value;
    });

    await withLocale('en', () => {
      const enTime = chinaTimeLabel(instant);
      expect(enTime).toContain('Nov 14, 2026');
      expect(enTime).not.toBe(zhTime);
      expect(historyProgress({ episode: 2, position: 12 })).toBe('Episode 2 · Watched to 00:12');
      expect(calendarDateLabel('20261114', '20261114')).toBe('Today · Nov 14');
      expect(playbackTime(756.9)).toBe('12:36');
    });
  });

  test('absent content titles and names use localized fallbacks while upstream text passes through', async () => {
    await withLocale('en', () => {
      expect(dramaTitle('')).toBe('Untitled drama');
      expect(dramaTitle('  ')).toBe('Untitled drama');
      expect(dramaTitle('Legal Drama')).toBe('Legal Drama');
      expect(actorName('')).toBe('Unknown actor');
      expect(actorName('Actor A')).toBe('Actor A');
    });

    await withLocale('zh', () => {
      expect(dramaTitle('')).toBe('未命名短剧');
      expect(actorName('')).toBe('未知演员');
    });
  });

  test('stored text descriptors resolve in the active language with nested params', async () => {
    const message = text('history.label.favorite', { title: text('detail.untitledDrama') });
    await withLocale('zh', () => {
      expect(resolveText(message)).toBe('未命名短剧 · 收藏');
    });
    await withLocale('en', () => {
      expect(resolveText(message)).toBe('Untitled drama · Favorite');
    });
  });
}
