import { describe, expect, it } from 'vitest';
import { ACTIVITIES } from '../data/activities';
import { ACTIVITY_IDS, available, baseScore, decide, freshMemory, needPull, novelty, type Situation } from './brain';
import { seeded } from './seeded';

const FULL_ROOM = { bowl: 'bowl-basic', bed: 'bed-basic', litter: 'litter-basic', window: 'window-basic' };
/** The starting room plus a scratching post and toys (they come from the shop). */
const EVERYTHING = { ...FULL_ROOM, tree: 'tree-post', toys: 'toys-basket' };

function sit(over: Partial<Situation> = {}, stats: Partial<Situation['stats']> = {}): Situation {
  return {
    stats: { satiety: 70, fun: 60, clean: 90, rest: 80, mood: 75, ...stats },
    asleep: false, lightsOn: true, bowl: 0, tod: 'day', sunny: true, slots: FULL_ROOM,
    sinceWake: Infinity, greetDue: false, sinceMeal: Infinity, sinceLitter: Infinity,
    ...over,
  };
}

/** Situations of every kind, for checking rules that must hold whatever happens. */
function randomSituation(rnd: () => number): Situation {
  const r = (a: number, b: number) => a + rnd() * (b - a);
  const slots: Record<string, string | null> = {};
  for (const k of Object.keys(EVERYTHING) as Array<keyof typeof EVERYTHING>) slots[k] = rnd() < 0.7 ? EVERYTHING[k] : null;
  return {
    stats: { satiety: r(0, 100), fun: r(0, 100), clean: r(0, 100), rest: r(0, 100), mood: r(0, 100) },
    asleep: rnd() < 0.15, lightsOn: rnd() < 0.7, bowl: rnd() < 0.5 ? 0 : r(0, 1),
    tod: (['day', 'eve', 'night'] as const)[Math.floor(rnd() * 3)], sunny: rnd() < 0.5, slots,
    sinceWake: rnd() < 0.3 ? r(0, 30_000) : Infinity, greetDue: rnd() < 0.1,
    sinceMeal: rnd() < 0.5 ? r(0, 30 * 60_000) : Infinity, sinceLitter: rnd() < 0.3 ? r(0, 120_000) : Infinity,
  };
}

describe('brain', () => {
  it('1000 decisions never pick an activity that is impossible right now', () => {
    const rnd = seeded(7);
    const mem = freshMemory();
    for (let i = 0; i < 1000; i++) {
      const s = randomSituation(rnd);
      const c = decide(s, mem, i * 5000, rnd);
      if (s.asleep) { expect(c).toBeNull(); continue; }
      expect(c).not.toBeNull();
      expect(available(c!.id, s)).toBe(true);
      expect(c!.scores.every((x) => available(x.id, s))).toBe(true);
      if (c!.id !== mem.current) { if (mem.current) mem.endedAt[mem.current] = i * 5000; mem.current = c!.id; mem.startedAt = i * 5000; }
    }
  });

  it('a hungry cat with food in the bowl eats', () => {
    const rnd = seeded(1);
    for (let i = 0; i < 50; i++) expect(decide(sit({ bowl: 0.8 }, { satiety: 20 }), freshMemory(), 0, rnd)!.id).toBe('eat');
  });

  it('no eating from an empty bowl, nor without a bowl', () => {
    expect(available('eat', sit({ bowl: 0 }, { satiety: 20 }))).toBe(false);
    expect(available('eat', sit({ bowl: 1, slots: { bed: 'bed-basic' } }, { satiety: 20 }))).toBe(false);
  });

  it('at night with the lights off it goes to sleep, and does not wander', () => {
    const rnd = seeded(2);
    const dark = sit({ tod: 'night', lightsOn: false, sunny: false }, { rest: 95 });
    expect(available('wander', dark)).toBe(false);
    for (let i = 0; i < 50; i++) expect(decide(dark, freshMemory(), 0, rnd)!.id).toBe('sleep');
  });

  it('an exhausted cat goes to bed even by day', () => {
    expect(decide(sit({}, { rest: 16 }), freshMemory(), 0, seeded(3))!.id).toBe('sleep');
  });

  it('greets the player who came back', () => {
    expect(decide(sit({ greetDue: true }), freshMemory(), 0, seeded(4))!.id).toBe('greet');
    expect(available('greet', sit())).toBe(false);
  });

  it('stretches only right after waking up', () => {
    expect(available('stretch', sit({ sinceWake: 5000 }))).toBe(true);
    expect(available('stretch', sit())).toBe(false);
    expect(decide(sit({ sinceWake: 1000 }), freshMemory(), 0, seeded(5))!.id).toBe('stretch');
  });

  it('naps in the sun only by day, with the sun out and a window', () => {
    expect(available('sunnap', sit())).toBe(true);
    expect(available('sunnap', sit({ sunny: false }))).toBe(false);
    expect(available('sunnap', sit({ slots: { bed: 'bed-basic' } }))).toBe(false);
    expect(baseScore('sunnap', sit({ tod: 'eve' }), freshMemory(), 0)).toBe(0);
  });

  it('a need pulls from 0.2 when full to 3 when empty', () => {
    const def = ACTIVITIES.wander;   // fun: full 80, empty 20
    expect(needPull(def, sit({}, { fun: 90 }).stats)).toBe(0.2);
    expect(needPull(def, sit({}, { fun: 50 }).stats)).toBeCloseTo(1.6);
    expect(needPull(def, sit({}, { fun: 5 }).stats)).toBe(3);
    expect(needPull(ACTIVITIES.sit, sit().stats)).toBe(1);
  });

  it('a finished activity comes back slowly; the current one sticks until its minimum time', () => {
    const mem = { current: 'sit' as const, startedAt: 0, endedAt: { wander: 0 } };
    expect(novelty('wander', mem, 0)).toBe(0);
    expect(novelty('wander', mem, 5000)).toBe(0.5);
    expect(novelty('wander', mem, 20_000)).toBe(1);
    const early = baseScore('sit', sit(), mem, 1000), late = baseScore('sit', sit(), mem, 5000);
    expect(early / late).toBeCloseTo(1.25);
  });

  it('a hungry cat at an empty bowl begs; with food in it, it eats', () => {
    const rnd = seeded(11);
    expect(decide(sit({ bowl: 0 }, { satiety: 15 }), freshMemory(), 0, rnd)!.id).toBe('beg');
    expect(available('beg', sit({ bowl: 0.5 }, { satiety: 15 }))).toBe(false);
    expect(available('beg', sit({ bowl: 0 }, { satiety: 50 }))).toBe(false);
  });

  it('the litter box comes a few minutes after a meal, not straight after and not long after', () => {
    expect(available('litter', sit({ sinceMeal: 30_000 }))).toBe(false);
    expect(available('litter', sit({ sinceMeal: 5 * 60_000 }))).toBe(true);
    expect(available('litter', sit({ sinceMeal: 40 * 60_000 }))).toBe(false);
    expect(decide(sit({ sinceMeal: 5 * 60_000 }), freshMemory(), 0, seeded(12))!.id).toBe('litter');
  });

  it('grooming pulls harder right after a meal or the litter box', () => {
    const mem = freshMemory();
    const plain = baseScore('groom', sit(), mem, 0);
    expect(baseScore('groom', sit({ sinceMeal: 30_000 }), mem, 0)).toBeCloseTo(plain * 3);
    expect(baseScore('groom', sit({ sinceLitter: 10_000 }), mem, 0)).toBeCloseTo(plain * 3);
  });

  it('the post and the toys are used only when they stand in the room', () => {
    expect(available('scratch', sit())).toBe(false);
    expect(available('solo-play', sit())).toBe(false);
    expect(available('scratch', sit({ slots: EVERYTHING }))).toBe(true);
    expect(available('solo-play', sit({ slots: EVERYTHING }))).toBe(true);
    expect(decide(sit({ slots: EVERYTHING }, { fun: 10 }), freshMemory(), 0, seeded(13))!.id).toMatch(/scratch|solo-play/);
  });

  it('zoomies come in the evening to a cat full of energy, never in the dark or when tired', () => {
    const evening = sit({ tod: 'eve', sunny: false }, { fun: 95 });
    expect(baseScore('zoomies', evening, freshMemory(), 0)).toBeGreaterThan(baseScore('zoomies', sit({}, { fun: 95 }), freshMemory(), 0));
    expect(baseScore('zoomies', evening, freshMemory(), 0)).toBeGreaterThan(baseScore('zoomies', sit({ tod: 'eve' }, { fun: 40 }), freshMemory(), 0));
    expect(available('zoomies', sit({ lightsOn: false }))).toBe(false);
    expect(available('zoomies', sit({}, { rest: 30 }))).toBe(false);
  });

  it('every activity is in the table and named in the list', () => {
    expect(ACTIVITY_IDS.sort()).toEqual(['beg', 'belly', 'come', 'eat', 'greet', 'groom', 'litter', 'loaf', 'sit', 'sleep', 'solo-play', 'scratch', 'stretch', 'sunnap', 'wander', 'window', 'zoomies'].sort());
  });

  it('it never comes by itself: only when called', () => {
    const rnd = seeded(21);
    for (let i = 0; i < 200; i++) expect(available('come', randomSituation(rnd))).toBe(false);
  });
});

describe('resting poses', () => {
  const base = (over: Partial<Situation>): Situation => ({
    stats: { satiety: 80, fun: 80, clean: 80, rest: 80, mood: 80 }, asleep: false, lightsOn: true, bowl: 1, tod: 'day',
    sunny: false, slots: {}, sinceWake: Infinity, greetDue: false, sinceMeal: Infinity, sinceLitter: Infinity, ...over,
  });

  it('rolls over belly up only for a player it trusts, in a good mood', () => {
    expect(available('belly', base({ trust: 80 }))).toBe(true);
    expect(available('belly', base({ trust: 20 }))).toBe(false);
    expect(available('belly', base({}))).toBe(false);
    expect(available('belly', base({ trust: 80, stats: { satiety: 80, fun: 80, clean: 80, rest: 80, mood: 30 } }))).toBe(false);
  });

  it('a tired cat does not loaf about: it goes to bed', () => {
    expect(available('loaf', base({}))).toBe(true);
    expect(available('loaf', base({ stats: { satiety: 80, fun: 80, clean: 80, rest: 20, mood: 80 } }))).toBe(false);
  });
});
