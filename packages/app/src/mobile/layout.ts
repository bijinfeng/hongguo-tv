import { windowSize } from 'nsh';

/** A phone held sideways: wide and short enough for the rail layout instead of bottom chrome. */
export function isLandscapePhone(): boolean {
  const size = windowSize();
  return size.width > size.height && size.height < 560;
}
