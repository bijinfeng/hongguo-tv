import { windowSize } from 'nsh';
import { space } from '../../../ui/src/index';

/** Use the content width, which excludes the sidebar when quiet watching is off. */
export const playerGutter = (width: number) => space(width < 900 ? 'md' : 'xl');
export const stackedPlayer = (width: number) => width < 820;
export const playerRailWidth = () => space('3xl') * 7 + space('lg');

/** Window-height theatre leaves room for the title bar, heading and page breathing room. */
export function theatrePictureHeight(): number {
  return Math.max(360, Math.min(900, windowSize().height - 160));
}

/** Without a side panel the stage spans the page and follows its available width. */
export function stackedPictureHeight(width: number): number {
  const available = windowSize().height - 160;
  return Math.max(360, Math.min(660, available, Math.max(480, Math.round(width * 0.72))));
}

export function fullScreenPictureHeight(): number {
  return Math.max(0, windowSize().height);
}
