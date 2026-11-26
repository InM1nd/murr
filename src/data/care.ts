// Balance of care: how fast the needs fall, what each action gives, where the moods begin.
// Every number of the care rules lives here (AGENTS rule 4), so tuning never touches logic.
// Stats and trust are points on 0..100; rates are points per hour; durations are ms.
// The tests in src/needs.test.ts pin a typical hour, night and absence: if one of them breaks
// after a change here, the change moved the balance — update the test only on purpose.

import type { StatKey } from '../save/schema';

/** Change per hour of game time, awake and asleep. Mood is not here: it drifts (DRIFT). */
export const RATES: Record<'awake' | 'asleep', Record<StatKey, number>> = {
  awake: { satiety: -6, fun: -7, clean: -3.5, rest: -5, mood: 0 },
  asleep: { satiety: -3, fun: -1, clean: -1.5, rest: +24, mood: 0 },
};

/** Mood follows the average of the other needs; trust follows how well the cat is kept. */
export const DRIFT = {
  /** How fast mood closes in on that average, points per hour. */
  moodPerHour: 10,
  /** Average below this: neglect, trust falls by `trustLoss` per hour. */
  neglectBelow: 25, trustLoss: 1.5,
  /** Average above this: good care, trust grows by `trustGain` per hour. */
  wellAbove: 65, trustGain: 0.4,
};

/** When the cat falls asleep by itself and when it wakes. */
export const SLEEP = {
  /** Rest below this: falls asleep anywhere, lights or not. */
  exhaustedBelow: 18,
  /** Lights off and rest below this: sleeps. */
  darkBelow: 90,
  /** While the player is away: sleeps once rest is below this. */
  awayBelow: 35,
  /** Wakes when rest reaches this. */
  wakeAt: 100,
};

/** Simulating the time the game was closed. */
export const AWAY = {
  /** Longer absences count as this long. */
  capHours: 72,
  /** Step of the simulation, ms. */
  stepMs: 5 * 60_000,
  /** A gap in frames longer than this is simulated as an absence (the tab slept). */
  catchUpAfterMs: 60_000,
  /** An absence shorter than this does not count as being away (no sleep rule, no gift). */
  noticeMs: 10 * 60_000,
  /** The "you were away" note is shown from this long. */
  reportHours: 1,
  /** A stat that fell by more than this while away makes the note say the cat missed you. */
  missedDrop: 15,
};

/** Gifts the cat brings while the player is away. */
export const GIFT = {
  minHours: 2,
  minTrust: 25,
  chance: 0.65,
  /** Trust for picking the gift up. */
  trust: 2,
};

/** Where moods begin (checked in this order after sleep and current activities). */
export const MOODS = {
  hungryBelow: 25,
  /** Litter this dirty makes the cat angry. */
  dirtyBelow: 15,
  /** Mood this low makes the cat angry. */
  grumpyBelow: 18,
  /** Fun this low makes the cat ask to play, if it has the rest for it. */
  boredBelow: 25, playNeedsRest: 30,
  sleepyBelow: 25,
  /** Trust above this: a calm cat gives slow blinks. */
  blinkTrust: 30,
};

export const FEED = {
  /** Satiety above this: refuses (the drawn cat, which eats as soon as it is fed). */
  fullAbove: 92,
  /** Satiety a full bowl gives when eaten; mood and trust for filling it. */
  satiety: 40, mood: 4, trust: 0.5,
  /** How long eating a full bowl takes; the bowl empties over this time. */
  eatMs: 3500,
  /** A bowl this full is full: filling it again is refused. */
  fullBowl: 0.95,
  /** Below this satiety the cat goes to eat what is in the bowl — also while the player is away. */
  hungryFor: 60,
};

export const CLEAN = {
  /** Litter cleaner than this: nothing to do. */
  cleanAbove: 95,
  mood: 3,
};

export const LIGHT = {
  /** Lights off: the cat goes to sleep if rest is below this, otherwise it says it is not sleepy. */
  sleepyBelow: 90,
  /** Woken up by the light with rest below this: angry for a while. */
  grumpyBelow: 60, mood: -8, angryMs: 4000,
};

export const PET = {
  /** Mood per stroke point while the cat sleeps. */
  asleepMood: 0.02,
  /** Mood and trust per stroke point while awake. */
  mood: 0.12, trust: 0.004,
  purrMs: 2600,
  /** A cat this grumpy and trusting you less than `grumpyTrust` scratches at once. */
  grumpyMood: 18, grumpyTrust: 50,
  /** Over-stimulation it takes: `limit + limitPerTrust × trust`; fades by `calmPerSec`. */
  limit: 35, limitPerTrust: 0.8, calmPerSec: 9,
  /** Share of the limit where the tail starts twitching. */
  twitchAt: 0.6,
};

export const SCRATCH = { mood: -5, trust: -1.5, angryMs: 4500 };

export const PLAY = {
  /** Refuses to play below this rest or satiety. */
  minRest: 15, minSatiety: 10,
  /** A session lasts this long, and each pounce stretches it to at least `extendMs` from now. */
  ms: 15_000, extendMs: 4000,
  /** Pounces closer together than this do not count. */
  pounceGapMs: 700,
  /** What one pounce gives. */
  fun: 7, rest: -1.2, mood: 2, trust: 0.3,
};

/** Touching the cat (spec 02, "Что делает игрок"). */
export const TOUCH = {
  /** A tap: the cat stops and looks at you this long, with the Pet / Play / Hold bubbles over it. */
  attendMs: 4000,
  /** It lets you pick it up only from this much trust. */
  holdMinTrust: 20,
  /** Tapping the bed sends it to sleep only when its rest is below this. */
  bedBelow: 50,
  /** Called by a tap on the floor, it comes with a chance of trust × this (and never when cross). */
  callChancePerTrust: 0.01,
};

/** Care buttons light up as a hint below these values. */
export const HINTS = { feedBelow: 30, cleanBelow: 30, playBelow: 25, lightBelow: 22 };
