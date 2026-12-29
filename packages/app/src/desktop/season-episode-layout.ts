import { controlMetrics, space } from '../../../ui/src/index';

/** Desktop rails use compact, equally sized cells; TV owns its own column policy. */
export const playerEpisodeCellWidth = () => controlMetrics().height + space('md');

export function playerEpisodeColumns(width: number, stacked: boolean) {
  const gap = space('xs');
  const minimum = playerEpisodeCellWidth();
  return Math.max(1, Math.min(stacked ? 8 : 5, Math.floor((width + gap) / (minimum + gap))));
}
