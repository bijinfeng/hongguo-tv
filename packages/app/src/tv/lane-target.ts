import { collectionTargetVisible } from '../collection-visibility';

import type { ListRef, ViewRef } from 'nsh';
import type { ListReaderTarget } from '../../../ui/src/index';

/** TV's bounded lane measures the focused card in its own axis and returns a card-level correction. */
export async function measureLaneTarget(
  card: ViewRef,
  list: ListRef,
  axis: 'x' | 'y',
): Promise<ListReaderTarget> {
  const [target, viewport, position] = await Promise.all([
    card.measure(),
    list.measure(),
    list.measureScrollPosition(),
  ]);
  if (!target || !viewport) return { visible: false };
  const dimension = axis === 'x' ? 'width' : 'height';
  const start = target.pagePosition[axis];
  const size = target.bounds.size[dimension];
  const viewportStart = viewport.pagePosition[axis];
  const viewportSize = viewport.bounds.size[dimension];
  if (collectionTargetVisible(start, size, viewportStart, viewportSize, 6)) {
    return { visible: true };
  }
  if (!position) return { visible: false };
  // Center the card, not its row: another slot may make that row taller than the card.
  return {
    visible: false,
    correction: {
      index: position.index,
      offset: position.offset + start - viewportStart - (viewportSize - size) / 2,
    },
  };
}
