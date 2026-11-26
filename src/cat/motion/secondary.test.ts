import { describe, expect, it } from 'vitest';
import { delayFor } from './overlap';
import { createSecondary, type Turns } from './secondary';

const tails = ['tail1', 'tail2', 'tail3', 'tail4'];

function run(frames: number, yawAt: (k: number) => number, yawTarget: number, speed = 0) {
  const apply = createSecondary(() => 0.5);
  let last: Turns = {};
  const log: Turns[] = [];
  for (let k = 0; k < frames; k++) {
    last = {};
    apply(last, { dt: 1 / 60, yaw: yawAt(k), yawTarget, speed, tails, still: false });
    log.push(last);
  }
  return log;
}

describe('follow-through', () => {
  it('before the body turns, the head is already turning that way', () => {
    const log = run(30, () => 0, 1.0);                  // the body has not moved yet, the target is to its left
    expect(log[29].neck[1]).toBeGreaterThan(0.15);
    expect(log[29].head[1]).toBeGreaterThan(0.08);
  });

  it('the tail lags behind a turn and swings back past the middle when the turn stops', () => {
    const log = run(120, (k) => Math.min(k, 30) * 0.04, 1.2);   // turns for half a second, then stops
    const tip = log.map((t) => t.tail4[1]);
    const during = tip[28], later = Math.max(...tip.slice(40));
    expect(during).toBeLessThan(0);                     // dragging behind the turn
    expect(later).toBeGreaterThan(0);                   // and swinging past once the body stops
  });

  it('lying still, all of this is much smaller', () => {
    const apply = createSecondary(() => 0.5);
    let o: Turns = {};
    for (let k = 0; k < 30; k++) { o = {}; apply(o, { dt: 1 / 60, yaw: 0, yawTarget: 1, speed: 0, tails, still: true }); }
    expect(Math.abs(o.neck[1])).toBeLessThan(0.1);      // standing, it is above 0.15 (first test)
  });
});

describe('overlap', () => {
  it('the body leads, then the chest, the head, the ears and the tail tip', () => {
    expect(delayFor('root')).toBe(0);
    expect(delayFor('chest')).toBeGreaterThan(delayFor('hips'));
    expect(delayFor('head')).toBeGreaterThan(delayFor('neck'));
    expect(delayFor('earL')).toBeGreaterThan(delayFor('head'));
    expect(delayFor('tail8')).toBeGreaterThan(delayFor('tail1'));
  });
});
