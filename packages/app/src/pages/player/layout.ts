import { windowSize } from 'nsh';
import { controlMetrics, space, textSize } from '@hongguo/ui';

/** Use the content width, which excludes the sidebar when quiet watching is off. */
export const playerGutter = (width: number) => space(width < 900 ? 'md' : 'xl');
export const stackedPlayer = (width: number) => width < 820;
/** The series panel keeps the official player's reading width without crowding the portrait. */
export const playerRailWidth = () => space('3xl') * 7 + space('lg');

export const PLAYER_EPISODES_PER_PAGE = 30;
export const playerEpisodeCellWidth = () => controlMetrics().height + space('md');
export const playerEpisodeLabelWidth = () => Math.max(space('3xl'), textSize('title') * 2);

export function playerEpisodeColumns(width: number, stacked: boolean) {
  const gap = space('xs');
  const minimum = playerEpisodeCellWidth();
  return Math.max(1, Math.min(stacked ? 8 : 5, Math.floor((width + gap) / (minimum + gap))));
}

/**
 * The desktop theatre reads height-first, like the official player: the picture grows with the
 * window instead of being capped by the remaining column width. The chrome is the app title bar,
 * player heading and the breathing room below the stage.
 */
export function theatrePictureHeight(): number {
  const reserved = 160;
  return Math.max(360, Math.min(900, windowSize().height - reserved));
}

/** Without a side panel the stage spans the page, so its height follows the available width. */
export function stackedPictureHeight(width: number): number {
  const available = windowSize().height - 160;
  return Math.max(360, Math.min(660, available, Math.max(480, Math.round(width * 0.72))));
}

/** Full screen owns the whole window; the transport floats over the picture. */
export function fullScreenPictureHeight(): number {
  return Math.max(0, windowSize().height);
}
