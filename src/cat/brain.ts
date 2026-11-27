// The cat's brain: which activity to take up next. Each available activity gets a score,
//   base × need × time of day × novelty × chance,
// and the highest one wins (spec 02, "Как мозг выбирает"). A pure function of the situation,
// the cat's short memory, the time and a source of random numbers, so it is tested without
// any graphics. The numbers are in src/data/activities.ts.

import { ACTIVITIES, BRAIN, type ActivityDef, type ActivityId, type DayPart } from '../data/activities';
import type { StatKey } from '../save/schema';

export const ACTIVITY_IDS = Object.keys(ACTIVITIES) as ActivityId[];

/** What the brain knows about the world when it decides. */
export interface Situation {
  stats: Readonly<Record<StatKey, number>>;
  asleep: boolean;
  lightsOn: boolean;
  /** 0..1 food in the bowl. */
  bowl: number;
  tod: DayPart;
  /** The sun throws a patch of light on the floor (day, no rain). */
  sunny: boolean;
  /** What stands in each slot (from the save); empty slots have nothing to offer. */
  slots: Readonly<Record<string, string | null | undefined>>;
  /** ms since the cat last woke up (from sleep or a sunnap); Infinity if it has not. */
  sinceWake: number;
  /** The player is back after a long absence and has not been greeted yet. */
  greetDue: boolean;
  /** ms since the cat last ate (a feed or its own visit to the bowl); Infinity if not lately. */
  sinceMeal: number;
  /** ms since it last used the litter box; Infinity if not lately. */
  sinceLitter: number;
  /** How much it trusts the player (0..100); unknown counts as none. */
  trust?: number;
}

/** What the brain remembers between decisions. */
export interface Memory {
  current: ActivityId | null;
  startedAt: number;
  /** When each activity last ended: just-finished ones are not wanted again at once. */
  endedAt: Partial<Record<ActivityId, number>>;
}

export const freshMemory = (): Memory => ({ current: null, startedAt: 0, endedAt: {} });

/** Can the cat do this at all right now? */
export function available(id: ActivityId, s: Situation): boolean {
  if (s.asleep) return false;
  switch (id) {
    case 'greet': return s.greetDue;
    case 'sit': return true;
    case 'wander': return s.lightsOn;
    case 'stretch': return s.sinceWake < BRAIN.stretchAfterWakeMs;
    case 'sunnap': return s.sunny && !!s.slots.window && s.stats.rest >= BRAIN.sunnapMinRest;
    case 'eat': return !!s.slots.bowl && s.bowl > BRAIN.bowlEmpty && s.stats.satiety < ACTIVITIES.eat.need!.full;
    case 'sleep': return !!s.slots.bed;
    case 'groom': return true;
    case 'window': return !!s.slots.window;
    case 'scratch': return !!s.slots.tree;
    case 'solo-play': return !!s.slots.toys && s.lightsOn && s.stats.rest >= BRAIN.playMinRest;
    case 'beg': return !!s.slots.bowl && s.bowl <= BRAIN.bowlEmpty && s.stats.satiety < ACTIVITIES.beg.need!.full;
    case 'litter': return !!s.slots.litter && s.sinceMeal >= BRAIN.litterAfterMeal[0] && s.sinceMeal <= BRAIN.litterAfterMeal[1];
    case 'zoomies': return s.lightsOn && s.stats.rest >= BRAIN.zoomiesMinRest;
    case 'come': return false;            // only when called (activity.ts, come)
    case 'loaf': return s.stats.rest >= BRAIN.loafMinRest;
    case 'belly': return s.lightsOn && (s.trust ?? 0) >= BRAIN.bellyTrust && s.stats.mood >= BRAIN.bellyMood;
  }
}

/** The pull of the activity's need: from BRAIN.need.min when the stat is full to .max when it is empty. */
export function needPull(def: ActivityDef, stats: Readonly<Record<StatKey, number>>): number {
  if (!def.need) return 1;
  const { stat, full, empty } = def.need;
  const lack = Math.max(0, Math.min(1, (full - stats[stat]) / (full - empty)));
  return BRAIN.need.min + (BRAIN.need.max - BRAIN.need.min) * lack;
}

/** 0 right after the activity ended, back to 1 over its cooldown; the current one is always 1. */
export function novelty(id: ActivityId, mem: Memory, now: number): number {
  const ended = mem.endedAt[id];
  const cool = ACTIVITIES[id].cooldownMs;
  if (id === mem.current || ended === undefined || cool <= 0) return 1;
  return Math.max(0, Math.min(1, (now - ended) / cool));
}

/** The score without the random factor. */
export function baseScore(id: ActivityId, s: Situation, mem: Memory, now: number): number {
  const def = ACTIVITIES[id];
  let v = def.base * needPull(def, s.stats) * def.tod[s.tod] * novelty(id, mem, now);
  if (id === mem.current && now - mem.startedAt < def.ms[0]) v *= BRAIN.sticky;
  if (id === 'sleep' && !s.lightsOn) v *= BRAIN.darkSleep;
  if (id === 'groom' && (s.sinceMeal < BRAIN.groomAfter.mealMs || s.sinceLitter < BRAIN.groomAfter.litterMs)) v *= BRAIN.groomAfter.boost;
  return v;
}

export interface Choice {
  id: ActivityId;
  /** Every available activity with its score, best first (for the debug read-out). */
  scores: Array<{ id: ActivityId; score: number }>;
}

/** The best activity now, or null if there is nothing to choose (the cat is asleep). `rnd` gives [0, 1). */
export function decide(s: Situation, mem: Memory, now: number, rnd: () => number): Choice | null {
  const [lo, hi] = BRAIN.chance;
  const scores = ACTIVITY_IDS
    .filter((id) => available(id, s))
    .map((id) => ({ id, score: baseScore(id, s, mem, now) * (lo + (hi - lo) * rnd()) }))
    .sort((a, b) => b.score - a.score);
  return scores.length ? { id: scores[0].id, scores } : null;
}
