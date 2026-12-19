import { fontScale, platform, safeArea, windowSize } from 'nsh';
import { space } from '../../../ui/src/index';
import { type TvCollectionKind, tvGridColumns } from './tv-layout-metrics';

/** Width is the laid-out region, never the television panel's pixel resolution. */
export function tvColumns(
  kind: TvCollectionKind,
  width = windowSize().width - tvInsets().left - tvInsets().right,
) {
  return tvGridColumns(kind, width, fontScale());
}

/** Insets are applied once at the TV root; a focused outline has its own clearance. */
export function tvInsets(overscan = false, system = safeArea()) {
  const x = overscan ? 48 : 36;
  const y = overscan ? 27 : 24;
  const horizontalClearance = 6 + (platform.os === 'web' ? space('xs') : 0);
  return {
    top: Math.max(system.top, y) + 6,
    right: Math.max(system.right, x) + horizontalClearance,
    bottom: Math.max(system.bottom, y) + 6,
    left: Math.max(system.left, x) + horizontalClearance,
  };
}
