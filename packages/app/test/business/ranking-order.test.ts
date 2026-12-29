import { expect, test } from 'nsh/test';
import type { RankItem } from '../../../core-client/src/index';
import { rankingRows } from '../../src/rankings';

export function registerRankingOrderTests() {
  const item = (id: string, rank?: number): RankItem => ({
    rank,
    entry: { kind: 'drama', drama: { series_id: id, title: id, cover: '', intro: '' } },
  });

  test('ranking order preserves source gaps and leaves missing ranks unknown', () => {
    const rows = rankingRows([item('a', 2), item('b', 7), item('c'), item('d', 0)]);
    expect(rows.map((row) => row.rank)).toEqual([2, 7, undefined, undefined]);
    expect(rows.filter((row) => row.rank !== undefined && row.rank <= 3).length).toBe(1);
    expect(rows.filter((row) => row.rank === undefined || row.rank > 3).length).toBe(3);
  });

  test('ranking order numbers only boards without any valid source rank', () => {
    expect(rankingRows([item('a'), item('b'), item('c')]).map((row) => row.rank))
      .toEqual([1, 2, 3]);
    expect(rankingRows([])).toEqual([]);
  });
}
