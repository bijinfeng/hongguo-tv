import { Radar as SharedRadar } from '../pages/Radar';

import type { RadarProps } from '../pages/Radar';

/** Desktop radar composition owns the wide table and cell navigation. */
export function Radar(props: RadarProps) {
  return <SharedRadar {...props} target="desktop" />;
}
