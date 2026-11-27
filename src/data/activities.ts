// What the cat does on its own: the activities its brain chooses from (src/cat/brain.ts) and
// the numbers behind the choice. Spec: docs/specs/02-cat-behaviour.md. Durations are ms,
// stats are points on 0..100; "gives" is added once, when the activity has run its course.

import type { StatKey } from '../save/schema';

export type ActivityId =
  | 'sit' | 'wander' | 'stretch' | 'sunnap' | 'eat' | 'sleep' | 'greet'
  | 'groom' | 'window' | 'scratch' | 'solo-play' | 'beg' | 'litter' | 'zoomies' | 'come' | 'loaf' | 'belly';
export type DayPart = 'day' | 'eve' | 'night';

export interface ActivityDef {
  /** How much the cat likes doing it, before anything else is counted. */
  base: number;
  /**
   * The stat whose lack pulls the cat towards it: the pull is NEED.min at `full` and above,
   * NEED.max at `empty` and below, in a straight line between. Without one, the pull is 1.
   * With `empty` above `full` it works the other way round: the higher the stat, the stronger
   * the pull (zoomies come from too much energy for play).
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
  eat: { base: 2, need: { stat: 'satiety', full: 60, empty: 15 }, tod: ALWAYS, ms: [5000, 8000], cooldownMs: 0 },   // full = FEED.hungryFor
  /** Goes to its bed and falls asleep; then the game's sleep takes over until it wakes. */
  sleep: { base: 0.6, need: { stat: 'rest', full: 60, empty: 15 }, tod: { day: 0.6, eve: 1, night: 3 }, ms: [0, 0], cooldownMs: 0 },
  /** Walks up to the front to meet the player who came back after a long time. */
  greet: { base: 5, tod: ALWAYS, ms: [3000, 3000], cooldownMs: 0, gives: { mood: 3 } },
  /**
   * Sits and licks a paw; much more likely just after eating or the litter box (BRAIN.groomAfter).
   * The game's "clean" is the litter box, so grooming gives a little mood instead.
   */
  groom: { base: 0.45, tod: ALWAYS, ms: [6000, 12_000], cooldownMs: 60_000, gives: { mood: 1 } },
  /**
   * Sits under the window with its back to the room and watches outside. (The sill is as high
   * as the cat: getting up onto it waits for a jump-up clip.)
   */
  window: { base: 0.6, need: { stat: 'mood', full: 90, empty: 40 }, tod: { day: 1, eve: 0.6, night: 0.2 }, ms: [15_000, 40_000], cooldownMs: 90_000, gives: { mood: 2 } },
  /** Up on its hind legs at the scratching post — only with a post in the `tree` slot. */
  scratch: { base: 1, need: { stat: 'fun', full: 80, empty: 20 }, tod: ALWAYS, ms: [4000, 7000], cooldownMs: 60_000, gives: { fun: 3, mood: 1 } },
  /** Plays by itself with the toys — only with something in the `toys` slot. */
  'solo-play': { base: 1.1, need: { stat: 'fun', full: 80, empty: 20 }, tod: { day: 1, eve: 1, night: 0.4 }, ms: [8000, 20_000], cooldownMs: 60_000, gives: { fun: 6, rest: -2 } },
  /** Sits by the empty bowl and asks, until someone fills it (the feed interrupts it). */
  beg: { base: 2.5, need: { stat: 'satiety', full: 35, empty: 10 }, tod: ALWAYS, ms: [20_000, 40_000], cooldownMs: 0 },
  /**
   * Uses the litter box, a few minutes after a meal (BRAIN.litterAfterMeal). The box gets a
   * little dirtier — only a little: its cleanliness already falls by the hour (data/care.ts).
   */
  litter: { base: 3, tod: ALWAYS, ms: [5000, 5000], cooldownMs: 20 * 60_000, gives: { clean: -5 } },
  /** A mad dash round the room, in the evening and when it has energy to spare. */
  /** Comes to where the player tapped the floor ("кис-кис") and sits there; never chosen by the brain itself. */
  come: { base: 0, tod: ALWAYS, ms: [4000, 6000], cooldownMs: 0, gives: { mood: 1 } },
  /**
   * Settles down as a loaf where it is: paws tucked under, a rest without going to bed; more in the
   * evening. Not for a tired cat (BRAIN.loafMinRest): that one goes to its bed.
   */
  loaf: { base: 0.45, tod: { day: 0.8, eve: 1.3, night: 0.6 }, ms: [15_000, 40_000], cooldownMs: 60_000, gives: { rest: 1 } },
  /**
   * Comes to the front, lies down and rolls onto its back, belly up — only for a player it
   * trusts (BRAIN.bellyTrust), and when it is in a good mood (BRAIN.bellyMood).
   */
  belly: { base: 0.5, tod: { day: 1, eve: 1, night: 0.3 }, ms: [6000, 12_000], cooldownMs: 3 * 60_000, gives: { mood: 2 } },
  zoomies: { base: 0.6, need: { stat: 'fun', full: 40, empty: 90 }, tod: { day: 0.3, eve: 1.2, night: 0.1 }, ms: [4000, 6000], cooldownMs: 5 * 60_000, gives: { fun: 2, rest: -3 } },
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
  /** Grooming pulls `boost` times harder this long after a meal or the litter box. */
  groomAfter: { mealMs: 120_000, litterMs: 60_000, boost: 3 },
  /** The litter box is wanted this long after a meal (from, until). */
  litterAfterMeal: [90_000, 20 * 60_000] as [number, number],
  /** Playing alone and zoomies need at least this much rest. */
  playMinRest: 20, zoomiesMinRest: 40,
  /** Belly up only for a player it trusts this much, and in at least this good a mood. */
  bellyTrust: 60, bellyMood: 60,
  /** Below this rest the cat does not loaf about: it goes to bed. */
  loafMinRest: 35,
  /** How many far corners a zoomies dash runs through. */
  zoomiesLegs: 3,
};

/** The phases every activity goes through, ms: settling into the pose and getting out of it. */
export const PHASE = { enterMs: 450, exitMs: 350 };
