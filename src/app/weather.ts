// The weather outside the window. Not random per visit: everyone sees the same weather
// at the same hour, and it only changes every three hours.

import type { Weather } from '../room';

/** forced: the `?weather=` override ('rain' / 'clear'), if any. */
export function weather(forced: string | null, now = Date.now()): Weather {
  if (forced === 'rain' || forced === 'clear') return forced;
  const block = Math.floor(now / (3 * 3_600_000));
  return ((block * 2654435761) >>> 0) % 100 < 26 ? 'rain' : 'clear';
}
