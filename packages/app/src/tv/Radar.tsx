import { Radar as SharedRadar } from '../pages/Radar';

import type { RadarProps } from '../pages/Radar';

/** TV radar composition owns row focus and the reduced column set. */
export function Radar(props: RadarProps) {
  return <SharedRadar {...props} target="tv" />;
}
