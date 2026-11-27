// A few minutes of the cat's own life, with a stand-in body that walks in straight lines and
// a stand-in game, replayed in 100 ms steps.

import { describe, expect, it } from 'vitest';
import type { ActivityId } from '../data/activities';
import type { Care } from '../needs';
import type { Pt } from '../scene/nav';
import type { StatKey } from '../save/schema';
import { createLife, type ActLook, type Body, type Host, type World } from './activity';
import { seeded } from './seeded';

const STEP = 100;
const SPEED = 2;          // cat units per second, as in the game

function fakeBody(start: Pt = { x: 0, z: 0 }) {
  const b = {
    at: { ...start }, goal: { ...start }, look: null as ActLook | null, walked: 0, hurried: 0,
    get walking() { return Math.hypot(b.goal.x - b.at.x, b.goal.z - b.at.z) > 1e-6; },
    goTo(p: Pt, hurry = false) { b.goal = { ...p }; if (hurry) b.hurried++; },
    place(p: Pt) { b.at = { ...p }; b.goal = { ...p }; },
    act(l: ActLook | null) { b.look = l; },
    step(ms: number) {
      const dx = b.goal.x - b.at.x, dz = b.goal.z - b.at.z, d = Math.hypot(dx, dz), go = Math.min(d, SPEED * ms / 1000);
      if (d > 0) { b.at.x += dx / d * go; b.at.z += dz / d * go; b.walked += go; }
    },
  };
  return b satisfies Body & { step(ms: number): void };
}

function fakeHost(over: Partial<Care> = {}, stats: Partial<Care['stats']> = {}) {
  const care: Care = {
    lastTick: 0, stats: { satiety: 70, fun: 60, clean: 90, rest: 80, mood: 75, ...stats },
    trust: 30, asleep: false, lightsOn: true, bowl: 0, stock: {}, ...over,
  };
  const h = {
    s: { care, room: { slots: { bowl: 'bowl-basic', bed: 'bed-basic', litter: 'litter-basic', window: 'window-basic' } } },
    other: false, given: [] as Array<Partial<Record<StatKey, number>>>,
    get busy() { return care.asleep || h.other; },
    fallAsleep() { care.asleep = true; },
    eatFromBowl(ms: number) { const e = Math.min(care.bowl, ms / 3500); care.bowl -= e; care.stats.satiety += 40 * e; },
    give(g: Partial<Record<StatKey, number>>) { h.given.push(g); },
  };
  return h satisfies Host;
}

const world = (h: ReturnType<typeof fakeHost>, over: Partial<World> = {}): World => ({
  stats: h.s.care.stats, asleep: h.s.care.asleep, lightsOn: h.s.care.lightsOn, bowl: h.s.care.bowl,
  tod: 'day', sunny: true, slots: h.s.room.slots, eating: false, ...over,
});

/** Runs the life for `ms`; returns the activities in the order they were taken up. */
function live(life: ReturnType<typeof createLife>, h: ReturnType<typeof fakeHost>, b: ReturnType<typeof fakeBody>, ms: number, from = 0, over: Partial<World> = {}) {
  const seen: Array<{ id: ActivityId; at: number }> = [];
  let last: ActivityId | null = null;
  for (let t = from; t < from + ms; t += STEP) {
    life.update(t, world(h, over), h, b);
    b.step(STEP);
    const id = life.state().id;
    if (id && id !== last) seen.push({ id, at: t });
    last = id ?? last;
  }
  return seen;
}

describe('the cat on its own', () => {
  it('in five untouched minutes by day it goes through at least six activities and never gets stuck', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const life = createLife(seeded(seed)), h = fakeHost(), b = fakeBody();
      const seen = live(life, h, b, 5 * 60_000);
      const kinds = new Set(seen.map((s) => s.id));
      expect(kinds.size, `seed ${seed}: ${seen.map((s) => s.id).join(' ')}`).toBeGreaterThanOrEqual(6);
      // never stuck: something new is taken up at least every 100 s (the longest activity is a 90 s nap)
      const gaps = seen.map((s, i) => (i ? s.at - seen[i - 1].at : s.at));
      expect(Math.max(...gaps, 5 * 60_000 - seen[seen.length - 1].at)).toBeLessThan(100_000);
    }
  });

  it('every target is on the floor and clear of the furniture', () => {
    const life = createLife(seeded(9)), h = fakeHost(), b = fakeBody();
    for (let t = 0; t < 10 * 60_000; t += STEP) {
      life.update(t, world(h), h, b); b.step(STEP);
      const p = life.state().target;
      if (!p) continue;
      expect(p.x).toBeGreaterThanOrEqual(-2.5); expect(p.x).toBeLessThanOrEqual(2.5);
      expect(p.z).toBeGreaterThanOrEqual(-4.7); expect(p.z).toBeLessThanOrEqual(0.9);
    }
  });

  it('a hungry cat walks to the bowl with food in it, eats it up and gets fuller', () => {
    const life = createLife(seeded(2)), h = fakeHost({ bowl: 1 }, { satiety: 20 }), b = fakeBody();
    const seen = live(life, h, b, 15_000);
    expect(seen[0].id).toBe('eat');
    expect(h.s.care.bowl).toBeLessThanOrEqual(0.05);
    expect(h.s.care.stats.satiety).toBeGreaterThan(55);
  });

  it('a tired cat goes to its bed and falls asleep there', () => {
    const life = createLife(seeded(3)), h = fakeHost({}, { rest: 16 }), b = fakeBody();
    live(life, h, b, 10_000);
    expect(h.s.care.asleep).toBe(true);
    expect(Math.hypot(b.at.x - 1.65, b.at.z + 3.4)).toBeLessThan(0.01);
  });

  it('when the game takes over, the activity stops at once and the body is handed back', () => {
    const life = createLife(seeded(4)), h = fakeHost(), b = fakeBody();
    live(life, h, b, 3000);
    expect(life.state().id).not.toBeNull();
    h.other = true;                       // the player strokes the cat
    life.update(3000, world(h), h, b);
    expect(life.state().id).toBeNull();
    expect(b.look).toBeNull();
    h.other = false;                      // and stops: the brain picks something straight away
    life.update(3100, world(h), h, b);
    expect(life.state().id).not.toBeNull();
  });

  it('after waking up it stretches', () => {
    const life = createLife(seeded(5)), h = fakeHost({ asleep: true }), b = fakeBody();
    live(life, h, b, 1000);
    h.s.care.asleep = false;
    const seen = live(life, h, b, 2000, 1000);
    expect(seen[0].id).toBe('stretch');
  });

  it('back after a long absence, it walks up from the back of the room to greet the player', () => {
    const life = createLife(seeded(6)), h = fakeHost(), b = fakeBody();
    life.begin(world(h), 5, 0, b, h);
    expect(b.at.z).toBeLessThan(-3);
    const seen = live(life, h, b, 4000);
    expect(seen[0].id).toBe('greet');
    expect(b.at.z).toBeGreaterThan(0.4);
    live(life, h, b, 4000, 4000);
    expect(h.given).toContainEqual({ mood: 3 });
  });

  it('back hungry to an empty bowl, it sits by it and begs', () => {
    const life = createLife(seeded(7)), h = fakeHost({}, { satiety: 10 }), b = fakeBody();
    life.begin(world(h), 5, 0, b, h);
    expect(Math.hypot(b.at.x + 0.73, b.at.z + 0.42)).toBeLessThan(0.01);
    expect(life.state().id).toBe('beg');
  });

  it('a hungry cat walks to an empty bowl and begs there until it is fed', () => {
    const life = createLife(seeded(14)), h = fakeHost({}, { satiety: 15 }), b = fakeBody();
    live(life, h, b, 4000);
    expect(life.state().id).toBe('beg');
    expect(Math.hypot(b.at.x + 0.73, b.at.z + 0.42)).toBeLessThan(0.01);
    expect(b.look?.pose).toBe('beg');
    h.other = true;                       // fed: the game takes the cat to eat
    life.update(4000, world(h, { eating: true }), h, b);
    expect(life.state().id).toBeNull();
  });

  it('a few minutes after a meal it uses the litter box, and washes next to it', () => {
    // Washing is boosted after the box and after a meal, and the box comes a minute or two after the
    // meal: often the cat has just washed when it goes to the box, and grooming is then on its cooldown.
    // So: a wash just before or just after the box, in most lives.
    let washed = 0;
    for (let seed = 15; seed < 25; seed++) {
      const life = createLife(seeded(seed)), h = fakeHost({}, { satiety: 80 }), b = fakeBody();
      for (let t = 0; t < 3000; t += STEP) { h.other = true; life.update(t, world(h, { eating: true }), h, b); }
      h.other = false;
      const seen = live(life, h, b, 4 * 60_000, 3000).map((s) => s.id);
      const box = seen.indexOf('litter');
      expect(box, seen.join(' ')).toBeGreaterThanOrEqual(0);
      expect(h.given).toContainEqual({ clean: -5 });
      if ([...seen.slice(Math.max(0, box - 2), box), ...seen.slice(box + 1, box + 3)].includes('groom')) washed++;
    }
    expect(washed).toBeGreaterThanOrEqual(8);
  });

  it('zoomies are a run through several far corners', () => {
    const life = createLife(seeded(16)), h = fakeHost({}, { fun: 95 }), b = fakeBody();
    life.force('zoomies', 0, b, h);
    live(life, h, b, 12_000, 0, { tod: 'eve', sunny: false });
    expect(b.hurried).toBeGreaterThanOrEqual(3);
    expect(b.walked).toBeGreaterThan(6);
  });

  it('called with a tap on the floor, it walks there and sits facing the player', () => {
    const life = createLife(seeded(18)), h = fakeHost(), b = fakeBody();
    live(life, h, b, 2000);
    expect(life.come({ x: -1.5, z: -2 }, 2000, b, h)).toBe(true);
    live(life, h, b, 3000, 2000);
    expect(life.state().id).toBe('come');
    expect(Math.hypot(b.at.x + 1.5, b.at.z + 2)).toBeLessThan(0.01);
    expect(b.look).toMatchObject({ pose: 'sit', yaw: 0 });
  });

  it('a filled bowl makes a hungry cat drop what it is doing and go to eat', () => {
    const life = createLife(seeded(19)), h = fakeHost({}, { satiety: 40, rest: 60 }), b = fakeBody();
    life.force('sunnap', 0, b, h);
    live(life, h, b, 4000);
    expect(life.state().id).toBe('sunnap');
    h.s.care.bowl = 1;                    // the player fills the bowl…
    life.nudge();                         // …and the game tells the cat
    const seen = live(life, h, b, 1500, 4000).map((s) => s.id);
    expect(seen).toContain('eat');
  });

  it('with a post and toys in the room it scratches and plays, standing beside them', () => {
    const life = createLife(seeded(17)), h = fakeHost({}, { fun: 10 }), b = fakeBody();
    Object.assign(h.s.room.slots, { tree: 'tree-post', toys: 'toys-basket' });
    const seen = live(life, h, b, 60_000).map((s) => s.id);
    expect(seen.some((id) => id === 'scratch' || id === 'solo-play'), seen.join(' ')).toBe(true);
  });

  it('a stat turning critical cuts a long nap short for the activity that treats it', () => {
    const life = createLife(seeded(8)), h = fakeHost({ bowl: 1 }, { satiety: 70, rest: 60 }), b = fakeBody();
    life.force('sunnap', 0, b, h);
    live(life, h, b, 4000);
    expect(life.state().id).toBe('sunnap');
    h.s.care.stats.satiety = 12;          // starving now, and there is food
    const seen = live(life, h, b, 3000, 4000);
    expect(seen.map((s) => s.id)).toContain('eat');
  });
});
