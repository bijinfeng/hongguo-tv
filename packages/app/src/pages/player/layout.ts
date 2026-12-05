import { windowSize } from 'nsh';
import { controlMetrics, space, textSize } from '@hongguo/ui';

/** Use the content width, which excludes the sidebar when quiet watching is off. */
export const playerGutter = (width: number) => space(width < 900 ? 'md' : 'xl');
export const stackedPlayer = (width: number) => width < 820;
export const playerRailWidth = () => space('3xl') * 5 + space('md');

export const PLAYER_EPISODES_PER_PAGE = 24;
export const playerEpisodeCellWidth = () => controlMetrics().height + space('md');
export const playerEpisodeLabelWidth = () => Math.max(space('3xl'), textSize('title') * 2);

export function playerEpisodeColumns(width: number, stacked: boolean) {
  const gap = space('xs');
  const minimum = playerEpisodeCellWidth();
  return Math.max(1, Math.min(stacked ? 8 : 4, Math.floor((width + gap) / (minimum + gap))));
}

/** Space for the title bar, back action, transport, metadata and page insets. */
const CHROME = 308;
const MIN_PICTURE = 264;
const MAX_PICTURE = 660;
/** In full screen the picture leaves this much of the window to the transport band under it. */
const FULLSCREEN_CHROME = 96;

/** Picture height for the current window; the page composition owns this, not the stage. */
export function pictureHeight(width: number, compactEpisodes: boolean): number {
  const episodeRow = compactEpisodes ? controlMetrics().height + space('sm') : 0;
  const available = Math.min(MAX_PICTURE, windowSize().height - CHROME - episodeRow);
  return Math.max(MIN_PICTURE, Math.min(available, Math.round(width * 0.72)));
}

/** Picture height while the window is full screen: no back entry or action line above or below. */
export function fullScreenPictureHeight(): number {
  return Math.max(0, windowSize().height - FULLSCREEN_CHROME);
}
