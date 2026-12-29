import { controlMetrics, space, textSize } from '../../../../ui/src/index';

export const PLAYER_EPISODES_PER_PAGE = 30;
export const playerEpisodeCellWidth = () => controlMetrics().height + space('md');
export const playerEpisodeLabelWidth = () => Math.max(space('3xl'), textSize('title') * 2);

export function playerEpisodeColumns(width: number, stacked: boolean) {
  const gap = space('xs');
  const minimum = playerEpisodeCellWidth();
  return Math.max(1, Math.min(stacked ? 8 : 5, Math.floor((width + gap) / (minimum + gap))));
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
