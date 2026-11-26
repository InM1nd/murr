// What the cat does on its own: the activities its brain chooses from (src/cat/brain.ts) and
// the numbers behind the choice. Spec: docs/specs/02-cat-behaviour.md. Durations are ms,
// stats are points on 0..100; "gives" is added once, when the activity has run its course.

import type { StatKey } from '../save/schema';

export type ActivityId = 'sit' | 'wander' | 'stretch' | 'sunnap' | 'eat' | 'sleep' | 'greet';
export type DayPart = 'day' | 'eve' | 'night';

export interface ActivityDef {
  /** How much the cat likes doing it, before anything else is counted. */
  base: number;
  /**
   * The stat whose lack pulls the cat towards it: the pull is NEED.min at `full` and above,
   * NEED.max at `empty` and below, in a straight line between. Without one, the pull is 1.
   */
  need?: { stat: StatKey; full: number; empty: number };
  /** Multiplier by part of the day. */
  tod: Record<DayPart, number>;
  /** How long it lasts: a random time in this range. The lower end is also the minimum time. */
  ms: [number, number];
  /** After it ends, it is not wanted again at once: its pull comes back from 0 over this time. */
  cooldownMs: number;
  gives?: Partial<Record<StatKey, number>>;
}

const ALWAYS = { day: 1, eve: 1, night: 1 };

export const ACTIVITIES: Record<ActivityId, ActivityDef> = {
  /** Sits where it is and looks around. */
  sit: { base: 0.5, tod: ALWAYS, ms: [4000, 10_000], cooldownMs: 6000 },
  /** Strolls to a random point of the floor. */
  wander: { base: 0.8, need: { stat: 'fun', full: 80, empty: 20 }, tod: { day: 1, eve: 1.2, night: 0.5 }, ms: [3000, 8000], cooldownMs: 10_000, gives: { fun: 0.5 } },
  /** A long stretch, only right after waking (BRAIN.stretchAfterWakeMs). */
  stretch: { base: 3, tod: ALWAYS, ms: [2700, 2800], cooldownMs: 60_000 },   // as long as the clip: front half, then a hind leg
  /** Dozes in the patch of sunlight under the window, only by day and with the sun out. */
  sunnap: { base: 0.9, need: { stat: 'rest', full: 90, empty: 40 }, tod: { day: 1, eve: 0, night: 0 }, ms: [30_000, 90_000], cooldownMs: 120_000, gives: { rest: 3 } },
  /** Goes to the bowl and eats what is left in it, only when there is food and it is not full. */
  eat: { base: 2, need: { stat: 'satiety', full: 60, empty: 15 }, tod: ALWAYS, ms: [5000, 8000], cooldownMs: 0 },
  /** Goes to its bed and falls asleep; then the game's sleep takes over until it wakes. */
  sleep: { base: 0.6, need: { stat: 'rest', full: 60, empty: 15 }, tod: { day: 0.6, eve: 1, night: 3 }, ms: [0, 0], cooldownMs: 0 },
  /** Walks up to the front to meet the player who came back after a long time. */
  greet: { base: 5, tod: ALWAYS, ms: [3000, 3000], cooldownMs: 0, gives: { mood: 3 } },
};

export const BRAIN = {
  /** A new choice every this many ms (random in the range), and at once after an interruption. */
  decideMs: [4000, 9000] as [number, number],
  /** Range of the pull that comes from a need. */
  need: { min: 0.2, max: 3 },
  /** The random factor of each score. */
  chance: [0.85, 1.15] as [number, number],
  /** The current activity's bonus until its minimum time has passed: the cat does not flit. */
  sticky: 1.25,
  /** With the lights off the bed pulls this much harder: in the dark the cat sleeps, it does not roam. */
  darkSleep: 4,
  /** A stat below this cuts the current activity short if another one would treat it. */
  critical: 15,
  /** Stretching is possible this long after waking up (from sleep or a sunnap). */
  stretchAfterWakeMs: 20_000,
  /** A sunnap is for a cat that is only a little tired: below this rest it goes to its bed. */
  sunnapMinRest: 30,
  /** Less in the bowl than this counts as empty. */
  bowlEmpty: 0.05,
  /** An absence this long is answered by a greeting at the door. */
  greetAfterHours: 1,
};

/** The phases every activity goes through, ms: settling into the pose and getting out of it. */
export const PHASE = { enterMs: 450, exitMs: 350 };
