import { collectionTargetVisible } from '../../collection-visibility';

import type { ListRef, ViewRef } from 'nsh';
import type { CollectionTarget } from './model';

/** A bounded lane can measure visibility in its own viewport, unlike a parent-viewport grid.
 * Read together, then let the collection check ownership before it scrolls or focuses. */
export async function measureLaneTarget(
  card: ViewRef,
  list: ListRef,
  axis: 'x' | 'y',
): Promise<CollectionTarget> {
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
