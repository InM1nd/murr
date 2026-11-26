// Keeps the game from writing its save on every tap: spec 07 allows one write per 2 seconds,
// but nothing may be lost, so a save asked for inside the gap is remembered and written as
// soon as the gap is over, or at once when the game is put away. Time comes in as a parameter.

/** The shortest time between two writes of the local save, ms. */
export const SAVE_GAP = 2000;

export interface Throttle {
  /** Write now if the gap is over, otherwise remember that a write is owed. */
  request(now: number): void;
  /** Called often (every frame): pays an owed write once the gap is over. */
  poll(now: number): void;
  /** Write right away, gap or not: the game is being put away. */
  flush(now: number): void;
}

export function createThrottle(write: () => void, gap = SAVE_GAP): Throttle {
  let lastAt = -Infinity, owed = false;
  const run = (now: number) => { owed = false; lastAt = now; write(); };
  return {
    request(now) { if (now - lastAt >= gap) run(now); else owed = true; },
    poll(now) { if (owed && now - lastAt >= gap) run(now); },
    flush(now) { run(now); },
  };
}
