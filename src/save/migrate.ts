// Turns whatever was stored into the current save format. Pure functions: no storage, no clock.

import { fresh, SAVE_VERSION, TUTORIAL_DONE, type SaveV1, type SaveV2 } from './schema';

/** What players of the first version get for having been there. */
const LOYALTY_FISH = 100;

export type Migrated =
  | { kind: 'ok'; save: SaveV2; from: number }
  /** Written by a newer version of the game: must not be touched or overwritten. */
  | { kind: 'future'; version: number }
  | { kind: 'invalid' };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Lay `value` over `defaults`: anything missing or of the wrong kind falls back to the default,
 * and anything extra is kept. So a save written before a field existed still loads, and a field
 * this version does not know about survives being loaded and written back.
 */
export function fill<T>(defaults: T, value: unknown): T {
  if (isObject(defaults)) {
    if (!isObject(value)) return defaults;
    const out: Record<string, unknown> = { ...value };
    for (const [k, d] of Object.entries(defaults)) out[k] = k in value ? fill(d, value[k]) : d;
    return out as T;
  }
  if (Array.isArray(defaults)) return (Array.isArray(value) ? value : defaults) as T;
  if (defaults === null) return (value === undefined ? defaults : value) as T;
  return (typeof value === typeof defaults ? value : defaults) as T;
}

export function v1to2(old: SaveV1, now: number): SaveV2 {
  const s = fresh(now);
  s.cat.name = old.name;
  s.cat.bornAt = old.bornAt;
  s.care.lastTick = old.lastTick;
  s.care.stats = { ...s.care.stats, ...old.stats };
  s.care.trust = old.trust;
  s.care.asleep = old.asleep;
  s.care.lightsOn = old.lightsOn;
  s.care.bowl = old.bowl;
  s.gifts.found = [...old.gifts];
  s.gifts.pending = old.pendingGift;
  s.wallet = { fish: LOYALTY_FISH, earned: LOYALTY_FISH, log: [{ t: now, d: LOYALTY_FISH, why: 'loyalty' }] };
  s.flags.tutorial = TUTORIAL_DONE;   // they already know how to look after the cat
  return s;
}

/** Bring a parsed save of any known version up to date. */
export function migrate(raw: unknown, now: number): Migrated {
  if (!isObject(raw) || typeof raw.v !== 'number') return { kind: 'invalid' };
  if (raw.v > SAVE_VERSION) return { kind: 'future', version: raw.v };
  const from = raw.v;
  let cur: unknown = raw;
  if (from === 1) {
    const base = fresh(now);
    // read the old fields defensively: a half-broken v1 still migrates
    const old = fill<SaveV1>({
      v: 1, name: base.cat.name, bornAt: now, lastTick: now, stats: base.care.stats,
      trust: base.care.trust, asleep: false, lightsOn: true, bowl: 0, gifts: [], pendingGift: null,
    }, raw);
    cur = v1to2(old, now);
  } else if (from !== 2) return { kind: 'invalid' };
  return { kind: 'ok', save: fill(fresh(now), cur), from };
}
