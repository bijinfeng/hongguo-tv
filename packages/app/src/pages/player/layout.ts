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
 * Side bars left when a picture narrower than the stage is centred by `object-fit: contain`.
 * Zero while the aspect is unknown or the picture already spans the stage's width.
 */
export function pictureSideBars(width: number, height: number, aspect: number | undefined) {
  if (!aspect || !(aspect > 0) || width <= 0 || height <= 0) return 0;
  return Math.max(0, (width - Math.min(width, height * aspect)) / 2);
}

/** The longest stretch of picture that dissolves into the stage's backdrop beside a side bar. */
const pictureEdgeFeather = 32;

/**
 * Feathered mask for a picture that leaves side bars: the picture fades into the stage's ambient
 * backdrop instead of meeting it at a vertical seam. `undefined` when it fills the width, so a
 * stage that matches the picture is never dimmed at its edges.
 */
export function pictureEdgeMask(
  width: number,
  height: number,
  aspect: number | undefined,
): string | undefined {
  const bars = pictureSideBars(width, height, aspect);
  if (bars < 1) return undefined;
  const fade = Math.min(bars, pictureEdgeFeather);
  const edge = (bars / width) * 100;
  const solid = Math.min(50, ((bars + fade) / width) * 100);
  const pct = (value: number) => `${value.toFixed(2)}%`;
  return `linear-gradient(to right, transparent ${pct(edge)}, black ${pct(solid)}, black ${
    pct(100 - solid)
  }, transparent ${pct(100 - edge)})`;
}

/**
 * Target-owned player presentation. The shared player keeps media and episode ownership; these
 * flags say which frame, controls and input policies the target entry wants.
 */
export interface PlayerViewLayout {
  phone?: boolean;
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
  episodesTarget: 'desktop' | 'tv' | 'mobile';
}
