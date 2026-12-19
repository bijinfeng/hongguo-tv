import { expect, test } from 'nsh/test';
import { libraryProviderView } from '../../src/library-providers';
import { withLocale } from './support';

export function registerLibraryProviderTests() {
  const names: Record<string, string> = { hongguo: '红果', xifan: '西饭' };
  const name = (id: string) => names[id] ?? `未知来源 ${id}`;
  const entry = (provider: string | undefined, series: string) => ({
    drama: {
      ...(provider ? { provider_id: provider } : {}),
      series_id: series,
      title: `合成${series}`,
      cover: '',
      intro: '',
    },
  });

  test('a single source keeps a plain label and no all-source choice', () => {
    const view = libraryProviderView([entry(undefined, '1'), entry('hongguo', '2')], 'all', name);
    expect(view.options).toEqual([{ value: 'hongguo', title: '红果' }]);
    expect(view.value).toBe('hongguo');
    expect(view.entries.length).toBe(2);
    expect(view.filtered).toBe(false);
    expect(view.canClearAll).toBe(true);
  });

  test('multiple sources add all, keep identical native IDs distinct and filter exactly', () =>
    withLocale('zh', () => {
      const entries = [
        entry('hongguo', '9007199254740993'),
        entry('xifan', '9007199254740993'),
        entry('hongguo', '2'),
      ];
      const all = libraryProviderView(entries, 'all', name);
      expect(all.options).toEqual([
        { value: 'all', title: '全部来源' },
        { value: 'hongguo', title: '红果' },
        { value: 'xifan', title: '西饭' },
      ]);
      expect(all.entries.length).toBe(3);
      expect(all.filtered).toBe(false);
      expect(all.canClearAll).toBe(true);

      const xifan = libraryProviderView(entries, 'xifan', name);
      expect(xifan.value).toBe('xifan');
      expect(xifan.entries.map((item) => item.drama.provider_id)).toEqual(['xifan']);
      expect(xifan.entries[0].drama.series_id).toBe('9007199254740993');
      expect(xifan.filtered).toBe(true);
      expect(xifan.canClearAll).toBe(false);
    }));

  test('a removed source keeps a readable fallback and stale selections return to all', () => {
    const entries = [entry('hongguo', '1'), entry('retired', 'abc')];
    const view = libraryProviderView(entries, 'retired', name);
    expect(view.options.at(-1)?.title).toBe('未知来源 retired');
    expect(view.value).toBe('retired');
    expect(view.entries[0].drama.provider_id).toBe('retired');

    const stale = libraryProviderView(entries, 'missing', name);
    expect(stale.value).toBe('all');
    expect(stale.entries.length).toBe(2);
  });

  test('an empty library has no source choice and clear stays disabled by rows, not by filter', () => {
    const view = libraryProviderView([], 'xifan', name);
    expect(view.options).toEqual([]);
    expect(view.value).toBe('all');
    expect(view.entries).toEqual([]);
    expect(view.canClearAll).toBe(true);
  });
}
