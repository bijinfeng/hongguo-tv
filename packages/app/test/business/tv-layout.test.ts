import { expect, test } from 'nsh/test';
import { collectionTargetVisible } from '../../src/collection-visibility';
import { type TvCollectionKind, tvGridColumns } from '../../src/shell/tv-layout-metrics';

export function registerTvLayoutTests() {
  test('return focus accepts a viewport-filling large row while rejecting clipped ordinary rows', () => {
    expect(collectionTargetVisible(108, 100, 100, 300, 8)).toBe(true);
    expect(collectionTargetVisible(100, 100, 100, 300, 8)).toBe(false);
    expect(collectionTargetVisible(50, 500, 100, 300, 8)).toBe(true);
    expect(collectionTargetVisible(350, 500, 100, 300, 8)).toBe(false);
    expect(collectionTargetVisible(100, 0, 100, 300, 8)).toBe(false);
    expect(collectionTargetVisible(100, 100, 100, 0, 8)).toBe(false);
  });

  test('TV text thresholds reduce columns independently of output resolution', () => {
    const expected: Record<TvCollectionKind, readonly number[]> = {
      collection: [6, 5, 4],
      search: [4, 3, 2],
      ranking: [5, 4, 3],
      episodes: [10, 8, 6],
      continue: [3, 2, 2],
    };
    for (const kind of Object.keys(expected) as TvCollectionKind[]) {
      for (const [scale, tier] of [
        [1, 0],
        [1.249, 0],
        [1.25, 1],
        [1.3, 1],
        [1.749, 1],
        [1.75, 2],
        [2, 2],
      ]) {
        expect(tvGridColumns(kind, 876, scale)).toBe(expected[kind][tier]);
      }
    }
  });

  test('narrow regions reduce density without losing the final target', () => {
    expect(tvGridColumns('collection', 271, 1)).toBe(1);
    expect(tvGridColumns('collection', 272, 1)).toBe(2);
    expect(tvGridColumns('episodes', 360, 1)).toBe(6);
    expect(tvGridColumns('episodes', 360, 2)).toBe(6);
    expect(tvGridColumns('search', 575, 1)).toBe(4);
    expect(tvGridColumns('search', 575, 2)).toBe(2);
    expect(tvGridColumns('continue', -1, 1)).toBe(1);
    expect(tvGridColumns('collection', 0, 2)).toBe(1);
  });
}
