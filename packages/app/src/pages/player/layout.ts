import { windowSize } from 'nsh';
import { controlMetrics, space, textSize } from '../../../../ui/src/index';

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

/**
 * Target-owned player presentation. The shared player keeps media and episode ownership; these
 * flags say which frame, controls and input policies the target entry wants.
 */
export interface PlayerViewLayout {
  /** The bounded TV stage; desktop keeps the window's page geometry. */
  bounded: boolean;
  /** The sidebar width the stage yields to, or zero when the target has no sidebar. */
  sidebarWidth: () => number;
  /** Desktop may hide chrome while watching quietly; TV always keeps its own frame. */
  quietWatching: boolean;
  /** Panels use the cinema surface regardless of the color scheme. */
  forceCinema: boolean;
  /** Desktop keeps the side episode rail when the stage is wide enough. */
  sideRail: boolean;
  hideDelay: number;
  /** Desktop seeks with left/right arrows when the controls are not engaged. */
  arrowSeek: boolean;
  /** TV previews seek with left/right while its controls are hidden. */
  previewKeys: boolean;
  /** BACK in a TV seek preview returns to the controls instead of leaving. */
  seekPreviewBack: boolean;
  /** BACK on TV controls hides them instead of leaving the player. */
  backHidesControls: boolean;
  showPoster: boolean;
  showPlay: boolean;
  /** Desktop media controls and the separate actions overlay. */
  transport: boolean;
  episodesTarget: 'desktop' | 'tv';
}
