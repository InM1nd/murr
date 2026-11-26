// The needs simulation over a typical hour, a night and an absence. The expected numbers are
// written out here, not taken from src/data/care.ts: a change of a rate there must show up
// as a failing test, so that balance never moves by accident.

import { describe, expect, it } from 'vitest';
import { GIFTS } from './data/gifts';
import { HOUR, giftWhileAway, simulateAway, tickNeeds, type Care } from './needs';

const MIN = 60_000;

function care(over: Partial<Care> = {}, stats: Partial<Care['stats']> = {}): Care {
  return {
    lastTick: 0,
    stats: { satiety: 70, fun: 60, clean: 90, rest: 80, mood: 75, ...stats },
    trust: 20, asleep: false, lightsOn: true, bowl: 0, stock: {},
    ...over,
  };
}

/** Rounded to 0.01 so that float noise does not matter, but any change of a rate does. */
function view(c: Care) {
  const r = (v: number) => Math.round(v * 100) / 100;
  const s = c.stats;
  return { satiety: r(s.satiety), fun: r(s.fun), clean: r(s.clean), rest: r(s.rest), mood: r(s.mood), trust: r(c.trust), asleep: c.asleep, lightsOn: c.lightsOn };
}

function run(c: Care, ms: number, step = MIN) {
  for (let t = 0; t < ms; t += step) tickNeeds(c, Math.min(step, ms - t));
}

describe('an hour awake', () => {
  it('needs fall at their hourly rates, mood follows them, good care builds trust', () => {
    const c = care();
    run(c, HOUR);
    expect(view(c)).toEqual({
      satiety: 64, fun: 53, clean: 86.5, rest: 75,
      mood: 69.63,          // the average of the four needs: (64 + 53 + 86.5 + 75) / 4
      trust: 20.4, asleep: false, lightsOn: true,
    });
  });

  it('gives the same result in one step as in sixty', () => {
    const a = care(), b = care();
    tickNeeds(a, HOUR);
    run(b, HOUR);
    expect(view(a)).toEqual(view(b));
  });

  it('a neglected cat loses trust', () => {
    const c = care({ trust: 50 }, { satiety: 10, fun: 10, clean: 20, rest: 40, mood: 20 });
    run(c, HOUR);
    expect(view(c).trust).toBe(48.5);
  });
});

describe('a night', () => {
  it('lights off: sleeps until rest is full, wakes, and dozes off again once it drops', () => {
    const c = care({ asleep: true, lightsOn: false, trust: 40 }, { satiety: 80, fun: 80, clean: 80, rest: 20, mood: 70 });
    run(c, 3 * HOUR, 5 * MIN);
    expect(view(c)).toMatchObject({ satiety: 71, fun: 77, clean: 75.5, rest: 92, asleep: true });
    run(c, 30 * MIN, 5 * MIN);      // full rest after 3 h 20 min, then ten minutes awake
    expect(view(c)).toMatchObject({ rest: 99.17, asleep: false, lightsOn: false });
    run(c, 2 * HOUR, 5 * MIN);      // below 90 in the dark: asleep again
    expect(view(c).asleep).toBe(true);
  });

  it('exhausted, it falls asleep even with the lights on', () => {
    const c = care({}, { rest: 18.5 });
    run(c, 10 * MIN);
    expect(c.asleep).toBe(true);
  });
});

describe('three days away', () => {
  it('is simulated as at most three days, the cat sleeps and wakes into the light', () => {
    const c = care({ lightsOn: false });
    const away = simulateAway(c, 5 * 24 * HOUR);
    expect(away.hours).toBe(72);
    expect(away.noticed).toBe(true);
    expect(away.missed).toEqual(['satiety', 'fun', 'clean', 'rest', 'mood']);
    // Away it cycles: 13 h awake (rest 100 → 35), about 2.7 h asleep. Four cycles and 8 h into
    // the fifth leave rest at 60; mood sits at the average of the needs, (0 + 0 + 0 + 60) / 4.
    expect(view(c)).toEqual({ satiety: 0, fun: 0, clean: 0, rest: 60, mood: 15, trust: 0, asleep: false, lightsOn: true });
  });

  it('food left in the bowl is eaten while the player is away, once the cat is hungry', () => {
    const c = care({ bowl: 1 }, { satiety: 70 });
    simulateAway(c, 3 * HOUR);
    expect(c.bowl).toBe(0);
    // it ate when satiety fell below 60 (after about 1 h 40 min), so it is well above where it would be without
    const without = care({}, { satiety: 70 });
    simulateAway(without, 3 * HOUR);
    expect(c.stats.satiety - without.stats.satiety).toBeCloseTo(40, 0);
  });

  it('a short absence is not noticed', () => {
    const c = care();
    const away = simulateAway(c, 9 * MIN);
    expect(away.noticed).toBe(false);
    expect(away.missed).toEqual([]);
  });

  it('two hours away: the cat dozes off sooner than with the player there', () => {
    const c = care({}, { rest: 40 });
    simulateAway(c, 2 * HOUR);
    expect(c.asleep).toBe(true);
  });
});

describe('gifts while away', () => {
  const gifts = (found: string[] = [], pending: string | null = null) => ({ found, pending });
  const seq = (...xs: number[]) => () => xs.shift() ?? 0;

  it('a trusting cat brings one it has not brought before', () => {
    const found = GIFTS.slice(0, 10).map((g) => g.id);
    expect(giftWhileAway(3, 40, gifts(found), GIFTS, seq(0.1, 0.99))).toBe(GIFTS[11].id);
  });

  it('nothing: too short, too little trust, unlucky, or a gift already waits', () => {
    expect(giftWhileAway(1.5, 40, gifts(), GIFTS, seq(0, 0))).toBeNull();
    expect(giftWhileAway(3, 20, gifts(), GIFTS, seq(0, 0))).toBeNull();
    expect(giftWhileAway(3, 40, gifts(), GIFTS, seq(0.7, 0))).toBeNull();
    expect(giftWhileAway(3, 40, gifts([], 'sock'), GIFTS, seq(0, 0))).toBeNull();
  });

  it('once all are found, any can come again', () => {
    expect(giftWhileAway(3, 40, gifts(GIFTS.map((g) => g.id)), GIFTS, seq(0, 0))).toBe(GIFTS[0].id);
  });
});
