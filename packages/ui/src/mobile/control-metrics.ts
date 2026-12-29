import { fontScale, type ViewStyle } from 'nsh';
import { border, controlMetrics, type ControlSize } from '../foundation';

/** Mobile actions keep a touch-sized root even in the desktop-hosted Web harness. */
export function mobileActionStyle(size: ControlSize = 'md'): ViewStyle {
  const metrics = controlMetrics(size, 'touch');
  return {
    minHeight: 44,
    minWidth: 44,
    height: Math.max(
      44,
      metrics.height,
      metrics.lineHeight * fontScale() + metrics.paddingVertical * 2 + border * 2,
    ),
  };
}
