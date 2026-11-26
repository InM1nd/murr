// A damped spring: a value that follows its target with weight — it lags, overshoots a little
// and settles. Used for what should not follow the body rigidly: the head, ears and tail.

export interface Spring { x: number; v: number }

export const spring = (x = 0): Spring => ({ x, v: 0 });

/**
 * Move the spring towards `target` by dt seconds. freq: how quickly it follows (Hz);
 * damping: 1 settles without overshoot, lower bounces. Stable for any dt (semi-implicit).
 */
export function follow(s: Spring, target: number, dt: number, freq: number, damping: number): number {
  const w = 2 * Math.PI * freq;
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    s.v += (w * w * (target - s.x) - 2 * damping * w * s.v) * h;
    s.x += s.v * h;
  }
  return s.x;
}
