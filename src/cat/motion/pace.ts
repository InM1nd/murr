// How fast the cat goes along its path, and in which gait (spec 10, stage C). A cat does not
// set off at full speed or stop dead: it speeds up, slows down to arrive, and its gait follows
// its speed — setting off for a run it walks a step, trots, then runs; braking, it drops back.
// The gaits' clips are made for one speed each (models/cat/moves.py) and played at the real
// speed, so the gait shown must not be far from its own speed, or the paws would slide.

export type Gait = 'walk' | 'sneak' | 'trot' | 'run';

/** Units per second each gait is made for (and the cat moves at, once up to speed). */
export const GAIT_SPEED: Record<Gait, number> = { walk: 1.6, sneak: 0.9, trot: 2.4, run: 3.4 };
/** Speeding up and slowing down (units / s²); the cat never crawls slower than MIN_SPEED to arrive. */
export const ACCEL = 5, DECEL = 4, MIN_SPEED = 0.35;
/** A gait is shown once the cat is going at least this share of its speed. */
const SHOWN_FROM = 0.72;

/** The gait to show at `speed` on the way to `wanted`: the fastest of walk → trot → run, up to `wanted`, the cat is fast enough for. */
export function gaitAt(wanted: Gait, speed: number): Gait {
  if (wanted === 'sneak' || wanted === 'walk') return wanted;
  const ladder: Gait[] = wanted === 'trot' ? ['walk', 'trot'] : ['walk', 'trot', 'run'];
  let shown: Gait = 'walk';
  for (const g of ladder) if (speed >= GAIT_SPEED[g] * SHOWN_FROM) shown = g;
  return shown;
}

/**
 * The speed after `dt` seconds: towards the wanted gait's speed, but slow enough to stop by
 * the end of the path (`ahead` units away) without braking harder than DECEL.
 */
export function paceAt(speed: number, wanted: Gait, ahead: number, dt: number): number {
  if (ahead <= 0) return 0;
  const stopIn = Math.sqrt(2 * DECEL * ahead);
  const goal = Math.max(MIN_SPEED, Math.min(GAIT_SPEED[wanted], stopIn));
  return goal > speed ? Math.min(goal, speed + ACCEL * dt) : Math.max(goal, speed - DECEL * dt);
}
