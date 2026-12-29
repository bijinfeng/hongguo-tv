import { windowSize } from 'nsh';
import { space } from '../../../ui/src/desktop';
import { contentGutter, DESKTOP_CONTENT_MAX, desktopSidebarWidth } from './ContentColumn';

/**
 * One poster grid geometry for every desktop content page: the home catalog, the browse results
 * and the release calendar all place the same card in the same column.
 */
const MIN_CARD = 144;
const MAX_COLUMNS = 8;

/** Column gap. */
export const posterGap = () => space('md');

/** The column's inset, from the one place that owns it. */
export function contentInset() {
  const available = windowSize().width - desktopSidebarWidth();
  return Math.max(contentGutter(), (available - DESKTOP_CONTENT_MAX) / 2);
}

/** The content column's inner width after the sidebar and the shared inset. */
export function contentGridWidth() {
  return Math.max(0, windowSize().width - desktopSidebarWidth() - contentInset() * 2);
}

/** Cards grow to fill their column instead of wrapping early into a narrower grid. The grid spans
 * the page's content column exactly, so its first card shares the left edge the heading and the
 * filter band above it already use. */
export function posterGrid() {
  const usable = Math.max(0, contentGridWidth());
  const gap = posterGap();
  const columns = Math.max(1, Math.min(MAX_COLUMNS, Math.floor((usable + gap) / (MIN_CARD + gap))));
  return {
    columns,
    cardWidth: Math.max(1, Math.floor((usable - (columns - 1) * gap) / columns)),
  };
}
