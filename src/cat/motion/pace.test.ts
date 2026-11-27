import { describe, expect, it } from 'vitest';
import { GAIT_SPEED, gaitAt, MIN_SPEED, paceAt } from './pace';

describe('pace', () => {
  it('speeds up from a standstill instead of setting off at full speed', () => {
    let v = 0;
    v = paceAt(v, 'walk', 5, 0.1);
    expect(v).toBeGreaterThan(0);
    expect(v).toBeLessThan(GAIT_SPEED.walk);
    for (let i = 0; i < 20; i++) v = paceAt(v, 'walk', 5, 0.1);
    expect(v).toBeCloseTo(GAIT_SPEED.walk);
  });

  it('slows down to arrive, but never crawls', () => {
    expect(paceAt(GAIT_SPEED.run, 'run', 0.2, 0.016)).toBeLessThan(GAIT_SPEED.run);
    let v = GAIT_SPEED.walk, left = 3;
    for (let i = 0; i < 400 && left > 0; i++) { v = paceAt(v, 'walk', left, 0.016); left -= v * 0.016; }
    expect(v).toBeLessThan(1);
    expect(v).toBeGreaterThanOrEqual(MIN_SPEED);
    expect(paceAt(2, 'walk', 0, 0.016)).toBe(0);
  });

  it('sets off for a run walking, then trotting, then running; braking it drops back', () => {
    expect(gaitAt('run', 0.5)).toBe('walk');
    expect(gaitAt('run', 2.2)).toBe('trot');
    expect(gaitAt('run', 3.3)).toBe('run');
    expect(gaitAt('trot', 3.3)).toBe('trot');
    expect(gaitAt('sneak', 0.2)).toBe('sneak');
    expect(gaitAt('walk', 3)).toBe('walk');
  });
});
