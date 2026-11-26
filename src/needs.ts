// The needs simulation: how stats, trust and sleep change as game time passes, while the game
// is open and while it was closed. No screen, no clock, no randomness of its own: the time and
// the random numbers come in as parameters, so the tests can replay an hour, a night or three
// days exactly. The numbers are in src/data/care.ts.

import { AWAY, DRIFT, FEED, GIFT, RATES, SLEEP } from './data/care';
import type { Gift } from './data/gifts';
import { STAT_KEYS, type SaveV2, type StatKey } from './save/schema';

export type Care = SaveV2['care'];

export const HOUR = 3_600_000;

export const clamp = (v: number, a = 0, b = 100) => Math.max(a, Math.min(b, v));

/** Advance the needs by `ms` of game time. `away`: the player is not there (sleeps sooner, wakes into the light). */
export function tickNeeds(care: Care, ms: number, away = false): void {
  const h = ms / HOUR;
  const st = care.stats;
  const rates = care.asleep ? RATES.asleep : RATES.awake;
  for (const k of STAT_KEYS) st[k] = clamp(st[k] + rates[k] * h);

  // Mood drifts toward the average of the other needs.
  const target = (st.satiety + st.fun + st.clean + st.rest) / 4;
  st.mood = clamp(st.mood + Math.sign(target - st.mood) * Math.min(Math.abs(target - st.mood), DRIFT.moodPerHour * h));
  // Neglect slowly erodes trust; good care slowly builds it.
  if (target < DRIFT.neglectBelow) care.trust = clamp(care.trust - DRIFT.trustLoss * h);
  else if (target > DRIFT.wellAbove) care.trust = clamp(care.trust + DRIFT.trustGain * h);

  if (!care.asleep && (st.rest < SLEEP.exhaustedBelow || (!care.lightsOn && st.rest < SLEEP.darkBelow) || (away && st.rest < SLEEP.awayBelow))) {
    care.asleep = true;
  } else if (care.asleep && st.rest >= SLEEP.wakeAt) {
    care.asleep = false;
    if (away) care.lightsOn = true;     // someone came home and switched it on
  }
}

export interface Absence {
  /** Game hours that were simulated (after the cap). */
  hours: number;
  /** Long enough to count as being away. */
  noticed: boolean;
  /** Stats that fell by more than AWAY.missedDrop. */
  missed: StatKey[];
}

/** Simulate `ms` of game time with the game closed, in small steps; longer than AWAY.capHours counts as that. */
export function simulateAway(care: Care, ms: number): Absence {
  const total = Math.max(0, Math.min(ms, AWAY.capHours * HOUR));
  const noticed = total > AWAY.noticeMs;
  const before = { ...care.stats };
  for (let t = 0; t < total; t += AWAY.stepMs) {
    tickNeeds(care, Math.min(AWAY.stepMs, total - t), noticed);
    // food left in the bowl is eaten once the cat gets hungry, as it would be with the player there
    if (!care.asleep && care.bowl > 0 && care.stats.satiety < FEED.hungryFor) {
      care.stats.satiety = clamp(care.stats.satiety + FEED.satiety * care.bowl);
      care.bowl = 0;
    }
  }
  const missed = STAT_KEYS.filter((k) => before[k] - care.stats[k] > AWAY.missedDrop);
  return { hours: total / HOUR, noticed, missed };
}

/**
 * The gift a trusting cat leaves while the player is away, or null. Prefers gifts not found
 * yet; `rnd` gives numbers in [0, 1) — the first decides whether there is a gift, the second which.
 */
export function giftWhileAway(hours: number, trust: number, gifts: SaveV2['gifts'], all: Gift[], rnd: () => number): Gift['id'] | null {
  if (hours < GIFT.minHours || gifts.pending || trust < GIFT.minTrust || rnd() >= GIFT.chance) return null;
  const pool = all.filter((g) => !gifts.found.includes(g.id));
  const from = pool.length ? pool : all;
  return from[Math.floor(rnd() * from.length)].id;
}
